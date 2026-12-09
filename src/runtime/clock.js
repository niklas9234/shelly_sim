function milliseconds(seconds, label) {
  const ms = seconds * 1000;
  if (typeof seconds !== 'number' || !Number.isSafeInteger(ms) || ms < 0 || ms > 8.64e15) {
    throw new RangeError(label + ' must be nonnegative and representable in whole milliseconds');
  }
  return ms;
}

// Timer deadlines are monotonic: setting wall time (including backwards) never reschedules them.
export class Clock {
  constructor(epoch, synced = true) {
    this.elapsedMs = 0;
    this.setTime(epoch);
    this.setSynced(synced);
  }

  get epoch() {
    return (this.baseMs + this.elapsedMs) / 1000;
  }

  setTime(epoch) {
    this.baseMs = milliseconds(epoch, 'Unix time') - this.elapsedMs;
  }

  setSynced(synced) {
    if (typeof synced !== 'boolean') throw new TypeError('synced must be boolean');
    this.synced = synced;
  }

  sys() {
    return {
      unixtime: this.synced ? Math.floor(this.epoch) : null,
      uptime: Math.floor(this.elapsedMs / 1000)
    };
  }

  target(seconds) {
    const target = this.elapsedMs + milliseconds(seconds, 'Advance');
    if (!Number.isSafeInteger(target) || this.baseMs + target > 8.64e15) {
      throw new RangeError('Advance exceeds virtual clock range');
    }
    return target;
  }
}
