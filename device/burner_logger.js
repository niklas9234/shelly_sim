// Shelly i4 Gen4, input:0 configured as a switch. All stored text is ASCII.
// Keep only one small descriptor per block in memory. Load rows on demand.
let blocks = [];
let order = [];
let count = 0;
let paused = false;
let meta;
let lastTime = null;
let lastUptime = 0;

function freshMeta() {
  return {rev: 0, high: 0, open: null, first: 0, truncated: false,
    incomplete: false, orphan: null, warning: null};
}

function checksum(s) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < s.length; i++) {
    a = (a + s.charCodeAt(i)) % 65521;
    b = (b + a) % 65521;
  }
  return b * 65536 + a;
}

function pack(s) {
  return checksum(s) + '|' + s;
}

function unpack(raw) {
  if (typeof raw !== 'string') return null;
  let pos = raw.indexOf('|');
  if (pos < 1) return null;
  let s = raw.slice(pos + 1);
  if (raw.slice(0, pos) !== '' + checksum(s)) return null;
  return s;
}

function uint(n) {
  return typeof n === 'number' && n >= 0 && n <= 9007199254740991 && Math.floor(n) === n;
}

function decimal(s) {
  let n = parseInt(s, 10);
  if (!(n >= 0 && n <= 9007199254740991) || '' + n !== s) return -1;
  return n;
}

function stamp(n) {
  if (n === null) return '-';
  return '' + n;
}

// Fixed fields keep malformed metadata out of the parser. The format version
// and every field (including an open start) are covered by the checksum.
function encodeMeta() {
  return pack('1,' + meta.rev + ',' + meta.high + ',' + stamp(meta.open) +
    ',' + meta.first + ',' + (meta.truncated ? '1' : '0') +
    ',' + (meta.incomplete ? '1' : '0') + ',' + stamp(meta.orphan) +
    ',' + (meta.warning === null ? '' : meta.warning));
}

function readMeta(raw) {
  let s = unpack(raw);
  if (s === null) return null;
  let f = s.split(',');
  if (f.length !== 9 || f[0] !== '1') return null;
  let r = freshMeta();
  r.rev = decimal(f[1]);
  r.high = decimal(f[2]);
  if (f[3] !== '-') r.open = decimal(f[3]);
  r.first = decimal(f[4]);
  r.truncated = f[5] === '1';
  r.incomplete = f[6] === '1';
  if (f[7] !== '-') r.orphan = decimal(f[7]);
  r.warning = f[8] === '' ? null : f[8];
  if (r.rev < 1 || r.high < 0 || r.open === -1 || r.first < 0 ||
      r.first > r.high || r.orphan === -1 || f[8].length > 160 ||
      (f[5] !== '0' && f[5] !== '1') || (f[6] !== '0' && f[6] !== '1')) return null;
  return r;
}

function saveMeta() {
  // A complete update leaves both copies capable of recovering an open run.
  // A power cut between writes leaves a detectable revision mismatch.
  meta.rev++;
  let value = encodeMeta();
  let first = meta.rev % 2 === 0;
  Script.storage.setItem(first ? 'metaA' : 'metaB', value);
  Script.storage.setItem(first ? 'metaB' : 'metaA', value);
}

function decodeRow(s) {
  let f = s.split(',');
  if (f.length !== 3) return null;
  let row = {seq: decimal(f[0]), start: decimal(f[1]), end: decimal(f[2])};
  if (row.seq < 1 || row.start < 0 || row.end < row.start) return null;
  return row;
}

function inspectBlock(id, raw) {
  let payload = unpack(raw);
  if (payload === null) return null;
  let rows = payload.split(';');
  let first = decodeRow(rows[0]);
  if (first === null) return null;
  let prev = first;
  let gap = false;
  for (let i = 1; i < rows.length; i++) {
    let row = decodeRow(rows[i]);
    if (row === null || row.seq <= prev.seq || row.start < prev.end) return null;
    if (row.seq !== prev.seq + 1) gap = true;
    prev = row;
  }
  return {id: id, first: first, last: prev, count: rows.length, bytes: raw.length, gap: gap};
}

function integrityError(message) {
  paused = true;
  meta.truncated = true;
  meta.warning = message;
}

