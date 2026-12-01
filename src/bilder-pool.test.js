import { test } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { reactive, ref } from 'vue';
import { useBilderPool } from './bilder-pool.js';

function setup(t, statuses, schulmodus = false) {
  t.mock.method(console, 'error', () => {});
  const originalImage = globalThis.Image;
  const originalDocument = globalThis.document;
  globalThis.Image = class {
    width = 119;
    height = 160;
    set src(value) { queueMicrotask(() => this.onload()); }
  };
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ fillRect() {}, drawImage() {} }),
      toDataURL: () => 'data:image/jpeg;base64,dGVzdA==',
    }),
  };
  t.after(() => {
    if (originalImage === undefined) delete globalThis.Image;
    else globalThis.Image = originalImage;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });
  const patch = t.mock.method(axios, 'patch', async () => {
    const status = statuses.shift();
    if (status !== 200) throw { response: { status }, message: 'Testfehler' };
  });
  const zuordnungen = ref([1, 2, 3].map(sId => ({ sId, bild: `${sId}.jpg` })));
  const uploadStatus = reactive({ active: false, errors: [], skipped: 0 });
  const schueler = [1, 2, 3].map(id => ({ id, vorname: 'Test', nachname: `Name${id}` }));
  const sortierteSchueler = ref(schueler);
  const pool = useBilderPool({
    zuordnungen, uploadStatus,
    gefundeneBilder: ref(Object.fromEntries([1, 2, 3].map(id => [`${id}.jpg`, { url: 'test' }]))),
    selectedKlasse: ref(schulmodus ? null : { schueler }),
    sortierteSchueler,
    showToast() {},
  });
  return { pool, zuordnungen, uploadStatus, patch, sortierteSchueler };
}

test('Schulupload benötigt keine Klasse und aktualisiert die Schülerfotos', async t => {
  const { pool, patch, sortierteSchueler } = setup(t, [200, 200, 200], true);
  await pool.uploadAllMatches();
  assert.deepEqual(patch.mock.calls.map(call => call.arguments[0]),
    ['/schueler/1/stammdaten', '/schueler/2/stammdaten', '/schueler/3/stammdaten']);
  assert.ok(sortierteSchueler.value.every(s => s.hatFoto && s.fotoGeladen && s.dbFotoUrl));
});

test('Sammel-Upload zeigt einzelne Fehler und erlaubt erneuten Upload', async t => {
  const statuses = [200, 404, 200];
  const { pool, zuordnungen, uploadStatus, patch } = setup(t, statuses);
  await pool.uploadAllMatches();
  assert.equal(patch.mock.callCount(), 3);
  assert.equal(uploadStatus.current, 3);
  assert.equal(uploadStatus.active, false);
  assert.deepEqual(uploadStatus.errors, [{ sId: 2, schuelerName: 'Name2, Test', bild: '2.jpg', message: 'Schüler mit ID 2 wurde nicht gefunden.' }]);
  assert.deepEqual(zuordnungen.value.map(item => item.sId), [2]);
  statuses.push(200);
  await pool.uploadAllMatches();
  assert.deepEqual(uploadStatus.errors, []);
  assert.equal(zuordnungen.value.length, 0);
});

test('403 erscheint in der Liste und stoppt weitere Uploads', async t => {
  const { pool, zuordnungen, uploadStatus, patch } = setup(t, [403, 200, 200]);
  await pool.uploadAllMatches();
  assert.equal(patch.mock.callCount(), 1);
  assert.equal(uploadStatus.errors[0].sId, 1);
  assert.match(uploadStatus.errors[0].message, /403/);
  assert.equal(uploadStatus.skipped, 2);
  assert.equal(uploadStatus.current, 1);
  assert.equal(zuordnungen.value.length, 3);
  assert.equal(uploadStatus.active, false);
  pool.clearImagePool();
  assert.deepEqual(uploadStatus.errors, []);
  assert.equal(uploadStatus.skipped, 0);
});

test('Fortschritt wartet auf die Serverantwort des jeweiligen Fotos', async t => {
  const { pool, uploadStatus, patch } = setup(t, []);
  const antworten = [];
  patch.mock.mockImplementation(() => new Promise(resolve => antworten.push(resolve)));
  const upload = pool.uploadAllMatches();
  for (let i = 0; i < 3; i += 1) {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(uploadStatus.active, true);
    assert.equal(uploadStatus.total, 3);
    assert.equal(uploadStatus.current, i);
    assert.equal(antworten.length, i + 1);
    antworten[i]();
  }
  await upload;
  assert.equal(uploadStatus.current, 3);
  assert.equal(uploadStatus.active, false);
});
