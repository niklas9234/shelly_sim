// Equal deadlines are delivered in registration order. A callback can cancel or add a timer.
export class Timers {
  constructor(clock, invoke) {
    this.clock = clock;
    this.invoke = invoke;
    this.entries = new Map();
    this.nextHandle = 1;
  }

  set(period, repeat, callback, userdata) {
    if (this.entries.size >= 5) throw new RangeError('Maximum 5 timers per script');
    if (!Number.isInteger(period) || period <= 0 || period > 2147483647) {
      throw new RangeError('Timer period must be 1..2147483647 milliseconds');
    }
    if (typeof repeat !== 'boolean' || typeof callback !== 'function') {
      throw new TypeError('Timer.set expects a repeat flag and a callback');
    }
    const handle = this.nextHandle++;
    this.entries.set(handle, {period, repeat, callback, userdata, due: this.clock.elapsedMs + period});
    return handle;
  }

  clear(handle) {
    this.entries.delete(handle);
  }

  advance(seconds) {
    const target = this.clock.target(seconds);
    let count = 0;
    while (true) {
      let next;
      for (const entry of this.entries) {
        if (entry[1].due <= target && (!next || entry[1].due < next[1].due)) next = entry;
      }
      if (!next) break;
      // Prevent a debug request from monopolising the server. No due event is skipped.
      if (++count > 100000) throw new RangeError('Advance interrupted after 100000 timer callbacks');
      const [handle, timer] = next;
      this.clock.elapsedMs = timer.due;
      if (timer.repeat) timer.due += timer.period;
      else this.entries.delete(handle);
      this.invoke(timer.callback, [timer.userdata]);
    }
    this.clock.elapsedMs = target;
  }
}
