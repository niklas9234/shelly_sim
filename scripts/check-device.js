import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const rules = [
  [/\b(?:async|await|Promise)\b/, 'asynchrone JavaScript-APIs'],
  [/\bclass\b/, 'ES-Klassen'],
  [/\b(?:import|export)\b/, 'ES-Module'],
  [/\b(?:require|module|exports|process|Buffer|__dirname|__filename)\b/, 'Node.js-APIs'],
  [/\b(?:window|document|navigator|localStorage|fetch|XMLHttpRequest)\b/, 'Browser-APIs'],
  [/\b(?:setTimeout|setInterval|clearTimeout|clearInterval)\b/, 'Host-Timer (Shelly verwendet Timer.set und Timer.clear)'],
];

// Preserve line numbers when ignoring comments and quoted literals. This is a
// conservative source check, not a parser for the device's JavaScript dialect.
function maskQuotedText(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"/g,
    match => match.replace(/[^\n]/g, ' '));
}

export function checkDevice(source, filename = 'device/burner_logger.js') {
  const issues = [];
  try {
    new Script(source, { filename });
  } catch (error) {
    issues.push(`${filename}: Syntaxfehler: ${error.message}`);
  }
  const lines = maskQuotedText(source).split('\n');
  for (const [i, line] of lines.entries()) {
    for (const [pattern, name] of rules) {
      const match = pattern.exec(line);
      if (match) issues.push(`${filename}:${i + 1}: ${name} (${match[0]})`);
    }
  }
  return issues;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2] || fileURLToPath(new URL('../device/burner_logger.js', import.meta.url));
  const issues = checkDevice(readFileSync(file, 'utf8'), file);
  if (issues.length) {
    console.error(issues.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`${file}: Syntax gültig, keine Treffer im Shelly-Kompatibilitätscheck.`);
  }
}
