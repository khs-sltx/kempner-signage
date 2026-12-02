const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

const displayScreen = $('#displayScreen');
const playerView = $('#playerView');
const playerMount = $('#playerMount');
const originalParent = displayScreen.parentElement;
const originalNext = displayScreen.nextSibling;
const headlineInput = $('#headlineInput');
const messageInput = $('#messageInput');
const previewHeadline = $('#previewHeadline');
const previewMessage = $('#previewMessage');
const canvaInput = $('#canvaInput');
const slideshowVideo = $('#slideshowVideo');
const canvaFrame = $('#canvaFrame');
const playerOnly = new URLSearchParams(window.location.search).get('player') === '1';
const TZ = 'America/Chicago';
let activeCanvaUrl = '';
let toastTimer;
let canvaTimer;
let liveData = {};

// Official KHS 2026-27 bell schedule (Canva deck slide 2). 5th period holds A and B lunch, so it is one block. Which schedule applies comes from data.json (Notion Academic Calendar).
const BELLS = {
  Regular: [['1st period', '7:30', '8:22'], ['2nd period', '8:27', '9:19'], ['3rd period', '9:24', '10:16'], ['4th period', '10:21', '11:21'], ['5th period & lunch', '11:21', '12:56'], ['6th period', '13:01', '13:53'], ['7th period', '13:58', '14:50']],
  Enrichment: [['1st period', '7:30', '8:18'], ['2nd period', '8:23', '9:11'], ['3rd period', '9:16', '10:04'], ['Advisory', '10:09', '10:53'], ['4th period', '10:58', '11:46'], ['5th period & lunch', '11:46', '13:06'], ['6th period', '13:11', '13:58'], ['7th period', '14:03', '14:50']],
  Activity: [['1st period', '7:30', '8:20'], ['2nd period', '8:25', '9:15'], ['3rd period', '9:20', '10:10'], ['4th period', '10:15', '11:05'], ['5th period & lunch', '11:05', '12:30'], ['6th period', '12:35', '13:25'], ['7th period', '13:30', '14:20'], ['Activity', '14:25', '14:50']]
};
const toMinutes = hm => { const [h, m] = hm.split(':'); return h * 60 + +m; };
const to12h = hm => { const [h, m] = hm.split(':'); return `${(h % 12) || 12}:${m}`; };

function centralNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' })
    .formatToParts(new Date()).map(part => [part.type, part.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: p.hour * 60 + +p.minute, weekday: p.weekday };
}

function todaysSchedule(now) {
  const day = liveData.schedules?.[now.date];
  if (day?.noSchool) return null;
  if (BELLS[day?.schedule]) return day.schedule;
  // Blank or unknown schedule in Notion: fall back to the usual weekday pattern.
  if (now.weekday === 'Sat' || now.weekday === 'Sun') return null;
  return now.weekday === 'Wed' || now.weekday === 'Thu' ? 'Enrichment' : 'Regular';
}

function updateBell() {
  const now = centralNow();
  const name = todaysSchedule(now);
  const blocks = name ? BELLS[name] : [];
  const current = blocks.find(([, start, end]) => now.minutes >= toMinutes(start) && now.minutes < toMinutes(end));
  const next = blocks.find(([, start]) => now.minutes < toMinutes(start));
  let label = name ? `${name} schedule` : 'Today', title = 'No school today', verb = '', time = '';
  if (current) [label, title, verb, time] = [`${label} • Now`, current[0], 'Ends', to12h(current[2])];
  else if (next) [label, title, verb, time] = [`${label} • Up next`, next[0], 'Begins', to12h(next[1])];
  else if (name) title = 'School’s out';
  $('#bellLabel').textContent = label;
  $('#bellName').textContent = title;
  $('#bellVerb').textContent = verb;
  $('#bellTime').textContent = time;
  $('#bellRow').hidden = !time;
}

function eventWhen(event) {
  const start = new Date(event.allDay ? `${event.start}T12:00:00` : event.start);
  const day = event.start.slice(0, 10) === centralNow().date ? 'Today' : start.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
  const time = event.allDay ? 'All day' : start.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace('AM', 'a.m.').replace('PM', 'p.m.');
  return `${day} • ${time}`;
}

