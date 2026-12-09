const field = id => document.getElementById(id);
let revision = 0;

function showError(message) {
  field('feedback').textContent = message;
  field('feedback').hidden = !message;
}

async function refresh() {
  const request = ++revision;
  try {
    const response = await fetch('/sim/device', {cache: 'no-store'});
    if (!response.ok) throw new Error('Statusabfrage fehlgeschlagen (HTTP ' + response.status + ')');
    const state = await response.json();
    if (request !== revision) return;
    field('script').textContent = state.script;
    field('running').textContent = state.running ? 'Script läuft' : 'Script gestoppt';
    field('input-state').textContent = state.input ? 'true · EIN' : 'false · AUS';
    field('clock').textContent = new Date(state.epoch * 1000).toISOString().slice(0, 19).replace('T', ' ');
    field('sync').textContent = state.synced ? 'synchronisiert' : 'unsynchronisiert';
    field('output').textContent = state.console.map(entry => '[' + entry.level + '] ' + entry.message).join('\n') || 'Noch keine Ausgaben.';
  } catch (error) {
    if (request === revision) showError(error.message);
  }
}

async function control(action, params) {
  showError('');
  try {
    const response = await fetch('/sim/' + action, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(params)
    });
    if (!response.ok) throw new Error((await response.json()).message);
  } catch (error) {
    showError(error.message);
  }
  await refresh();
}

for (const button of document.querySelectorAll('[data-action]')) {
  button.onclick = () => {
    const action = button.dataset.action;
    if (action === 'restart') control('restart', {});
    else control('input', {state: action === 'on'});
  };
}
field('advance').onsubmit = event => {
  event.preventDefault();
  control('advance', {seconds: field('seconds').valueAsNumber});
};
refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 1500);
