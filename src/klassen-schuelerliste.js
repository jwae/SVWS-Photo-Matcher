import { computed, reactive, ref, watch, getCurrentScope, onScopeDispose } from 'vue';
import axios from 'axios';
import { guessImageMimeFromBase64 } from './gemeinsame-helfer.js';

export function useKlassenSchuelerliste({
  selectedKlasse,
  modus,
  schulSchueler,
  uploadStatus,
  selectedSchueler,
  zuordnungen,
  previewImage,
  showToast,
}) {
  const sortierFeld = ref('name');
  const sortierRichtung = ref('ascending');
  const vergleicher = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
  function sortierungWechseln(feld) {
    if (modus.value !== 'schule' || !['name', 'klasse'].includes(feld)) return;
    sortierRichtung.value = sortierFeld.value === feld && sortierRichtung.value === 'ascending'
      ? 'descending' : 'ascending';
    sortierFeld.value = feld;
  }
  const sortierteSchueler = computed(() => {
    const liste = modus.value === 'schule' ? schulSchueler.value : selectedKlasse.value?.schueler ?? [];
    if (modus.value !== 'schule') return [...liste].sort((a, b) => a.nachname.localeCompare(b.nachname));
    const richtung = sortierRichtung.value === 'ascending' ? 1 : -1;
    return [...liste].sort((a, b) => {
      const name = vergleicher.compare(a.nachname, b.nachname) || vergleicher.compare(a.vorname, b.vorname);
      if (sortierFeld.value === 'klasse') {
        // Schüler ohne Klasse stehen unabhängig von der Richtung am Ende.
        if (Boolean(a.klassenKuerzel) !== Boolean(b.klassenKuerzel)) return a.klassenKuerzel ? -1 : 1;
        return richtung * vergleicher.compare(a.klassenKuerzel ?? '', b.klassenKuerzel ?? '') || name;
      }
      return richtung * name;
    });
  });

  const fotoAnfragen = new WeakMap();
  const fotoZustaende = reactive(new WeakMap());
  const fotoAbrufAbgebrochen = ref(false);
  const fotoAbrufStatus = computed(() => {
    let ausstehend = 0;
    let fehler = 0;
    if (modus.value !== 'schule') return { laedt: false, fehler: 0 };
    for (const schueler of schulSchueler.value) {
      const zustand = fotoZustaende.get(schueler);
      if (zustand === 'laedt') ausstehend += 1;
      else if (schueler.fotoGeladen || schueler.dbFotoUrl) continue;
      else if (zustand === 'fehler' || fotoAbrufAbgebrochen.value) fehler += 1;
      else ausstehend += 1;
    }
    return { laedt: ausstehend > 0, fehler };
  });
  async function ladeDBFoto(schueler) {
    if (fotoAnfragen.has(schueler)) return fotoAnfragen.get(schueler);
    fotoZustaende.set(schueler, 'laedt');
    const request = (async () => {
      const vorher = [schueler.dbFotoUrl, schueler.hatFoto, schueler.fotoGeladen];
      const response = await axios.get(`/schueler/${schueler.id}/stammdaten`, { timeout: 30000 });
      // Ein zwischenzeitlicher Upload oder eine Löschung hat Vorrang vor diesem Abruf.
      if (vorher[0] !== schueler.dbFotoUrl || vorher[1] !== schueler.hatFoto || vorher[2] !== schueler.fotoGeladen) return;
      const fotoB64 = response?.data?.foto || '';
      schueler.hatFoto = fotoB64.length > 0;
      schueler.dbFotoUrl = schueler.hatFoto
        ? `data:${guessImageMimeFromBase64(fotoB64)};base64,${fotoB64}` : null;
      schueler.fotoGeladen = true;
    })();
    fotoAnfragen.set(schueler, request);
    try {
      await request;
      fotoZustaende.set(schueler, 'abgeschlossen');
    } catch (err) {
      fotoZustaende.set(schueler, 'fehler');
      throw err;
    } finally {
      fotoAnfragen.delete(schueler);
    }
  }

  let hintergrundAuftrag = null;
  let hintergrundLaeuft = false;
  async function ladeSchulfotosImHintergrund() {
    if (hintergrundLaeuft) return;
    hintergrundLaeuft = true;
    try {
      while (hintergrundAuftrag) {
        const auftrag = hintergrundAuftrag;
        const gruppe = auftrag.schueler.splice(0, 4);
        await Promise.all(gruppe.map(async schueler => {
          if (schueler.fotoGeladen || schueler.dbFotoUrl) return;
          try {
            await ladeDBFoto(schueler);
          } catch (err) {
            auftrag.fehler += 1;
            if (hintergrundAuftrag === auftrag && [401, 403].includes(err?.response?.status)) {
              fotoAbrufAbgebrochen.value = true;
              hintergrundAuftrag = null;
              showToast('Nachladen der SVWS-Fotos gestoppt: Zugriff verweigert.', 'warning');
            }
          }
        }));
        if (hintergrundAuftrag === auftrag && auftrag.schueler.length === 0) {
          hintergrundAuftrag = null;
          if (auftrag.fehler) showToast(`${auftrag.fehler} SVWS-Foto(s) konnten nicht geladen werden. Erneuter Versuch per Klick auf das Fotosymbol.`, 'warning');
        }
      }
    } finally {
      hintergrundLaeuft = false;
    }
  }

  const stopFotoWatch = watch([modus, schulSchueler, () => uploadStatus.active], () => {
    hintergrundAuftrag = modus.value === 'schule' && !uploadStatus.active
      ? { schueler: sortierteSchueler.value.filter(s => !s.fotoGeladen && !s.dbFotoUrl), fehler: 0 } : null;
    if (hintergrundAuftrag) {
      fotoAbrufAbgebrochen.value = false;
      for (const schueler of hintergrundAuftrag.schueler) {
        if (!fotoAnfragen.has(schueler)) fotoZustaende.delete(schueler);
      }
    }
    void ladeSchulfotosImHintergrund();
  }, { flush: 'sync', immediate: true });
  if (getCurrentScope()) onScopeDispose(() => {
    stopFotoWatch();
    hintergrundAuftrag = null;
  });

  async function handleModusWechsel(value) {
    if (uploadStatus.active || !['klasse', 'schule'].includes(value) || modus.value === value) return;
    resetMatches();
    previewImage.value = null;
    modus.value = value;
    if (value === 'klasse') await handleKlassenWechsel();
  }

  async function handleKlassenWechsel(klasse = selectedKlasse.value) {
    if (!klasse || modus.value === 'schule') return;

    selectedKlasse.value = klasse;
    selectedSchueler.value = null;

    await Promise.all(
      (klasse.schueler ?? []).map(async (schueler) => {
        try {
          await ladeDBFoto(schueler);
        } catch {
          schueler.hatFoto = false;
          schueler.dbFotoUrl = null;
          schueler.fotoGeladen = false;
        }
      }),
    );
  }

  function handleSchuelerKlick(schueler) {
    const index = zuordnungen.value.findIndex((zuordnung) => zuordnung.sId === schueler.id);
    if (index !== -1) {
      zuordnungen.value.splice(index, 1);
      return;
    }
    selectedSchueler.value = selectedSchueler.value?.id === schueler.id ? null : schueler;
  }

  function previewLocalImage(name, url) {
    previewImage.value = { name, url };
  }

  async function fetchAndShowDBFoto(schueler) {
    try {
      if (!schueler.fotoGeladen && !schueler.dbFotoUrl) await ladeDBFoto(schueler);
      if (!schueler.hatFoto) {
        showToast('Kein Foto vorhanden.', 'info');
        return;
      }
      previewImage.value = {
        url: schueler.dbFotoUrl,
        name: `${schueler.vorname} ${schueler.nachname}`,
      };
    } catch {
      showToast('Fehler beim Laden', 'danger');
    }
  }

  function resetMatches() {
    if (uploadStatus.active) return;
    zuordnungen.value = [];
    selectedSchueler.value = null;
  }

  const getMatchIndex = (id) => {
    const index = zuordnungen.value.findIndex((zuordnung) => zuordnung.sId === id);
    return index !== -1 ? index + 1 : null;
  };

  return {
    fotoAbrufStatus,
    sortierFeld,
    sortierRichtung,
    sortierungWechseln,
    sortierteSchueler,
    handleKlassenWechsel,
    handleModusWechsel,
    handleSchuelerKlick,
    previewLocalImage,
    fetchAndShowDBFoto,
    resetMatches,
    getMatchIndex,
  };
}
