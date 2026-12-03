import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { applyAxiosSvwsConfig, abortSvwsRequests, clearAxiosSvwsConfig } from './gemeinsame-helfer.js';

test('Abmeldung verwirft auch spaete Antworten; neue Sitzung erhaelt einen eigenen Abbruchkontext', async () => {
  const client = axios.create();
  applyAxiosSvwsConfig(client, { serverBase: 'https://school.example', dbName: 'gym', sessionToken: 'first-test-session' });
  let finish;
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const oldRequest = client.get('/schueler/1/stammdaten', {
    adapter: config => new Promise(resolve => {
      finish = () => resolve({ data: { foto: 'old-test-data' }, status: 200, headers: {}, config });
      started();
    }),
  });
  await ready;
  const cancelled = assert.rejects(oldRequest, error => axios.isCancel(error));
  const oldSignal = client.defaults.signal;
  abortSvwsRequests(client);
  clearAxiosSvwsConfig(client);
  assert.equal(oldSignal.aborted, true);
  assert.equal(client.defaults.headers.common['x-svws-session'], undefined);
  assert.equal(client.defaults.auth, undefined);
  applyAxiosSvwsConfig(client, { serverBase: 'https://other.example', dbName: 'real', sessionToken: 'second-test-session' });
  finish();
  await cancelled;
  assert.equal(client.defaults.signal.aborted, false);
  const response = await client.get('/schueler/1/stammdaten', {
    adapter: async config => {
      assert.equal(config.headers['x-svws-session'], 'second-test-session');
      assert.equal(config.headers['x-svws-db-name'], 'real');
      assert.equal(config.auth, undefined);
      return { data: 'new-test-data', status: 200, headers: {}, config };
    },
  });
  assert.equal(response.data, 'new-test-data');
  clearAxiosSvwsConfig(client);
});

test('Abbruch einer Frontend-Sitzung beeinflusst keinen anderen Client', () => {
  const a = axios.create();
  const b = axios.create();
  for (const client of [a, b]) applyAxiosSvwsConfig(client, { serverBase: 'https://school.example', dbName: 'gym', sessionToken: 'test-session' });
  abortSvwsRequests(a);
  assert.equal(a.defaults.signal.aborted, true);
  assert.equal(b.defaults.signal.aborted, false);
  clearAxiosSvwsConfig(a);
  clearAxiosSvwsConfig(b);
});
