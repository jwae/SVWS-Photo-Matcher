import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ref, reactive, effectScope } from 'vue';
import axios from 'axios';
import { useKlassenSchuelerliste } from './klassen-schuelerliste.js';
import { useBilderPool } from './bilder-pool.js';

const drain = () => new Promise(resolve => setImmediate(resolve));

test('Zuordnungen löschen und Auto-Match sind während Uploads in beiden Modi gesperrt', t => {
  const state = setup(t);
  state.uploadStatus.active = true;
  for (const modus of ['klasse', 'schule']) {
    state.modus.value = modus;
    state.liste.resetMatches();
    state.pool.autoMatch();
    assert.deepEqual(state.zuordnungen.value, [{ sId: 47, bild: '47.jpg' }]);
    assert.equal(state.selectedSchueler.value.id, 47);
  }
  state.uploadStatus.active = false;
  state.liste.resetMatches();
  assert.deepEqual(state.zuordnungen.value, []);
  state.pool.autoMatch();
  assert.deepEqual(state.zuordnungen.value, [{ sId: 4711, bild: '4711.jpg', reason: 'Auto' }]);
});

function setup(t) {
  const schueler = [47, 4711, 88, 99].map(id => ({ id, nachname: `Name${id}`, vorname: 'Test', hatFoto: false, fotoGeladen: true }));
  const state = {
    modus: ref('klasse'), schulSchueler: ref(schueler),
    selectedKlasse: ref({ schueler: [schueler[0]] }),
    selectedSchueler: ref(schueler[0]), zuordnungen: ref([{ sId: 47, bild: '47.jpg' }]),
    gefundeneBilder: ref({ '4711.jpg': { url: 'blob:test' } }),
    previewImage: ref(null), uploadStatus: reactive({ active: false }),
    showToast() {},
  };
  const scope = effectScope();
  t.after(() => scope.stop());
  const liste = scope.run(() => useKlassenSchuelerliste(state));
  const pool = useBilderPool({ ...state, sortierteSchueler: liste.sortierteSchueler });
  return { ...state, liste, pool };
}

test('Schulsortierung nach Namen und Klassen ist umkehrbar und verändert keine Daten', async t => {
  const state = setup(t);
  state.schulSchueler.value = [
    { id: 1, nachname: 'Zander', vorname: 'Anna', klassenKuerzel: '2a' },
    { id: 2, nachname: 'Adam', vorname: 'Ben', klassenKuerzel: '10a' },
    { id: 3, nachname: 'Adam', vorname: 'Anna', klassenKuerzel: '2a' },
    { id: 4, nachname: 'Bauer', vorname: 'Tom', klassenKuerzel: '' },
  ].map(s => ({ ...s, fotoGeladen: true }));
  await state.liste.handleModusWechsel('schule');
  const ids = () => state.liste.sortierteSchueler.value.map(s => s.id);
  assert.deepEqual(ids(), [3, 2, 4, 1]);
  state.zuordnungen.value = [{ sId: 1, bild: '1.jpg' }];
  state.liste.sortierungWechseln('name');
  assert.deepEqual(ids(), [1, 4, 2, 3]);
  state.liste.sortierungWechseln('klasse');
  assert.deepEqual(ids(), [3, 1, 2, 4]);
  state.liste.sortierungWechseln('klasse');
  assert.deepEqual(ids(), [2, 3, 1, 4]);
  assert.deepEqual(state.schulSchueler.value.map(s => s.id), [1, 2, 3, 4]);
  assert.deepEqual(state.zuordnungen.value, [{ sId: 1, bild: '1.jpg' }]);
  state.modus.value = 'klasse';
  state.liste.sortierungWechseln('name');
  assert.deepEqual(ids(), [47]);
});

test('Moduswechsel erhält Pool und Klasse, löscht Zuordnungen und überspringt gecachte Schulfotos', async t => {
  const get = t.mock.method(axios, 'get', async () => ({ data: { foto: '' } }));
  const state = setup(t);
  const bilder = state.gefundeneBilder.value;
  const klasse = state.selectedKlasse.value;
  await state.liste.handleModusWechsel('schule');
  assert.equal(state.liste.sortierteSchueler.value.length, 4);
  assert.equal(get.mock.callCount(), 0);
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 0 });
  assert.equal(state.gefundeneBilder.value, bilder);
  assert.equal(state.selectedKlasse.value, klasse);
  assert.equal(state.selectedSchueler.value, null);
  assert.deepEqual(state.zuordnungen.value, []);
  state.uploadStatus.active = true;
  await state.liste.handleModusWechsel('klasse');
  assert.equal(state.modus.value, 'schule');
  state.uploadStatus.active = false;
  await state.liste.handleModusWechsel('klasse');
  assert.equal(state.liste.sortierteSchueler.value.length, 1);
  assert.equal(get.mock.callCount(), 1);
});

