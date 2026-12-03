import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from './config.js';
import { startBackend } from './server.js';

function configFile(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sfm-config-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, 'config.ini');
}

test('INI liest nur den Server aus svws, inklusive BOM und Windows-Zeilenenden', t => {
  const file = configFile(t);
  fs.writeFileSync(file, '\uFEFF; Kommentar\r\n[andere]\r\nserver=falsch\r\n[svws]\r\n server = https://schule.example:8443/\r\npassword=geheim\r\n');
  assert.deepEqual(loadConfig(file), { mode: 'server', serverName: 'https://schule.example:8443', schools: [] });
});

test('Fehlende und leere INI erlauben manuellen Start; ungueltige Werte liefern Warnung', t => {
  const file = configFile(t);
  assert.deepEqual(loadConfig(file), { mode: 'free', serverName: '', schools: [] });
  fs.writeFileSync(file, '[svws]\nserver=');
  assert.deepEqual(loadConfig(file), { mode: 'free', serverName: '', schools: [] });
  for (const value of ['https://user:secret@schule.example', 'keine adresse', 'https://schule.example/pfad']) {
    fs.writeFileSync(file, `[svws]\nserver=${value}`);
    assert.equal(loadConfig(file).serverName, '');
    assert.ok(loadConfig(file).warning);
    assert.ok(!loadConfig(file).warning.includes(value));
  }
  fs.writeFileSync(file, '[svws]\nserver=schule.example:8443');
  assert.equal(loadConfig(file).serverName, 'https://schule.example:8443');
});

test('Konfiguration wird beim Start geladen und Desktop-Zugriff bleibt geschuetzt', async t => {
  const configPath = configFile(t);
  fs.writeFileSync(configPath, '[svws]\nserver=https://schule.example\npassword=geheim');
  const server = await startBackend({ configPath, accessToken: 'test-token' });
  try {
    fs.writeFileSync(configPath, '[svws]\nserver=https://anderer.example');
    const url = `http://127.0.0.1:${server.address().port}/api/svws/meta/config`;
    assert.equal((await fetch(url)).status, 403);
    const response = await fetch(url, { headers: { 'x-sfm-desktop-token': 'test-token' } });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { mode: 'server', serverName: 'https://schule.example', schools: [] });
  } finally {
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  }
});


test('Schulkonfiguration: optionaler Name, einzelne nummerierte Schule und Dateireihenfolge', t => {
  const file = configFile(t);
  fs.writeFileSync(file, '[svws]\nserver=schule.example\nschema=gymnasium');
  assert.equal(loadConfig(file).mode, 'school');
  assert.equal(loadConfig(file).schools[0].name, 'gymnasium');
  fs.writeFileSync(file, '[svws9]\nserver=schule.example\nschema=gymnasium\nname=Gymnasium');
  assert.equal(loadConfig(file).mode, 'school');
  fs.appendFileSync(file, '\n[svws2]\nserver=andere.example\nschema=real\nname=Realschule');
  assert.equal(loadConfig(file).mode, 'multi');
  assert.deepEqual(loadConfig(file).schools.map(s => s.id), ['svws9', 'svws2']);
});

test('Fehlerhafte Schulen bleiben gesperrt, auch bei Syntaxfehlern und Mischkonfiguration', t => {
  const file = configFile(t);
  for (const text of [
    '[svws]\nschema=test', '[svws1]\nserver=schule.example\nschema=test',
    '[svws]\nserver=\n[svws1]\nserver=schule.example\nschema=test\nname=Test',
    '[svws1]\nserver=schule.example\nschema=../test\nname=Test',
    '[svws]\nserver=schule.example\nschema=test\n[svws]',
    '[svws1', '[svws0]\nserver=schule.example', '[svws]\nschema test',
  ]) {
    fs.writeFileSync(file, text);
    assert.equal(loadConfig(file).mode, 'invalid', text);
    assert.ok(loadConfig(file).warning);
  }
});
