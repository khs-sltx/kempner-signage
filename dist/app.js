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
const playerOnly = new URLSearchParams(window.location.search).get('player') === '1';
let activeCanvaUrl = '';
let toastTimer;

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
  $('#overlayDate').textContent = date;
  $('#overlayClock').textContent = time;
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
  updateVisibility();
  updateStyle();
  if (typeof settings.canva === 'string' && normalizeCanvaUrl(settings.canva)) {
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
  $('#overlayDate').style.display = $('#dateToggle').checked ? '' : 'none';
  $('#screenClock').style.display = $('#timeToggle').checked ? '' : 'none';
  $('#overlayClock').style.display = $('#timeToggle').checked ? '' : 'none';
  $('.overlay-time').hidden = !$('#dateToggle').checked && !$('#timeToggle').checked;
  $('#ticker').style.display = $('#tickerToggle').checked ? '' : 'none';
}

function normalizeCanvaUrl(value) {
  try {
    const url = new URL(value);
    const canvaHost = url.hostname === 'canva.com' || url.hostname.endsWith('.canva.com');
    const canvaSite = url.hostname.endsWith('.my.canva.site');
    if (url.protocol !== 'https:' || url.username || url.password || (!canvaHost && !canvaSite)) return null;
    if (canvaSite) return url.toString();
    url.searchParams.set('embed', '1');
    url.searchParams.set('autoplay', '1');
    url.searchParams.set('loop', '1');
    return url.toString();
  } catch {
    return null;
  }
}

function connectCanva(announce = true) {
  const embedUrl = normalizeCanvaUrl(canvaInput.value.trim());
  if (!embedUrl) {
    showToast('Paste a public canva.com presentation link.');
    canvaInput.focus();
    return;
  }
  $('#canvaFrame').src = embedUrl;
  activeCanvaUrl = canvaInput.value.trim();
  $('#canvaLayer').hidden = false;
  $('#canvaOverlay').hidden = false;
  $('#embedState').hidden = false;
  displayScreen.classList.add('canva-active');
  if (announce) {
    markUnsaved();
    showToast('Canva slideshow added to this layout.');
  }
}

function removeCanva() {
  canvaInput.value = '';
  activeCanvaUrl = '';
  $('#canvaFrame').src = 'about:blank';
  $('#canvaLayer').hidden = true;
  $('#canvaOverlay').hidden = true;
  $('#embedState').hidden = true;
  displayScreen.classList.remove('canva-active');
  markUnsaved();
  showToast('Canva slideshow removed.');
}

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
updateStyle();
if (playerOnly) {
  openPlayer();
  $('.app-shell').hidden = true;
  $('#closePlayer').hidden = true;
  document.body.classList.add('player-only');
  document.title = 'Kempner High School Display';
}
restoreSettings();
