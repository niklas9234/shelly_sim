// Each encoder receives the same prefix of one deterministic heating history.
// Durations vary from 5 to 18 minutes, idle periods from 10 to 30 minutes.
function nextRun(runs) {
  const i = runs.length;
  const previous = runs[i - 1];
  const start = previous ? previous.end + 600 + (i * 193) % 1201 : 1796832212;
  return { seq: 42 + i, start, end: start + 300 + (i * 127) % 781 };
}

function withChecksum(payload) {
  let a = 1;
  let b = 0;
  // All four payloads below contain ASCII only.
  for (let i = 0; i < payload.length; i++) {
    a = (a + payload.charCodeAt(i)) % 65521;
    b = (b + a) % 65521;
  }
  return (b * 65536 + a) + '|' + payload;
}

function encodeDelta(runs) {
  const entries = runs.map(({ seq, start, end }, i) => {
    const duration = end - start;
    if (i === 0) return [seq, start, duration].join(',');
    const prev = runs[i - 1];
    return [seq - prev.seq, start - prev.end, duration].join(',');
  });
  return entries.join(';');
}

const encoders = [
  ['JSON-Objekte', runs => JSON.stringify(runs)],
  ['JSON-Arrays', runs => JSON.stringify(runs.map(r => [r.seq, r.start, r.end]))],
  ['CSV', runs => runs.map(r => [r.seq, r.start, r.end].join(',')).join(';')],
  ['Delta', encodeDelta],
];

export function benchmark() {
  return encoders.map(([name, encode]) => {
    const runs = [];
    let bytes = 0;
    while (true) {
      runs.push(nextRun(runs));
      const size = Buffer.byteLength(withChecksum(encode(runs)), 'utf8');
      if (size > 1024) return { name, count: runs.length - 1, bytes };
      bytes = size;
    }
  });
}
