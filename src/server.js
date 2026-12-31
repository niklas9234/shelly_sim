import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Simulator } from './simulator.js';

const assets = new Map([
  ["/script/2/heizung", ["../dist/heizung.html", "text/html"]],
  ["/script/2/heizungjs", ["../dist/heizungjs.js", "application/javascript"]],
  ["/handy", ["handy.html", "text/html"]],
  ["/auswertung", ["handy.html", "text/html"]],
  ['/', ['index.html', 'text/html']],
  ['/device', ['device.html', 'text/html']],
  ['/device.js', ['device.js', 'text/javascript']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']]
]);
const maxBody = 64 * 1024;

function failure(httpStatus, message, code) {
  return Object.assign(new Error(message), { httpStatus, code });
}

async function parameters(request) {
  let length = 0;
  const parts = [];
  for await (const part of request) {
    length += part.length;
    if (length > maxBody) throw failure(413, 'Anfrage zu groß.', -32600);
    parts.push(part);
  }
  if (!length) return {};
  let data;
  try {
    data = JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw failure(400, 'Ungültiges JSON.', -32700);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw failure(400, 'JSON-Objekt erwartet.', -32602);
  }
  return data;
}

function queryParameters(query) {
  const values = Object.create(null);
  for (const [key, value] of query) {
    try { values[key] = JSON.parse(value); } catch { values[key] = value; }
  }
  return values;
}

function json(response, code, data) {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

export function createServer(simulator) {
  return http.createServer(async (req, res) => {
    let frame;
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      if (req.method === 'GET' && assets.has(path)) {
        const assetPath = path === '/' && !simulator.burnerLab ? '/device' : path;
        const [file, type] = assets.get(assetPath);
        const body = await readFile(new URL('../public/' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
        if (path === '/script/2/heizung') return res.end(body.toString().replace('<html ', '<html data-simulator="true" '));
        return res.end(body);
      }
      if (path === '/sim/device' && req.method === 'GET') return json(res, 200, simulator.deviceState());
      if (path === '/sim/state' && req.method === 'GET') return json(res, 200, simulator.state());
      if (path.startsWith('/sim/')) {
        if (req.method !== 'POST') throw failure(405, 'POST erforderlich.');
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
          throw failure(403, 'Simulatorsteuerung benötigt denselben Origin.');
        }
        simulator.control(path.slice(5), await parameters(req));
        return json(res, 200, { ok: true });
      }
      if (path === '/rpc' || path.startsWith('/rpc/')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        if (req.method === 'OPTIONS') {
          res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
          return res.end();
        }
        let method, params;
        if (path === '/rpc') {
          if (req.method !== 'POST') throw failure(405, 'POST erforderlich.');
          const request = await parameters(req);
          if (typeof request.method !== 'string') throw failure(400, 'RPC-Methode fehlt.', -32600);
          frame = { id: request.id ?? null, src: 'shelly-i4-sim', dst: request.src ?? '' };
          method = request.method;
          params = request.params ?? {};
        } else {
          if (!['GET', 'POST'].includes(req.method)) throw failure(405, 'GET oder POST erforderlich.');
          method = path.slice(5);
          params = req.method === 'GET' ? queryParameters(url.searchParams) : await parameters(req);
        }
        if (!params || typeof params !== 'object' || Array.isArray(params)) throw failure(400, 'params muss ein Objekt sein.', -32602);
        if (!simulator.runtime.running) throw failure(503, 'Script gestoppt. Runtime neu starten.', -32603);
        const result = simulator.runtime.rpc(method, params);
        return json(res, 200, frame ? { ...frame, result } : result);
      }
      throw failure(404, 'Route nicht gefunden.');
    } catch (error) {
      const code = Number.isInteger(error.code) ? error.code : -32603;
      const status = error.httpStatus ?? (code === -32601 ? 404 : code === -32602 || error instanceof TypeError || error instanceof RangeError ? 400 : 500);
      const detail = { code, message: error.message };
      json(res, frame ? 200 : status, frame ? { ...frame, error: detail } : detail);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT ?? 8080);
  const server = createServer(new Simulator(resolve(process.env.SIM_DIR || '.sim'), process.argv[2]));
  server.listen(port, host, () => {
    console.log('Simulator running at http://' + (host === '127.0.0.1' ? 'localhost' : host) + ':' + server.address().port);
  });
}
