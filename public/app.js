const byId = id => document.getElementById(id);
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
});
const PAGE_SIZE = 20;
let state = null;
let page = 0;
let reading = false;
let writing = false;
const actions = [];
let stateVersion = 0;
let changedView = '';
let storageSignature = '';
let historySignature = '';
let benchmarkSignature = '';
let readFailed = false;

function setText(id, value) { byId(id).textContent = String(value); }
function badge(id, text, tone) {
  const element = byId(id);
  element.textContent = text;
  element.className = 'pill ' + tone;
}
function notify(text, ok = false) {
  const box = byId('feedback');
  box.hidden = !text;
  box.className = ok ? 'ok' : '';
  box.textContent = text;
}
function stamp(seconds) {
  if (!Number.isFinite(seconds)) return '–';
  return new Date(seconds * 1000).toISOString().slice(0, 19).replace('T', ' ');
}
function duration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '–';
  const units = [[86400, 'd'], [3600, 'h'], [60, 'min'], [1, 's']];
  let remaining = Math.floor(seconds);
  const parts = [];
  for (const [size, label] of units) {
    const value = Math.floor(remaining / size);
    if (value) parts.push(value + ' ' + label);
    remaining %= size;
  }
  return parts.join(' ') || '0 s';
}
function tr(values) {
  const row = document.createElement('tr');
  for (const value of values) {
    const cell = document.createElement('td');
    cell.textContent = value;
    row.append(cell);
  }
  return row;
}
function renderHistory() {
  const runs = state.runs;
  const pages = Math.ceil(runs.length / PAGE_SIZE);
  page = Math.max(0, Math.min(page, pages - 1));
  const rows = [...runs].sort((a, b) => b.seq - a.seq).slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const signature = JSON.stringify([rows, runs.length, page, state.running]);
  if (signature === historySignature) return;
  historySignature = signature;
  byId('history-body').replaceChildren(...rows.map(run => tr([
    '#' + run.seq, stamp(run.start), stamp(run.end), duration(run.duration ?? (run.end - run.start))
  ])));
  byId('empty').hidden = runs.length !== 0 || !state.running;
  byId('pager').hidden = pages <= 1;
  byId('prev').disabled = page === 0;
  byId('next').disabled = page + 1 >= pages;
  setText('page-info', 'Seite ' + (page + 1) + ' von ' + pages);
}
function renderTrace() {
  const canvas = byId('signal-trace');
  if (!state || !canvas.clientWidth) return;
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const right = state.status?.logger_epoch ?? state.epoch;
  const left = right - 3600;
  const x = t => Math.max(0, Math.min(1, (t - left) / 3600)) * width;
  const bottom = height - 6, top = 7;

  ctx.strokeStyle = '#88998b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, bottom);
  ctx.lineTo(width, bottom);
  ctx.stroke();
  const segments = [...state.runs];
  if (Number.isFinite(state.status?.current_start)) {
    segments.push({ start: state.status.current_start, end: right });
  }
  for (const run of segments) {
    if (run.start === null || run.end < left || run.start > right || run.end < run.start) continue;
    const a = x(run.start), b = x(run.end);
    ctx.fillStyle = 'rgba(255,154,84,.13)';
    ctx.fillRect(a, top, b - a, bottom - top);
    ctx.strokeStyle = '#ffa461';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (run.start >= left) ctx.moveTo(a, bottom);
    else ctx.moveTo(a, top);
    ctx.lineTo(a, top);
    ctx.lineTo(b, top);
    if (run.end < right) ctx.lineTo(b, bottom);
    ctx.stroke();
  }
}
function renderStorage() {
  const entries = state.storage;
  const signature = JSON.stringify(entries);
  if (signature !== storageSignature) {
    storageSignature = signature;
    const keys = byId('keys');
    const opened = new Set([...keys.querySelectorAll('details[open]')].map(e => e.dataset.key));
    const select = byId('target-key'), selected = select.value;
    select.replaceChildren();
    const nodes = [];
    for (const {key, value, bytes} of entries) {
      const row = document.createElement('details');
      row.className = 'key'; row.dataset.key = key; row.open = opened.has(key);
      const summary = document.createElement('summary');
      const name = document.createElement('span'), size = document.createElement('span'), percent = document.createElement('span');
      name.textContent = key;
      size.textContent = number.format(bytes) + ' / 1.024 B';
      percent.textContent = Math.round(bytes / 1024 * 100) + ' %';
      const bar = document.createElement('progress');
      bar.max = 1024; bar.value = bytes; bar.setAttribute('aria-label', 'Belegung ' + key);
      const raw = document.createElement('pre'); raw.textContent = value;
      summary.append(name, bar, size, percent); row.append(summary, raw); nodes.push(row);
      select.add(new Option(key, key));
    }
    if (!nodes.length) {
      const message = document.createElement('p');
      message.className = 'panel-note'; message.textContent = 'Der Storage enthält noch keine Keys.'; nodes.push(message);
    }
    keys.replaceChildren(...nodes);
    if (entries.some(e => e.key === selected)) select.value = selected;
    else if (entries.some(e => e.key === 'b0')) select.value = 'b0';
    byId('corrupt-form').querySelector('button').disabled = entries.length === 0;
  }
  const bench = JSON.stringify(state.benchmark);
  if (bench !== benchmarkSignature) {
    benchmarkSignature = bench;
    byId('bench').replaceChildren(...state.benchmark.map(v => tr([
      v.name, number.format(v.count), number.format(v.bytes)
    ])));
  }
}
function render() {
  const s = state.status || {};
  const bytes = state.storage.reduce((sum, item) => sum + item.bytes, 0);
  document.body.dataset.running = String(state.running);
  setText('input-state', state.input ? 'Brenner ein' : 'Brenner aus');
  byId('signal-lamp').classList.toggle('on', state.input);
  for (const button of document.querySelectorAll('[data-input]')) {
    button.setAttribute('aria-pressed', String((button.dataset.input === 'true') === state.input));
  }
  const clock = stamp(state.epoch);
  setText('clock', clock.slice(11));
  setText('clock-date', dateFormat.format(new Date(state.epoch * 1000)));
  badge('sync-state', state.synced ? 'Synchronisiert' : 'Unsynchronisiert', state.synced ? 'good' : 'warn');
  setText('sync-toggle', state.synced ? 'Zeit unsynchronisiert setzen' : 'Zeit synchronisieren');
  if (document.activeElement !== byId('time-value') && !byId('time-value').closest('details').open) {
    byId('time-value').value = clock.replace(' ', 'T');
  }

  setText('run-count', s.stored_runs ?? (state.running ? state.runs.length : '–'));
  setText('sequence', 'Neueste Sequenz ' + (s.newest_seq ?? '–'));
  const started = Number.isFinite(s.current_start);
  setText('open-run', started || s.pending_start ? "Aktiv" : state.running ? 'Keiner' : '–');
  setText('open-start', started ? 'Seit ' + stamp(s.current_start) + ' UTC' : 'Startzeit –');
  setText('storage-percent', number.format(bytes / (12 * 1024) * 100) + ' %');
  setText('storage-total', number.format(bytes) + ' von 12.288 Byte');
  setText('uptime', duration(state.sys.uptime));
  setText('runtime-state', state.running ? 'Script läuft' : 'Script gestoppt');
  badge('history-state', !state.running ? 'Script gestoppt' : s.history_truncated ? 'Historie gekürzt' :
    s.storage_ok === false ? 'Historie prüfen' : 'Keine Kürzung gemeldet',
    s.history_truncated || s.storage_ok === false || !state.running ? 'warn' : '');
  const warning = s.recovery_warning;
  const message = [];
  if (!state.running) message.push('Die Runtime steht. Starte den Shelly neu, um den Logger zu laden.');
  if (s.recording_paused) message.push('Die Aufzeichnung ist angehalten. Prüfe die Storage-Keys in der Speicherdiagnose.');
  if (s.incomplete_interval) {
    const start = Number.isFinite(s.incomplete_start) ? ' · Start ' + stamp(s.incomplete_start) + ' UTC' : '';
    message.push('Unvollständiges Intervall' + start + '.');
  }
  if (warning) message.push('Recovery-Meldung · ' + (typeof warning === 'object' ? JSON.stringify(warning) : warning));
  if (s.history_truncated) message.push('Ältere Messdaten fehlen. Erste verfügbare Sequenz ' + (s.oldest_seq ?? '–') + '.');
  byId('warnings').hidden = !message.length;
  setText('warnings', message.join(' '));
  setText('key-count', state.storage.length + ' / 12');
  setText('value-bytes', number.format(bytes) + ' B');
  const remaining = state.capacity.estimated_remaining;
  setText('remaining', Number.isFinite(remaining) ? '≈ ' + number.format(remaining) : '–');
  badge('storage-health', !state.running ? 'Prüfung ausstehend' : s.storage_ok === false ? 'Integritätsfehler' : 'Storage bereit',
    state.running && s.storage_ok !== false ? 'good' : 'warn');
  renderHistory(); renderTrace(); renderStorage();
}
async function request(path, data) {
  const options = data === undefined ? {cache: 'no-store'} : {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
  };
  const response = await fetch('/sim/' + path, options);
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error?.message || result?.message || result?.error || ('HTTP ' + response.status));
  }
  if (data === undefined) return response.json();
}
async function refresh(force = false) {
  if (!force && (reading || writing)) return;
  const ticket = ++stateVersion;
  reading = true;
  try {
    const result = await request('state');
    if (ticket !== stateVersion) return;
    state = result;
    render();
    if (readFailed) notify('');
    readFailed = false;
  } catch (error) {
    if (ticket !== stateVersion) return;
    readFailed = true;
    notify('Simulatorstatus konnte nicht geladen werden. ' + error.message);
  } finally { if (ticket === stateVersion) reading = false; }
}
async function mutate(path, data, success) {
  if (!state) return;
  actions.push({ path, data, success });
  if (writing) return;
  writing = true;
  try {
    while (actions.length) {
      ++stateVersion;
      const action = actions.shift();
      try {
        await request(action.path, action.data);
      } catch (error) {
        actions.length = 0;
        await refresh(true);
        notify('Aktion fehlgeschlagen. ' + error.message);
        return;
      }
      await refresh(true);
      if (!readFailed) notify(action.success || '', true);
    }
  } finally { writing = false; }
}
function showView() {
  const storage = location.hash === '#speicher';
  const view = storage ? 'speicher' : 'pruefstand';
  byId('pruefstand').hidden = storage;
  byId('speicher').hidden = !storage;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (view !== changedView) window.scrollTo(0, 0);
  changedView = view;
  renderTrace();
}
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || !state) return;
  if (button.hasAttribute('data-input')) mutate('input', {state: button.dataset.input === 'true'});
  if (button.hasAttribute('data-seconds')) mutate('advance', {seconds: Number(button.dataset.seconds)});
  if (button.id === 'sync-toggle') mutate('sync', {synced: !state.synced});
  if (button.dataset.action === 'restart') mutate('restart', {}, 'Die Runtime wurde neu gestartet.');
  if (button.dataset.action === 'restart-custom') {
    const options = {};
    if (byId('restart-off').checked) options.input = false;
    if (byId('restart-unsynced').checked) options.synced = false;
    mutate('restart', options, 'Die Runtime wurde neu gestartet.');
  }
  if (button.dataset.action === 'clear' && confirm('Alle gespeicherten Brennerintervalle und Metadaten löschen?')) {
    mutate('clear', {}, 'Der Storage wurde gelöscht.');
  }
  if (button.id === 'prev' || button.id === 'next') {
    page += button.id === 'prev' ? -1 : 1;
    renderHistory();
  }
});
document.addEventListener('submit', event => {
  event.preventDefault();
  switch (event.target.id) {
    case 'advance-form': mutate('advance', {seconds: byId('seconds').valueAsNumber}); break;
    case 'time-form': mutate('time', {epoch: Math.floor(byId('time-value').valueAsNumber / 1000)}); break;
    case 'corrupt-form': {
      const key = byId('target-key').value;
      if (confirm('Den gespeicherten Wert von ' + key + ' absichtlich beschädigen?')) {
        mutate('corrupt', {key}, 'Der Wert von ' + key + ' wurde beschädigt.');
      }
      break;
    }
    case 'crash-form': mutate('crash', {after: byId('writes').valueAsNumber}, 'Der Runtime-Ausfall ist vorgemerkt.'); break;
  }
});
window.addEventListener('hashchange', showView);
window.addEventListener('resize', renderTrace);
showView();
refresh();
window.setInterval(() => { if (!document.hidden) refresh(); }, 4000);
