import assert from 'node:assert/strict';
import test from 'node:test';
import { startBackend } from './server.js';

test('Desktop-Backend bindet lokal und schuetzt API und Oberflaeche', async () => {
  const server = await startBackend({ accessToken: 'test-token' });
  try {
    assert.equal(server.address().address, '127.0.0.1');
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(base)).status, 403);
    assert.equal((await fetch(`${base}/api/svws/meta/login`, { method: 'POST' })).status, 403);
    const response = await fetch(`${base}/api/svws/meta/login`, {
      method: 'POST',
      headers: { 'x-sfm-desktop-token': 'test-token', 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).title, 'Fehlende Login-Daten');
  } finally {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  }
});

test('Web-Backend bleibt ohne Desktop-Token nutzbar', async () => {
  const server = await startBackend();
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/svws/meta/login`, { method: 'POST' });
    assert.equal(response.status, 400);
  } finally {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  }
});

test('Web-Backend kann fuer Container auf allen IPv4-Adressen lauschen', async () => {
  const server = await startBackend({ host: '0.0.0.0' });
  try {
    assert.equal(server.address().address, '0.0.0.0');
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/svws/meta/login`, { method: 'POST' });
    assert.equal(response.status, 400);
  } finally {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  }
});

test('Desktop-Start ignoriert die HOST-Umgebungsvariable des Webstarts', async () => {
  const previousHost = process.env.HOST;
  process.env.HOST = '0.0.0.0';
  let server;
  try {
    server = await startBackend({ accessToken: 'test-token' });
    assert.equal(server.address().address, '127.0.0.1');
  } finally {
    if (previousHost === undefined) delete process.env.HOST;
    else process.env.HOST = previousHost;
    if (server) await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  }
});
