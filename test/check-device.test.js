import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDevice } from '../scripts/check-device.js';

test('Kompatibilitätscheck akzeptiert Shelly-Script und ignoriert Kommentare und Stringliterale', () => {
  const source = `/* class */ let input = Shelly.getComponentStatus("input:0");
    // process.exit() and window
    Script.storage.setItem("Buffer", 'async await');`;
  assert.deepEqual(checkDevice(source), []);
});

test('Kompatibilitätscheck meldet Syntax und offensichtliche Plattformabweichungen', () => {
  assert.match(checkDevice('function ()')[0], /Syntaxfehler/);
  const source = `async function start() {
    await fetch(window.location);
    return require("fs").readFileSync(process.argv[1]);
  }
  class App {}`;
  const messages = checkDevice(source).join('\n');
  for (const name of ['asynchrone JavaScript-APIs', 'Browser-APIs', 'Node.js-APIs', 'ES-Klassen']) {
    assert.ok(messages.includes(name), name);
  }
  assert.match(messages, /:3: Node.js/);
  assert.match(checkDevice('export default 0').join('\n'), /ES-Module/);
});
