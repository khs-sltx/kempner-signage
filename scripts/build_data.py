"""Builds dist/data.json for the signage player: school events, the day's bell schedule, and the Canva slide count.

Run by .github/workflows/pages.yml. Each source fails on its own, so one outage never blanks the others.
Env: NOTION_TOKEN (optional), CANVA_URL (optional).
"""
import datetime as dt
import json
import os
import sys
import urllib.request
from zoneinfo import ZoneInfo

ICS_URL = 'https://khs.fortbendisd.gov/fs/calendar-manager/events.ics?feed_id=420c5f72-46c1-43b7-9c05-077dc88e5bd2'
NOTION_DB = '74890d5059ee820aac0c81e68a2a5773'  # KHS Press "Academic Calendar"
CENTRAL = ZoneInfo('America/Chicago')
OUT = os.path.join(os.path.dirname(__file__), '..', 'dist', 'data.json')


def fetch(url, **kw):
    req = urllib.request.Request(url, headers={'User-Agent': 'kempner-signage', **kw.pop('headers', {})}, **kw)
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read()


def load_events(today):
    import icalendar
    import recurring_ical_events
    cal = icalendar.Calendar.from_ical(fetch(ICS_URL))
    events = []
    for ev in recurring_ical_events.of(cal).between(today, today + dt.timedelta(days=14)):
        start, end = ev['DTSTART'].dt, ev.get('DTEND', ev['DTSTART']).dt
        all_day = not isinstance(start, dt.datetime)
        if not all_day:
            start, end = start.astimezone(CENTRAL), end.astimezone(CENTRAL)
        events.append({
            'title': str(ev.get('SUMMARY', '')).strip(),
            'location': str(ev.get('LOCATION', '')).strip(),
            'start': start.isoformat(),
            'end': end.isoformat(),
            'allDay': all_day,
        })
    return sorted(events, key=lambda e: e['start'])


def load_schedules(today):
    token = os.environ.get('NOTION_TOKEN')
    if not token:
        raise RuntimeError('NOTION_TOKEN not set; player falls back to Mon/Tue/Fri Regular, Wed/Thu Enrichment')
    body = json.dumps({
        'filter': {'property': 'Date', 'date': {'on_or_after': today.isoformat()}},
        'sorts': [{'property': 'Date', 'direction': 'ascending'}],
        'page_size': 100,
    }).encode()
    data = json.loads(fetch(f'https://api.notion.com/v1/databases/{NOTION_DB}/query', data=body, method='POST', headers={
        'Authorization': f'Bearer {token}', 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json'}))
    days = {}
    for row in data['results']:
        p = row['properties']
        date = (p['Date'].get('date') or {}).get('start')
        if date:
            days[date[:10]] = {
                'schedule': (p['Schedule'].get('select') or {}).get('name'),
                'noSchool': p['No School'].get('checkbox', False),
            }
    return days


def count_canva_pages(url):
    """Reads Canva's own "Page 1 of N" label; Canva offers no unauthenticated API for this."""
    from playwright.sync_api import sync_playwright
    view = url.split('?')[0].split('#')[0]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.goto(view + '?embed', wait_until='domcontentloaded', timeout=60000)
        label = page.get_attribute('[aria-label="Design slider"]', 'aria-valuetext', timeout=30000)
        browser.close()
    return {'url': view, 'pages': int(label.rsplit(' ', 1)[-1])}


def main():
    today = dt.datetime.now(CENTRAL).date()
    try:
        old = json.load(open(OUT))
    except (OSError, ValueError):
        old = {}
    out = {}
    jobs = [('events', lambda: load_events(today)), ('schedules', lambda: load_schedules(today))]
    if os.environ.get('CANVA_URL'):
        jobs.append(('canva', lambda: count_canva_pages(os.environ['CANVA_URL'])))
    for key, job in jobs:
        try:
            out[key] = job()
        except Exception as error:  # keep last good data for this source
            print(f'{key}: {error}', file=sys.stderr)
            if key in old:
                out[key] = old[key]
    with open(OUT, 'w') as f:
        json.dump(out, f, indent=1)
    print({k: len(v) if isinstance(v, (list, dict)) else v for k, v in out.items()})


if __name__ == '__main__':
    main()
