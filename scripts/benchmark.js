import { benchmark } from '../src/benchmark.js';

console.log('Kapazität eines 1024-Byte-Blocks einschließlich Adler-32-Prüfsumme.');
console.log('Gleiche Folge von Beispielintervallen ab Sequenz 42. Tatsächliche Kapazität hängt von den Werten ab.');
console.table(benchmark().map(({ name, count, bytes }) => ({
  Format: name,
  Intervalle: count,
  Byte: bytes,
})));