function updateEvents() {
  const now = Date.now();
  const upcoming = (liveData.events || []).filter(event => new Date(event.allDay ? `${event.end}T00:00:00` : event.end) > now);
  const list = $('#eventList');
  list.replaceChildren(...upcoming.slice(0, 2).map(event => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    const meta = document.createElement('p');
    title.textContent = event.title;
    meta.textContent = [eventWhen(event), event.location].filter(Boolean).join(' • ');
    item.append(title, meta);
    return item;
  }));
  if (!upcoming.length) list.innerHTML = '<li><strong>No upcoming events</strong></li>';
  const week = upcoming.filter(event => new Date(event.start) - now < 7 * 864e5);
  $('#tickerText').textContent = week.length
    ? week.map(event => `${eventWhen(event)}: ${event.title}`).join('\u2003/\u2003')
    : 'Go Cougars!';
  // Constant reading speed: about 6 characters per second, plus time to cross the screen.
  $('#tickerText').style.animationDuration = `${($('#tickerText').textContent.length + 80) / 6}s`;
}

async function loadData() {
  try {
    const response = await fetch(`data.json?t=${Date.now()}`);
    if (response.ok) liveData = await response.json();
  } catch (error) {
    console.warn('Live data unavailable; keeping the last copy.', error);
  }
  updateBell();
  updateEvents();
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

function updateClock() {
  const now = new Date();
  const timeZone = 'America/Chicago';
  const date = now.toLocaleDateString('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' });
  const time = now.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
  $('#screenDate').textContent = date;
  $('#screenClock').textContent = time;
  updateBell();
}

function markUnsaved() {
  const state = $('#saveState');
  state.innerHTML = '<i style="background:#d29b3f"></i>Unsaved changes';
}

function markSaved() {
  const state = $('#saveState');
  state.innerHTML = '<i></i>All changes saved';
}

function readSettings() {
  return {
    headline: headlineInput.value,
    message: messageInput.value,
    layout: $('.layout-option.active')?.dataset.layout || 'spotlight',
    date: $('#dateToggle').checked,
    time: $('#timeToggle').checked,
    ticker: $('#tickerToggle').checked,
    color: $('.swatch.active')?.dataset.color || '#7f2529',
    motion: $('#motionToggle').checked,
    contrast: $('#contrastToggle').checked,
    duration: Number($('#durationSelect').value),
    canva: activeCanvaUrl
  };
}

function storeSettings() {
  localStorage.setItem('kempner-display-settings', JSON.stringify(readSettings()));
  markSaved();
}

function restoreSettings() {
  try {
    const source = playerOnly
      ? decodeURIComponent(window.location.hash.slice(1))
      : localStorage.getItem('kempner-display-settings');
    const settings = JSON.parse(source || 'null');
    if (settings && typeof settings === 'object') applySettings(settings);
  } catch (error) {
    console.warn('Stored display settings could not be restored.', error);
  }
}

function applySettings(settings) {
  if (typeof settings.headline === 'string') headlineInput.value = settings.headline.slice(0, 60);
  if (typeof settings.message === 'string') messageInput.value = settings.message.slice(0, 140);
  previewHeadline.textContent = headlineInput.value || 'Your headline';
  previewMessage.textContent = messageInput.value || 'Add a supporting message for students and staff.';
  if ($$('.layout-option').some(button => button.dataset.layout === settings.layout)) setLayout(settings.layout);
  if ($$('.swatch').some(button => button.dataset.color === settings.color)) setColor(settings.color);
  for (const key of ['date', 'time', 'ticker', 'motion', 'contrast']) {
    if (typeof settings[key] === 'boolean') $(`#${key}Toggle`).checked = settings[key];
  }
  if ($$('#durationSelect option').some(option => Number(option.value) === settings.duration)) $('#durationSelect').value = String(settings.duration);
  updateVisibility();
  updateStyle();
  if (typeof settings.canva === 'string' && getSlideshowMedia(settings.canva)) {
    canvaInput.value = settings.canva;
    connectCanva(false);
  }
}

function setLayout(layout) {
  displayScreen.classList.remove('layout-spotlight', 'layout-split', 'layout-bulletin');
  displayScreen.classList.add(`layout-${layout}`);
  $$('.layout-option').forEach(button => button.classList.toggle('active', button.dataset.layout === layout));
}

function setColor(color) {
  displayScreen.style.setProperty('--screen-primary', color);
  $$('.swatch').forEach(button => button.classList.toggle('active', button.dataset.color === color));
}