test('Schulmatching vergleicht vollständige IDs und lässt Konflikte und unbekannte IDs frei', async t => {
  const state = setup(t);
  await state.liste.handleModusWechsel('schule');
  Object.assign(state.gefundeneBilder.value, {
    '88.jpg': {}, '88.png': {}, '12345.jpg': {}, 'Name47_Test.jpg': {},
    '99.jpg': { mehrfachVorhanden: true },
  });
  state.pool.autoMatch();
  state.pool.autoMatch();
  assert.deepEqual(state.zuordnungen.value, [{ sId: 4711, bild: '4711.jpg', reason: 'Auto' }]);
  assert.equal(state.pool.getMatchInfo('4711.jpg').schuelerName, 'Name4711');
});

test('Schulfotos werden auf Klick geladen und gecacht; Fehler bleiben wiederholbar', async t => {
  const get = t.mock.method(axios, 'get', async () => ({ data: { foto: 'dGVzdA==' } }));
  const state = setup(t);
  await state.liste.handleModusWechsel('schule');
  const schueler = state.schulSchueler.value[1];
  schueler.fotoGeladen = false;
  await state.liste.fetchAndShowDBFoto(schueler);
  await state.liste.fetchAndShowDBFoto(schueler);
  assert.equal(get.mock.callCount(), 1);
  assert.equal(schueler.hatFoto, true);
  assert.equal(state.previewImage.value.url, schueler.dbFotoUrl);
  const anderer = state.schulSchueler.value[2];
  anderer.fotoGeladen = false;
  get.mock.mockImplementation(async () => { throw new Error('offline'); });
  await state.liste.fetchAndShowDBFoto(anderer);
  assert.notEqual(anderer.fotoGeladen, true);
  get.mock.mockImplementation(async () => ({ data: { foto: '' } }));
  await state.liste.fetchAndShowDBFoto(anderer);
  assert.equal(anderer.fotoGeladen, true);
  assert.equal(anderer.hatFoto, false);
});

test('Hintergrund lädt höchstens vier Fotos parallel und überspringt vorhandene Ergebnisse', async t => {
  const antworten = [];
  let aktiv = 0;
  let maximum = 0;
  const get = t.mock.method(axios, 'get', () => {
    aktiv += 1;
    maximum = Math.max(maximum, aktiv);
    return new Promise(resolve => antworten.push(() => {
      aktiv -= 1;
      resolve({ data: { foto: 'dGVzdA==' } });
    }));
  });
  const state = setup(t);
  state.schulSchueler.value = Array.from({ length: 10 }, (_, id) => ({ id, nachname: `Name${id}`, vorname: '' }));
  state.schulSchueler.value[0].fotoGeladen = true; // Bestätigt kein Foto.
  state.schulSchueler.value[1].dbFotoUrl = 'data:image/jpeg;base64,bmV1';
  await state.liste.handleModusWechsel('schule');
  assert.equal(get.mock.callCount(), 4);
  assert.equal(state.liste.fotoAbrufStatus.value.laedt, true);
  for (const resolve of antworten.splice(0)) resolve();
  await drain();
  assert.equal(get.mock.callCount(), 8);
  assert.equal(state.liste.fotoAbrufStatus.value.laedt, true);
  for (const resolve of antworten.splice(0)) resolve();
  await drain();
  assert.equal(maximum, 4);
  assert.equal(get.mock.callCount(), 8);
  assert.ok(state.schulSchueler.value.slice(2).every(s => s.fotoGeladen && s.dbFotoUrl));
  assert.equal(state.previewImage.value, null);
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 0 });
});

test('Schneller Moduswechsel startet keine zweite Hintergrundgruppe; Logout stoppt die Warteschlange', async t => {
  const antworten = [];
  const get = t.mock.method(axios, 'get', () => new Promise(resolve => antworten.push(resolve)));
  const state = setup(t);
  state.schulSchueler.value = Array.from({ length: 12 }, (_, id) => ({ id, nachname: `Name${id}`, vorname: '' }));
  await state.liste.handleModusWechsel('schule');
  state.modus.value = 'klasse';
  state.modus.value = 'schule';
  assert.equal(get.mock.callCount(), 4);
  state.schulSchueler.value = [];
  state.modus.value = 'klasse';
  for (const resolve of antworten) resolve({ data: { foto: '' } });
  await drain();
  assert.equal(get.mock.callCount(), 4);
});

