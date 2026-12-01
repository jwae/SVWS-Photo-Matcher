import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadKlassenUndSchueler } from './loadKlassenUndSchueler.js';

test('Schulliste enthält aktive Schüler des aktuellen Abschnitts auch ohne Klasse', async () => {
  const calls = [];
  const student = (id, status, idKlasse = 10, idSchuljahresabschnitt = 7) =>
    ({ id, status, idKlasse, idSchuljahresabschnitt, nachname: `Name${id}`, vorname: 'Test' });
  const client = { get: async path => {
    calls.push(path);
    return { data: path === '/schule/stammdaten' ? { idSchuljahresabschnitt: 7 } : {
      klassen: [{ id: 10, kuerzel: '5a', idSchuljahresabschnitt: 7 }],
      schueler: [student(1, 2), student(2, 2, null), student(3, 8), student(4, 2, 10, 6),
        student(5, undefined), student('1', '2')],
    } };
  } };
  const result = await loadKlassenUndSchueler(client, { mitSchulliste: true });
  assert.deepEqual(calls, ['/schule/stammdaten', '/schueler/abschnitt/7/auswahlliste']);
  assert.deepEqual(result.schulSchueler.map(s => s.id), [1, 2]);
  assert.equal(result.schulSchueler[0].klassenKuerzel, '5a');
  assert.equal(result.schulSchueler[1].klassenKuerzel, '');
  assert.ok(result.klassenListe[0].schueler.some(s => s.id === 3));
  assert.deepEqual(await loadKlassenUndSchueler(client), result.klassenListe);
});