function updateVisibility() {
  $('#screenDate').style.display = $('#dateToggle').checked ? '' : 'none';
  $('#screenClock').style.display = $('#timeToggle').checked ? '' : 'none';
  $('#ticker').style.display = $('#tickerToggle').checked ? '' : 'none';
}

function normalizeCanvaUrl(value) {
  try {
    const url = new URL(value);
    const canvaHost = url.hostname === 'canva.com' || url.hostname.endsWith('.canva.com');
    const canvaSite = url.hostname.endsWith('.my.canva.site');
    if (url.protocol !== 'https:' || url.username || url.password || (!canvaHost && !canvaSite)) return null;
    if (canvaSite) return url.toString();
    url.search = '?embed';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function getSlideshowMedia(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (/\.mp4$/i.test(url.pathname)) return { kind: 'video', url: url.href };
    const embedUrl = normalizeCanvaUrl(value);
    return embedUrl ? { kind: 'embed', url: embedUrl } : null;
  } catch {
    return null;
  }
}

// Canva's view embed has no autoplay, but it follows #<page> in its URL without reloading,
// so we step pages ourselves. The slide count comes from data.json (read by the GitHub Action).
// The page comes from the clock, not a counter: players like Devos reload the page on a timer,
// and a counter would restart at slide 1 every time. This also keeps all screens in sync.
function canvaPageAt(time, seconds, pages) {
  return Math.floor(time / (seconds * 1000)) % pages + 1;
}

function startCanvaCycle(embedUrl) {
  clearInterval(canvaTimer);
  const path = new URL(embedUrl).pathname;
  let shown = 1;
  let src = embedUrl;
  canvaTimer = setInterval(() => {
    const pages = liveData.canva && new URL(liveData.canva.url).pathname === path ? liveData.canva.pages : 0;
    if (!pages) return;
    const page = canvaPageAt(Date.now(), Number($('#durationSelect').value), pages);
    if (page === shown) return;
    // Reload at the start of each loop so admin edits in Canva show up.
    if (page === 1) src = `${embedUrl}&r=${Date.now()}`;
    canvaFrame.src = `${src}#${page}`;
    shown = page;
  }, 1000);
}

function clearSlideshow() {
  canvaTimer = clearInterval(canvaTimer);
  slideshowVideo.pause();
  slideshowVideo.removeAttribute('src');
  slideshowVideo.load();
  slideshowVideo.hidden = true;
  canvaFrame.removeAttribute('src');
  canvaFrame.hidden = true;
}

function connectCanva(announce = true) {
  const media = getSlideshowMedia(canvaInput.value.trim());
  if (!media) {
    showToast('Paste a Canva presentation link or a direct HTTPS MP4 link.');
    canvaInput.focus();
    return;
  }
  clearSlideshow();
  activeCanvaUrl = canvaInput.value.trim();
  $('#canvaLayer').hidden = false;
  $('#embedState').hidden = false;
  displayScreen.classList.add('canva-active');
  if (media.kind === 'video') {
    slideshowVideo.hidden = false;
    slideshowVideo.muted = true;
    slideshowVideo.src = media.url;
    slideshowVideo.play().catch(error => {
      if (error.name === 'NotAllowedError' && slideshowVideo.src === media.url) {
        $('#mediaStatus').textContent = 'Autoplay blocked by this browser';
      }
    });
  } else {
    canvaFrame.hidden = false;
    canvaFrame.src = `${media.url}#1`;
    startCanvaCycle(media.url);
  }
  $('#mediaStatus').textContent = media.kind === 'video' ? 'Looping MP4 added' : 'Canva presentation added';
  if (announce) {
    markUnsaved();
    showToast('Slideshow added to this layout.');
  }
}

function removeCanva() {
  canvaInput.value = '';
  activeCanvaUrl = '';
  clearSlideshow();
  $('#canvaLayer').hidden = true;
  $('#embedState').hidden = true;
  displayScreen.classList.remove('canva-active');
  markUnsaved();
  showToast('Canva slideshow removed.');
}

slideshowVideo.addEventListener('error', () => {
  if (!slideshowVideo.hasAttribute('src')) return;
  $('#mediaStatus').textContent = 'MP4 could not load';
  $('#canvaLayer').hidden = true;
  displayScreen.classList.remove('canva-active');
});

function openPlayer() {
  playerMount.appendChild(displayScreen);
  playerView.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closePlayer() {
  if (playerOnly) return;
  if (originalNext) originalParent.insertBefore(displayScreen, originalNext);
  else originalParent.appendChild(displayScreen);
  playerView.hidden = true;
  document.body.style.overflow = '';
}

headlineInput.addEventListener('input', () => {
  previewHeadline.textContent = headlineInput.value || 'Your headline';
  markUnsaved();
});
messageInput.addEventListener('input', () => {
  previewMessage.textContent = messageInput.value || 'Add a supporting message for students and staff.';
  markUnsaved();
});

$$('.layout-option').forEach(button => button.addEventListener('click', () => {
  setLayout(button.dataset.layout);
  markUnsaved();
}));

$$('.swatch').forEach(button => button.addEventListener('click', () => {
  setColor(button.dataset.color);
  markUnsaved();
}));

['dateToggle', 'timeToggle', 'tickerToggle'].forEach(id => {
  $(`#${id}`).addEventListener('change', () => {
    updateVisibility();
    markUnsaved();
  });
});

function updateStyle() {
  displayScreen.classList.toggle('motion-on', $('#motionToggle').checked);
  displayScreen.style.filter = $('#contrastToggle').checked ? '' : 'saturate(.82) contrast(.92)';
}

for (const id of ['motionToggle', 'contrastToggle']) {
  $(`#${id}`).addEventListener('change', () => {
    updateStyle();
    markUnsaved();
  });
}
$('#durationSelect').addEventListener('change', () => {
  if (canvaTimer) startCanvaCycle(getSlideshowMedia(activeCanvaUrl).url);
  markUnsaved();
});
$('#applyCanva').addEventListener('click', () => connectCanva(true));
$('#removeCanva').addEventListener('click', removeCanva);
canvaInput.addEventListener('keydown', event => { if (event.key === 'Enter') connectCanva(true); });

$$('.inspector-tabs button').forEach(button => button.addEventListener('click', () => {
  $$('.inspector-tabs button').forEach(item => {
    item.classList.toggle('active', item === button);
    item.setAttribute('aria-selected', String(item === button));
  });
  ['content', 'style', 'timing'].forEach(name => {
    $(`#${name}Tab`).hidden = name !== button.dataset.tab;
  });
}));

$$('.screen-card').forEach(button => button.addEventListener('click', () => {
  $$('.screen-card').forEach(item => item.classList.toggle('active', item === button));
  $('#screenTitle').textContent = button.dataset.screen;
  showToast(`${button.dataset.screen} selected.`);
}));

$$('.nav-item[data-view]').forEach(button => button.addEventListener('click', () => {
  $$('.nav-item[data-view]').forEach(item => item.classList.toggle('active', item === button));
  if (button.dataset.view !== 'screens') showToast(`${button.textContent.trim()} is ready for the next build phase.`);
}));

$('#updateScreen').addEventListener('click', () => {
  storeSettings();
  showToast('Screen updated. This prototype saves changes in this browser.');
});
$('#saveDraft').addEventListener('click', () => {
  storeSettings();
  showToast('Draft saved in this browser.');
});
$('#presentButton').addEventListener('click', openPlayer);
$('#previewFullscreen').addEventListener('click', openPlayer);
$('#closePlayer').addEventListener('click', closePlayer);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !playerView.hidden) closePlayer(); });

$('#shareButton').addEventListener('click', async () => {
  const url = new URL(window.location.href);
  url.searchParams.set('player', '1');
  url.hash = encodeURIComponent(JSON.stringify(readSettings()));
  try {
    await navigator.clipboard.writeText(url.href);
    showToast('Player link copied with the current screen settings.');
  } catch {
    window.prompt('Copy this player link', url.href);
  }
});

const dialog = $('#simpleDialog');
$('#addScreenButton').addEventListener('click', () => dialog.showModal());
$('.dialog-close').addEventListener('click', () => dialog.close());
$('.dialog-done').addEventListener('click', () => dialog.close());

updateClock();
setInterval(updateClock, 15000);
loadData();
setInterval(loadData, 5 * 60 * 1000);
updateStyle();
if (playerOnly) {
  openPlayer();
  $('.app-shell').hidden = true;
  $('#closePlayer').hidden = true;
  document.body.classList.add('player-only');
  document.title = 'Kempner High School Display';
  // Pick up new site deploys on unattended players; settings live in the URL hash, so nothing is lost.
  setTimeout(() => location.reload(), 6 * 60 * 60 * 1000);
}
restoreSettings();
