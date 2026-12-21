import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createFakeRobot, FAKE_PASSWORD } from './fake-robot.mjs';

const EDITOR_DIR = fileURLToPath(new URL('../editor', import.meta.url));
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

async function serveEditor(req, res) {
  try {
    const path = decodeURIComponent(req.url.split('?')[0]);
    const file = resolve(EDITOR_DIR, `.${path === '/' ? '/index.html' : path}`);
    if (!file.startsWith(EDITOR_DIR + sep)) throw new Error('outside editor folder');
    const content = await readFile(file);
    res.writeHead(200, {
      'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
      'content-security-policy': "default-src 'self'",
      'cache-control': 'no-store',
    });
    res.end(content);
  } catch {
    res.writeHead(404).end('Nicht gefunden');
  }
}

function forwardTo(robotUrl) {
  if (!URL.canParse(robotUrl) || new URL(robotUrl).protocol !== 'http:') {
    throw new Error(`Adresse des Roboters muss mit http:// beginnen: ${robotUrl}`);
  }
  return (req, res) => {
    const forwarded = request(new URL(req.url, robotUrl), { method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      // Anders als pipe() beendet pipeline() die Antwort auch, wenn der Roboter mittendrin abbricht.
      pipeline(answer, res, () => {});
    });
    forwarded.on('error', () => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'ROBOT_UNREACHABLE', message: 'Roboter nicht erreichbar' } }));
    });
    res.on('close', () => forwarded.destroy());
    req.pipe(forwarded);
  };
}

/** Liefert den Editor aus. API-Aufrufe gehen an robotUrl oder an den simulierten Roboter. */
export function createDevServer({ robotUrl, fakeRobot = createFakeRobot() } = {}) {
  const robot = robotUrl ? forwardTo(robotUrl) : fakeRobot;
  return createServer((req, res) => (req.url.startsWith('/api/') ? robot : serveEditor)(req, res));
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { port: { type: 'string', default: '8080' }, robot: { type: 'string' } },
  });
  createDevServer({ robotUrl: values.robot }).listen(Number(values.port), '127.0.0.1', () => {
    console.log(`Editor: http://127.0.0.1:${values.port}  Roboter: ${values.robot ?? `simuliert, Passwort ${FAKE_PASSWORD}`}`);
  });
}