function readBlocks() {
  let byAge = [];
  for (let i = 0; i < 10; i++) {
    let raw = Script.storage.getItem('b' + i);
    blocks.push(null);
    if (raw === null) continue;
    let block = inspectBlock(i, raw);
    if (block === null) {
      integrityError('Invalid checksum or intervals in b' + i);
      continue;
    }
    let j = byAge.length;
    while (j > 0 && byAge[j - 1].first.seq > block.first.seq) {
      byAge[j] = byAge[j - 1];
      j--;
    }
    byAge[j] = block;
  }
  for (let k = 0; k < byAge.length; k++) {
    let current = byAge[k];
    if (current.first.seq === 1 && current.id !== 0) integrityError('First sequence outside b0');
    if (order.length > 0) {
      let prev = order[order.length - 1];
      if (current.first.seq <= prev.last.seq || current.first.start < prev.last.end) {
        integrityError('Conflicting sequence or times in b' + current.id);
        continue;
      }
      if (current.id !== (prev.id + 1) % 10 || current.first.seq !== prev.last.seq + 1) {
        integrityError('Gap in block order or sequence before b' + current.id);
      }
    }
    if (current.gap) integrityError('Sequence gap in b' + current.id);
    blocks[current.id] = current;
    order.push(current);
    count += current.count;
  }
}

function firstRow() {
  return order.length === 0 ? null : order[0].first;
}

function lastRow() {
  return order.length === 0 ? null : order[order.length - 1].last;
}

function loseRun(message) {
  meta.incomplete = true;
  if (meta.open !== null) meta.orphan = meta.open;
  meta.open = null;
  meta.warning = message;
}

function boot() {
  let a = Script.storage.getItem('metaA');
  let b = Script.storage.getItem('metaB');
  let ma = readMeta(a);
  let mb = readMeta(b);
  let fresh = a === null && b === null;
  if (ma !== null) meta = ma;
  if (mb !== null && (ma === null || mb.rev > ma.rev)) meta = mb;
  let previous = encodeMeta();
  if (!fresh && (ma === null || mb === null || a !== b)) {
    meta.warning = 'Recovered metadata from replica or log blocks';
  }
  readBlocks();
  let lo = firstRow();
  let hi = lastRow();
  let low = lo === null ? 0 : lo.seq;
  let high = hi === null ? 0 : hi.seq;
  if (ma === null && mb === null && hi !== null) {
    meta.warning = paused ? meta.warning : 'Reconstructed metadata from blocks; open start unknown';
    meta.incomplete = true;
  }
  // The new block may already be durable while metadata still describes its
  // open run. Consume that start only if this exact row proves completion.
  if (hi !== null && hi.seq === meta.high + 1 && hi.start === meta.open) meta.open = null;
  if (meta.high > high) integrityError('Missing newest intervals referenced by metadata');
  if (meta.high < high || meta.first !== low) {
    if (!paused && ma !== null && mb !== null) meta.warning = 'Reconciled log blocks with metadata';
    // Moving the first sequence is normal only during an interrupted append.
    if (meta.first > 0 && meta.first !== low && meta.high === high) {
      integrityError('Missing oldest intervals referenced by metadata');
    }
    if (high > meta.high) meta.high = high;
    meta.first = low;
  }
  if (low > 1) meta.truncated = true;
  let state = Shelly.getComponentStatus('input:0').state;
  if (meta.open !== null && !state) loseRun('Input off at boot; end of open run unknown');
  if (meta.open !== null && hi !== null && meta.open < hi.end) loseRun('Open start overlaps history');
  if (state && meta.open === null) {
    meta.incomplete = true;
    if (!paused) meta.warning = 'Input on at boot; start unknown';
  }
  if (fresh || a !== b || ma === null || mb === null || previous !== encodeMeta()) saveMeta();
}

function formatRow(row) {
  return row.seq + ',' + row.start + ',' + row.end;
}

function appendRun(row) {
  let text = formatRow(row);
  let id = 0;
  let current = order.length === 0 ? null : order[order.length - 1];
  let encoded = pack(text);
  let extend = false;
  if (current !== null) {
    id = current.id;
    let payload = unpack(Script.storage.getItem('b' + id));
    if (payload === null) {
      integrityError('Invalid checksum while appending to b' + id);
      return false;
    }
    let candidate = pack(payload + ';' + text);
    if (candidate.length <= 1024) {
      encoded = candidate;
      extend = true;
    } else {
      id = (id + 1) % 10;
    }
  }
  // Data first. Boot reconciles a committed row against the former open start.
  Script.storage.setItem('b' + id, encoded);
  if (extend) {
    current.last = row;
    current.count++;
    current.bytes = encoded.length;
  } else {
    if (blocks[id] !== null) {
      count -= blocks[id].count;
      order.splice(0, 1);
      meta.truncated = true;
    }
    let block = {id: id, first: row, last: row, count: 1, bytes: encoded.length, gap: false};
    blocks[id] = block;
    order.push(block);
  }
  count++;
  meta.first = order[0].first.seq;
  meta.high = row.seq;
  return true;
}

