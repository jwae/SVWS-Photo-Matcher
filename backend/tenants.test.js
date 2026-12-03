import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startBackend } from './server.js';

async function close(server) {
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}

async function fixture(t, config) {
  const requests = [];
  let slowStarted;
  const slow = new Promise(resolve => { slowStarted = resolve; });
  const upstream = http.createServer((req, res) => {
    requests.push({ url: req.url, auth: req.headers.authorization, method: req.method });
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/benutzer/angemeldet/daten')) {
      res.end(JSON.stringify({ kompetenzen: [11, 12] }));
    } else if (req.url.endsWith('/schule/stammdaten')) {
      res.end(JSON.stringify({ idSchuljahresabschnitt: 1 }));
    } else if (req.url.endsWith('/auswahlliste')) {
      res.end(JSON.stringify({ klassen: [], schueler: [] }));
    } else if (req.url.endsWith('/schueler/99/stammdaten')) {
      slowStarted(); // deliberately held open until logout cancels it
    } else if (req.url === '/config/db/schemata') {
      res.end(JSON.stringify(['gym', 'real']));
    } else {
      res.end(JSON.stringify({ target: req.url, auth: req.headers.authorization }));
    }
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => close(upstream));
  const target = `http://127.0.0.1:${upstream.address().port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfm-tenants-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const configPath = path.join(dir, 'config.ini');
  fs.writeFileSync(configPath, config(target));
  const backend = await startBackend({ configPath });
  t.after(() => close(backend));
  const base = `http://127.0.0.1:${backend.address().port}/api/svws`;
  const post = (route, body, token) => fetch(`${base}/meta/${route}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(token && { 'x-svws-session': token }) }, body: JSON.stringify(body),
  });
  const login = async (schoolId, username = 'user') => {
    const response = await post('login', {
      schoolId, credentials: { username, password: 'test-only' },
      serverName: 'http://invalid.example', dbName: 'unconfigured',
    });
    assert.equal(response.status, 200);
    return (await response.json()).sessionToken;
  };
  return { base, post, login, requests, slow, target };
}

const multi = target => `[svws9]\nserver=${target}\nschema=gym\nname=Gymnasium\n[svws2]\nserver=${target}\nschema=real\nname=Realschule`;

test('Parallele Sitzungen binden Schule und Zugangsdaten trotz manipulierter Header; Logout ist isoliert', async t => {
  const f = await fixture(t, multi);
  assert.equal((await f.post('login', { credentials: { username: 'a', password: '' } })).status, 400);
  assert.equal((await f.post('schemata', { serverName: f.target })).status, 403);
  const [a, b] = await Promise.all([f.login('svws9', 'alice'), f.login('svws2', 'bob')]);
  assert.ok(a && b && a !== b);
  const photo = (token, id = 1, method = 'GET') => fetch(`${f.base}/db/schueler/${id}/stammdaten`, {
    method,
    headers: { 'x-svws-session': token, 'x-svws-server-base': 'http://invalid.example', 'x-svws-db-name': 'other', authorization: 'Basic invalid' },
  });
  const [ra, rb] = await Promise.all([photo(a), photo(b)]);
  assert.equal(ra.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ra.json(), { target: '/db/gym/schueler/1/stammdaten', auth: `Basic ${Buffer.from('alice:test-only').toString('base64')}` });
  assert.deepEqual(await rb.json(), { target: '/db/real/schueler/1/stammdaten', auth: `Basic ${Buffer.from('bob:test-only').toString('base64')}` });
  assert.equal((await photo(a, 2, 'PATCH')).status, 200);
  assert.equal((await f.post('login', { schoolId: 'svws2' }, a)).status, 409);
  for (const route of ['/config/db/schemata', '//invalid.example', '/schueler/%2e%2e%2fother/stammdaten']) {
    assert.equal((await fetch(`${f.base}/db${route}`, { headers: { 'x-svws-session': a } })).status, 403);
  }
  const pending = photo(a, 99);
  await f.slow;
  assert.equal((await f.post('logout', {}, a)).status, 204);
  assert.notEqual((await pending).status, 200);
  assert.equal((await photo(a)).status, 401);
  assert.equal((await photo(b)).status, 200);
  const c = await f.login('svws2', 'carol');
  assert.equal((await photo(c)).status, 200);
  assert.ok(!f.requests.some(r => r.url === '/config/db/schemata'));
  await f.post('logout', {}, b);
  await f.post('logout', {}, c);
});

test('Einzelne Schule wird automatisch verwendet; fehlende Sitzung kann die Bindung nicht umgehen', async t => {
  const f = await fixture(t, target => `[svws]\nserver=${target}\nschema=gym\nname=Gymnasium`);
  const token = await f.login(undefined);
  const response = await fetch(`${f.base}/db/schueler/1/stammdaten`, { headers: { 'x-svws-server-base': f.target, 'x-svws-db-name': 'real' } });
  assert.equal(response.status, 401);
  await f.post('logout', {}, token);
});

test('Freier und servervorbelegter Betrieb behalten Schemaabfrage und bisherigen Login', async t => {
  for (const configured of [false, true]) {
    const f = await fixture(t, target => `[svws]\nserver=${configured ? target : ''}`);
    assert.equal((await f.post('schemata', { serverName: f.target })).status, 200);
    const response = await f.post('login', { serverName: f.target, dbName: 'gym', credentials: { username: 'test', password: '' } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).canViewSchueler, true);
  }
});

test('Ungueltige Konfiguration sperrt alle SVWS-Zugriffe und bleibt als Fehlermeldung abrufbar', async t => {
  const f = await fixture(t, () => '[svws]\nschema=gym');
  assert.equal((await (await fetch(`${f.base}/meta/config`)).json()).mode, 'invalid');
  assert.equal((await f.post('login', {})).status, 503);
  assert.equal((await f.post('schemata', { serverName: f.target })).status, 503);
  assert.equal((await fetch(`${f.base}/db/schueler/1/stammdaten`)).status, 503);
  assert.equal(f.requests.length, 0);
});


test('Mehrschulbetrieb erreicht unterschiedliche Server ausschliesslich anhand der Konfiguration', async t => {
  const second = await fixture(t, () => '[svws]\nserver=');
  const first = await fixture(t, target => multi(target).replace('server=' + target + '\nschema=real', 'server=' + second.target + '\nschema=real'));
  const a = await first.login('svws9');
  const b = await first.login('svws2');
  assert.ok(first.requests.some(r => r.url.startsWith('/db/gym/')));
  assert.ok(second.requests.some(r => r.url.startsWith('/db/real/')));
  assert.ok(!first.requests.some(r => r.url.startsWith('/db/real/')));
  await first.post('logout', {}, a);
  await first.post('logout', {}, b);
});
