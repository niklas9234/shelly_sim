import vm from 'node:vm';
import {Clock} from './clock.js';
import {Timers} from './timers.js';

export class RpcError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function register(handlers, entry, label) {
  if (typeof entry.callback !== 'function') throw new TypeError(label + ' callback required');
  if (handlers.size >= 5) throw new RangeError('Maximum 5 ' + label + ' per script');
  const handle = (handlers.lastHandle || 0) + 1;
  handlers.lastHandle = handle;
  handlers.set(handle, entry);
  return handle;
}

function checkBoolean(value, name) {
  if (typeof value !== 'boolean') throw new TypeError(name + ' must be boolean');
}

// Runs trusted local device scripts. Context isolation models script lifecycle, not hostile tenants.
export class Runtime {
  #context;
  #compiled;
  #scriptConsole;
  #storage;
  #statuses;
  #rpcs;
  #timers;
  #clock;
  #input;
  #writesLeft;
  #pending;
  #dispatch = new vm.Script('__deliverShellyCallback()', {filename: 'shelly-event'});
  #running = false;

  constructor({storage, scriptSource, filename = "shelly-script.js", scriptConsole = console, epoch = 1797008400, input = false, synced = true}) {
    this.#storage = storage;
    this.#compiled = new vm.Script(scriptSource, {filename});
    this.#scriptConsole = scriptConsole;
    this.#clock = new Clock(epoch, synced);
    this.restart({input, synced});
  }

  get input() { return this.#input; }
  get epoch() { return this.#clock.epoch; }
  get synced() { return this.#clock.synced; }
  get running() { return this.#running; }
  sys() { return this.#clock.sys(); }

  #assertRunning() {
    if (!this.running) throw new RpcError(-32000, 'Script stopped; restart required');
  }

  #stop() {
    this.#running = false;
    this.#statuses.clear();
    this.#rpcs.clear();
    this.#timers.entries.clear();
    this.#context = undefined;
    this.#pending = undefined;
  }

  #run(compiled) {
    try {
      const result = compiled.runInContext(this.#context, {timeout: 1000});
      this.#assertRunning();
      return result;
    } catch (error) {
      this.#stop();
      throw error;
    }
  }

  #invoke(callback, args) {
    this.#pending = () => callback(...args);
    try {
      return this.#run(this.#dispatch);
    } finally {
      this.#pending = undefined;
    }
  }

  #mutate(operation, args) {
    this.#assertRunning();
    this.#storage[operation](...args);
    if (this.#writesLeft !== null && --this.#writesLeft === 0) {
      this.#stop();
      const error = new Error('Simulated power loss after persistent storage write');
      error.code = 'SIM_CRASH';
      throw error;
    }
  }

  crashAfter(writes) {
    if (!Number.isSafeInteger(writes) || writes <= 0) {
      throw new RangeError('crashAfter expects a positive number of storage writes');
    }
    this.#assertRunning();
    this.#writesLeft = writes;
  }

  #component(name, id) {
    const key = String(name).toLowerCase();
    if (key === 'sys') return this.sys();
    const component = id === undefined ? key : key + ':' + id;
    if (/^input:[0-3]$/.test(component)) {
      return {id: Number(component.slice(-1)), state: component === 'input:0' && this.input};
    }
    return null;
  }

  restart({input = this.input, synced = this.synced} = {}) {
    checkBoolean(input, 'input');
    const clock = new Clock(this.epoch, synced);
    if (this.#running) this.#stop();
    this.#clock = clock;
    this.#input = input;
    this.#writesLeft = null;
    this.#statuses = new Map();
    this.#rpcs = new Map();
    this.#timers = new Timers(clock, (callback, args) => this.#invoke(callback, args));
    const storage = this.#storage;
    const globals = {
      Shelly: {
        getComponentStatus: (key, id) => this.#component(key, id),
        addStatusHandler: (callback, userdata) => register(this.#statuses, {callback, userdata}, 'status handlers'),
        removeStatusHandler: (handle) => { this.#statuses.delete(handle); }
      },
      Timer: {
        set: (...args) => this.#timers.set(...args),
        clear: (handle) => this.#timers.clear(handle)
      },
      Script: {
        storage: {
          get length() { return storage.length; },
          key: (index) => storage.key(index),
          getItem: (key) => storage.getItem(key),
          setItem: (key, value) => this.#mutate('setItem', [key, value]),
          removeItem: (key) => this.#mutate('removeItem', [key]),
          clear: () => this.#mutate('clear', [])
        },
        addRpcHandler: (method, callback, userdata) => {
          if (typeof method !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(method)) {
            throw new TypeError('Expected an unqualified RPC method name');
          }
          if (this.#handler(method)) throw new Error('RPC already registered: ' + method);
          return register(this.#rpcs, {method, callback, userdata}, 'RPC handlers');
        },
        removeRpcHandler: (handle) => { this.#rpcs.delete(handle); }
      },
      console: {log: this.#scriptConsole.log, warn: this.#scriptConsole.warn, error: this.#scriptConsole.error}
    };
    Object.defineProperty(globals, '__deliverShellyCallback', {value: () => this.#pending()});
    this.#context = vm.createContext(globals, {
      codeGeneration: {strings: false, wasm: false},
      microtaskMode: 'afterEvaluate'
    });
    this.#running = true;
    this.#run(this.#compiled);
  }

  #emit(event) {
    if (!this.running) return;
    for (const handle of [...this.#statuses.keys()]) {
      const handler = this.#statuses.get(handle);
      if (handler) this.#invoke(handler.callback, [structuredClone(event), handler.userdata]);
    }
  }

  setInput(state) {
    checkBoolean(state, 'input');
    if (state === this.input) return;
    this.#input = state;
    this.#emit({component: 'input:0', name: 'input', id: 0, delta: {id: 0, state}, ts: this.sys().unixtime});
  }

  advance(seconds) { this.#timers.advance(seconds); }

  #emitTime() {
    const {unixtime} = this.sys();
    this.#emit({component: 'sys', name: 'sys', delta: {unixtime}, ts: unixtime});
  }

  setSynced(synced) {
    if (synced === this.synced) return;
    this.#clock.setSynced(synced);
    this.#emitTime();
  }

  setTime(epoch) {
    this.#clock.setTime(epoch);
    this.#emitTime();
  }

  #handler(method) {
    for (const handler of this.#rpcs.values()) {
      if (handler.method === method) return handler;
    }
  }

  rpc(method, params = {}) {
    this.#assertRunning();
    const handler = typeof method === 'string' && method.startsWith('Script.') && this.#handler(method.slice(7));
    if (!handler) throw new RpcError(-32601, 'Unknown RPC method: ' + method);
    if (!params || typeof params !== 'object' || Array.isArray(params)) throw new RpcError(-32602, 'Expected RPC parameter object');
    if (params.id !== undefined && params.id !== 1) throw new RpcError(-32602, 'Only script slot 1 is available');
    let reply;
    const answer = (value) => {
      if (reply) throw new Error('RPC already answered');
      reply = value;
    };
    const request = {
      result: (value) => answer({result: structuredClone(value)}),
      error: (code, message) => answer({error: new RpcError(code, message)})
    };
    this.#invoke(handler.callback, [request, structuredClone(params), handler.userdata]);
    if (!reply) throw new RpcError(-32603, 'RPC handler returned without a synchronous response');
    if (reply.error) throw reply.error;
    return reply.result;
  }
}