function onInput(event) {
  if (paused) return;
  if (event.component !== 'input:0' && event.component !== 'sys') return;
  let sys = Shelly.getComponentStatus('sys');
  let now = sys.unixtime;
  // Both counters have second resolution. Allow one second of rounding when
  // comparing elapsed wall time to uptime within this boot.
  let rollback = uint(now) && lastTime !== null &&
    (now < lastTime || (uint(sys.uptime) && now + 1 < lastTime + sys.uptime - lastUptime));
  lastTime = uint(now) ? now : null;
  lastUptime = sys.uptime;
  if (rollback) {
    if (meta.open !== null) loseRun('Clock moved backwards during open run');
    else meta.warning = 'Clock moved backwards';
    saveMeta();
  }
  if (event.component !== 'input:0' || !event.delta || typeof event.delta.state !== 'boolean') return;
  let last = lastRow();
  if (event.delta.state) {
    if (meta.open !== null) return;
    if (!uint(now)) loseRun('Start observed without synchronized time');
    else if (last !== null && now < last.end) loseRun('Start precedes previous end');
    else meta.open = now;
  } else {
    if (meta.open === null) return;
    if (!uint(now)) loseRun('End observed without synchronized time');
    else if (now < meta.open) loseRun('End precedes start; clock moved backwards');
    else if (appendRun({seq: meta.high + 1, start: meta.open, end: now})) meta.open = null;
  }
  saveMeta();
}

function remainingCapacity() {
  if (paused) return 0;
  let width = 26; // typical row: 3 sequence digits and two ten-digit Unix times
  let hi = lastRow();
  if (hi !== null) width = formatRow({seq: meta.high + 1, start: hi.end, end: hi.end}).length;
  let free = (10 - order.length) * Math.floor((1024 - 11 + 1) / (width + 1));
  if (order.length > 0) free += Math.floor((1024 - order[order.length - 1].bytes) / (width + 1));
  return free;
}

function getStatus(request) {
  let lo = firstRow();
  let hi = lastRow();
  request.result({
    input_state: Shelly.getComponentStatus('input:0').state,
    time_synced: uint(Shelly.getComponentStatus('sys').unixtime),
    current_start: meta.open, stored_runs: count,
    oldest_seq: lo === null ? null : lo.seq, newest_seq: hi === null ? null : hi.seq,
    oldest_timestamp: lo === null ? null : lo.start, newest_timestamp: hi === null ? null : hi.end,
    history_truncated: meta.truncated, storage_ok: !paused, recovery_warning: meta.warning,
    recording_paused: paused, incomplete_interval: meta.incomplete,
    incomplete_start: meta.orphan, estimated_remaining: remainingCapacity()
  });
}

function getLog(request, params) {
  let p = params || {};
  let from = p.from === undefined ? 0 : p.from;
  let to = p.to === undefined ? 9007199254740991 : p.to;
  let cursor = p.cursor === undefined ? 0 : p.cursor;
  let limit = p.limit === undefined ? 50 : p.limit;
  if (!uint(from) || !uint(to) || !uint(cursor) || !uint(limit) ||
      from > to || limit < 1 || limit > 100) {
    request.error(-32602, 'Expected nonnegative integer bounds and limit 1..100');
    return;
  }
  let runs = [];
  for (let i = 0; i < order.length; i++) {
    let block = order[i];
    if (block.last.seq <= cursor || block.last.end < from || block.first.start > to) continue;
    let payload = unpack(Script.storage.getItem('b' + block.id));
    if (payload === null) {
      integrityError('Invalid checksum while reading b' + block.id);
      request.error(-32603, meta.warning);
      return;
    }
    let rows = payload.split(';');
    for (let j = 0; j < rows.length; j++) {
      let row = decodeRow(rows[j]);
      if (row.seq <= cursor || row.end < from || row.start > to) continue;
      if (runs.length === limit) {
        request.result({runs: runs, next_cursor: runs[runs.length - 1].seq});
        return;
      }
      runs.push(row);
    }
  }
  request.result({runs: runs, next_cursor: null});
}

meta = freshMeta();
boot();
let bootTime = Shelly.getComponentStatus('sys');
lastTime = uint(bootTime.unixtime) ? bootTime.unixtime : null;
lastUptime = bootTime.uptime;
Shelly.addStatusHandler(onInput);
Script.addRpcHandler('GetBurnerStatus', getStatus);
Script.addRpcHandler('GetBurnerLog', getLog);