test('Upload pausiert das Nachladen und eine späte Antwort überschreibt kein neues Foto', async t => {
  const antworten = [];
  const get = t.mock.method(axios, 'get', () => new Promise(resolve => antworten.push(resolve)));
  const state = setup(t);
  state.schulSchueler.value = Array.from({ length: 6 }, (_, id) => ({ id, nachname: `Name${id}`, vorname: '' }));
  await state.liste.handleModusWechsel('schule');
  state.uploadStatus.active = true;
  const schueler = state.schulSchueler.value[0];
  schueler.dbFotoUrl = 'data:image/jpeg;base64,bmV1';
  schueler.hatFoto = true;
  schueler.fotoGeladen = true;
  for (const resolve of antworten.splice(0)) resolve({ data: { foto: '' } });
  await drain();
  assert.equal(get.mock.callCount(), 4);
  assert.equal(state.liste.fotoAbrufStatus.value.laedt, true);
  assert.equal(schueler.dbFotoUrl, 'data:image/jpeg;base64,bmV1');
  assert.equal(schueler.hatFoto, true);
  state.uploadStatus.active = false;
  await drain();
  assert.equal(get.mock.callCount(), 6);
  for (const resolve of antworten.splice(0)) resolve({ data: { foto: '' } });
  await drain();
});

test('Fehler im Hintergrund bleiben wiederholbar; 403 stoppt weitere Gruppen', async t => {
  const get = t.mock.method(axios, 'get', async () => { throw { response: { status: 403 } }; });
  const state = setup(t);
  state.schulSchueler.value = Array.from({ length: 8 }, (_, id) => ({ id, nachname: `Name${id}`, vorname: '' }));
  await state.liste.handleModusWechsel('schule');
  await drain();
  assert.equal(get.mock.callCount(), 4);
  assert.ok(state.schulSchueler.value.every(s => !s.fotoGeladen));
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 8 });
  get.mock.mockImplementation(async () => ({ data: { foto: 'dGVzdA==' } }));
  await state.liste.fetchAndShowDBFoto(state.schulSchueler.value[0]);
  assert.equal(get.mock.callCount(), 5);
  assert.equal(state.schulSchueler.value[0].hatFoto, true);
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 7 });
});

test('Status wartet auf letzte Antwort, zählt leere Fotos als Erfolg und korrigiert Fehler nach erneutem Abruf', async t => {
  const antworten = [];
  const get = t.mock.method(axios, 'get', () => new Promise((resolve, reject) => antworten.push({ resolve, reject })));
  const state = setup(t);
  state.schulSchueler.value = Array.from({ length: 4 }, (_, id) => ({ id, nachname: `Name${id}`, vorname: '' }));
  await state.liste.handleModusWechsel('schule');
  antworten[0].resolve({ data: { foto: '' } });
  antworten[1].reject(new Error('offline'));
  antworten[2].reject(new Error('timeout'));
  await drain();
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: true, fehler: 2 });
  state.liste.handleSchuelerKlick(state.schulSchueler.value[3]);
  state.pool.handleBildKlick('4711.jpg');
  assert.equal(state.zuordnungen.value[0].sId, 3);
  antworten[3].resolve({ data: { foto: '' } });
  await drain();
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 2 });
  assert.equal(state.schulSchueler.value[0].hatFoto, false);
  const wiederholung = state.liste.fetchAndShowDBFoto(state.schulSchueler.value[1]);
  assert.equal(state.liste.fotoAbrufStatus.value.laedt, true);
  antworten[4].resolve({ data: { foto: '' } });
  await wiederholung;
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 1 });
  get.mock.mockImplementation(async () => ({ data: { foto: '' } }));
  await state.liste.fetchAndShowDBFoto(state.schulSchueler.value[2]);
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 0 });
});

test('Späte Fehler einer alten Schulliste ändern den Status der neuen Liste nicht', async t => {
  const antworten = [];
  t.mock.method(axios, 'get', () => new Promise((resolve, reject) => antworten.push({ resolve, reject })));
  const state = setup(t);
  state.schulSchueler.value = [{ id: 1, nachname: 'Alt', vorname: '' }];
  await state.liste.handleModusWechsel('schule');
  state.schulSchueler.value = [{ id: 2, nachname: 'Neu', vorname: '' }];
  antworten[0].reject({ response: { status: 403 } });
  await drain();
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: true, fehler: 0 });
  antworten[1].resolve({ data: { foto: '' } });
  await drain();
  assert.deepEqual(state.liste.fotoAbrufStatus.value, { laedt: false, fehler: 0 });
});
