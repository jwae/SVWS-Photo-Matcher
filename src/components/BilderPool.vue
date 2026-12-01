<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  modus: { type: String, default: 'klasse' },
  fotoAbrufStatus: { type: Object, default: () => ({ laedt: false, fehler: 0 }) },
  displayServer: { type: String, required: true },
  dbName: { type: String, required: true },
  loggedInUser: { type: String, required: true },
  canEditSchueler: { default: null },
  zuordnungen: { type: Array, required: true },
  uploadStatus: { type: Object, required: true },
  gefundeneBilder: { type: Object, required: true },
  anzahlBilderImPool: { type: Number, required: true },
  getMatchIndexByBild: { type: Function, required: true },
  getMatchInfo: { type: Function, required: true },
  showHeader: { type: Boolean, default: true },
  showPool: { type: Boolean, default: true },
})

const emit = defineEmits([
  'handleFolderUpload',
  'uploadAllMatches',
  'logout',
  'openHelp',
  'downloadAllLiveImages',
  'zeigeLeerenModal',
  'handleBildKlick',
  'downloadSingleImage',
  'previewLocalImage',
  'entferneBildAusPool',
])

const fileInput = ref(null)
const fotoAbschlussAusgeblendet = ref(false)
// Uploads überdecken den Hinweis, starten aber keinen neuen Fotoabruf-Abschluss.
const fotoAbschlussErreicht = computed(() => props.showHeader && props.modus === 'schule'
  && !props.fotoAbrufStatus.laedt && props.fotoAbrufStatus.fehler === 0)

watch(fotoAbschlussErreicht, (abgeschlossen, vorher, onCleanup) => {
  fotoAbschlussAusgeblendet.value = false
  if (!abgeschlossen) return
  const timer = setTimeout(() => { fotoAbschlussAusgeblendet.value = true }, 8000)
  onCleanup(() => clearTimeout(timer))
}, { immediate: true })

const uploadProzent = computed(() => props.uploadStatus.total > 0
  ? Math.min(100, Math.floor(props.uploadStatus.current / props.uploadStatus.total * 100))
  : 0)

function openFolderPicker() {
  fileInput.value?.click()
}
</script>

<template>
  <section v-if="showHeader" class="app-summary-card">
    <div class="app-summary-main">
      <div class="app-summary-copy">
        <h1 class="app-summary-title">SVWS Foto-Matcher</h1>

        <div class="app-summary-meta">
          <span class="app-summary-item">
            <i class="bi bi-hdd-network"></i>
            <strong>{{ displayServer }}</strong>
          </span>
          <span class="app-summary-item">
            Schule:
            <strong>{{ dbName }}</strong>
          </span>
          <span class="app-summary-item">
            <i class="bi bi-person-circle"></i>
            <strong>{{ loggedInUser }}</strong>
          </span>
          <span
            v-if="canEditSchueler === true"
            class="app-summary-badge app-summary-badge-success"
            title="Der Benutzer darf Schülerdaten ändern"
          >
            <i class="bi bi-shield-check"></i>
            Darf Schülerdaten ändern
          </span>
          <span
            v-else-if="canEditSchueler === false"
            class="app-summary-badge app-summary-badge-danger"
            title="Dem Benutzer fehlt das Recht, Schülerdaten zu ändern. Bitte an den Admin wenden."
          >
            <i class="bi bi-shield-x"></i>
            Darf keine Schülerdaten ändern
          </span>
          <span
            v-else
            class="app-summary-badge app-summary-badge-muted"
            title="Rechte konnten nicht geprüft werden"
          >
            <i class="bi bi-shield"></i>
            ?
          </span>
        </div>
      </div>

      <div class="app-summary-actions">
        <button class="summary-button summary-button-secondary" @click="openFolderPicker">
          <i class="bi bi-folder-plus"></i>
          <span>Foto-Ordner laden</span>
        </button>
        <input
          ref="fileInput"
          type="file"
          webkitdirectory
          directory
          multiple
          hidden
          @change="emit('handleFolderUpload', $event)"
        >

        <button
          v-if="zuordnungen.length > 0"
          class="summary-button summary-button-success"
          :disabled="uploadStatus.active || canEditSchueler !== true"
          @click="emit('uploadAllMatches')"
        >
          <i class="bi bi-cloud-upload"></i>
          <span>{{ zuordnungen.length }} Zuordnungen hochladen</span>
        </button>

        <div class="d-flex align-items-center gap-2">
          <button class="summary-button summary-button-primary" @click="emit('logout')">Logout</button>
          <button
            type="button"
            class="app-summary-help"
            title="Kurzhilfe anzeigen"
            aria-label="Kurzhilfe anzeigen"
            @click="emit('openHelp')"
          >
            <i class="bi bi-question-circle-fill" aria-hidden="true"></i>
          </button>
        </div>
      </div>
    </div>

    <Transition name="foto-status" :css="fotoAbschlussAusgeblendet">
      <div v-if="uploadStatus.active || (modus === 'schule' && !fotoAbschlussAusgeblendet)" class="app-summary-status">
        <div v-if="uploadStatus.active" class="summary-upload-status" aria-label="Upload-Fortschritt">
          <div class="d-flex justify-content-between gap-2 mb-2" role="status">
            <span>Upload läuft: {{ uploadStatus.current }} von {{ uploadStatus.total }} Fotos verarbeitet</span>
            <strong>{{ uploadProzent }} %</strong>
          </div>
          <div
            class="progress"
            role="progressbar"
            aria-label="Verarbeitete Fotos"
            :aria-valuenow="uploadStatus.current"
            :aria-valuemax="uploadStatus.total"
            aria-valuemin="0"
            :aria-valuetext="`${uploadStatus.current} von ${uploadStatus.total} Fotos verarbeitet`"
          >
            <div class="progress-bar" :style="{ width: uploadProzent + '%' }"></div>
          </div>
        </div>

        <div v-else class="foto-abruf-status" role="status" aria-live="polite" aria-atomic="true">
          <template v-if="fotoAbrufStatus.laedt">
            <span class="foto-abruf-laderad" aria-hidden="true"></span>
            <span>Im SVWS hinterlegte Fotos werden im Hintergrund geladen</span>
          </template>
          <template v-else-if="fotoAbrufStatus.fehler > 0">
            <i class="bi bi-exclamation-triangle text-warning" aria-hidden="true"></i>
            <span>{{ fotoAbrufStatus.fehler }} {{ fotoAbrufStatus.fehler === 1 ? 'Foto konnte' : 'Fotos konnten' }} nicht abgerufen werden</span>
          </template>
          <template v-else>
            <i class="bi bi-check-circle-fill text-success" aria-hidden="true"></i>
            <span>Fotoabruf abgeschlossen</span>
          </template>
        </div>
      </div>
    </Transition>
  </section>

  <section
    v-if="showHeader && !uploadStatus.active && uploadStatus.errors?.length"
    class="alert alert-danger mt-3"
    aria-label="Fehlgeschlagene Uploads"
    aria-live="polite"
  >
    <h2 class="h5">Fehlgeschlagene Uploads ({{ uploadStatus.errors.length }})</h2>
    <p>Diese Zuordnungen bleiben für einen erneuten Upload erhalten.</p>
    <p v-if="uploadStatus.skipped">
      Wegen fehlender Berechtigung abgebrochen: {{ uploadStatus.skipped }} weitere Fotos wurden nicht versucht.
    </p>
    <div class="table-responsive">
      <table class="table table-sm mb-0">
        <thead>
          <tr><th scope="col">Schüler/in</th><th scope="col">Datei</th><th scope="col">Fehlergrund</th></tr>
        </thead>
        <tbody>
          <tr v-for="(fehler, index) in uploadStatus.errors" :key="index">
            <td>{{ fehler.schuelerName }} (ID: {{ fehler.sId }})</td>
            <td class="text-break">{{ fehler.bild }}</td>
            <td class="text-break">{{ fehler.message }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <div v-if="showPool" class="content-column col-md-6">
    <section class="panel-card panel-card-table">
      <header class="panel-card-header panel-card-header-success">
        <div class="panel-card-header-main">
          <h2 class="panel-card-title">
            Bilder-Pool
            <span v-if="anzahlBilderImPool > 0" class="panel-counter-badge">{{ anzahlBilderImPool }}</span>
          </h2>
        </div>

        <div class="panel-card-actions">
          <button
            class="panel-action-button panel-action-button-soft"
            :disabled="!Object.values(gefundeneBilder).some((bild) => bild.isLive)"
            title="Alle Live-Bilder speichern"
            @click="emit('downloadAllLiveImages')"
          >
            <i class="bi bi-cloud-download"></i>
            <span>Live-JPGs exportieren</span>
          </button>

          <button
            class="panel-action-button panel-action-button-soft"
            :disabled="Object.keys(gefundeneBilder).length === 0"
            title="Pool komplett leeren"
            @click="emit('zeigeLeerenModal')"
          >
            <i class="bi bi-trash3"></i>
            <span>Bilder-Pool leeren</span>
          </button>
        </div>
      </header>

      <div class="panel-table-wrap">
        <table class="panel-table panel-table-fixed">
          <tbody>
            <tr
              v-for="(data, name) in gefundeneBilder"
              :key="name"
              class="panel-table-row cursor-pointer"
              @click="emit('handleBildKlick', name)"
            >
              <td class="pool-thumb-cell">
                <div class="pool-thumb-wrap">
                  <img :src="data.url" class="pool-thumb" :alt="name">

                  <div
                    v-if="getMatchIndexByBild(name)"
                    class="match-circle pool-match-badge"
                  >
                    {{ getMatchIndexByBild(name) }}
                  </div>
                </div>
              </td>

              <td class="pool-name-cell">
                <div class="pool-file-name" :title="name">{{ name }}</div>
                <div v-if="getMatchInfo(name)" class="pool-match-meta">
                  <span class="pool-match-name">{{ getMatchInfo(name).schuelerName }}</span>
                  <span class="pool-match-reason">{{ getMatchInfo(name).reason }}</span>
                </div>
              </td>

              <td class="pool-actions-cell">
                <div class="pool-actions">
                  <button
                    class="panel-icon-button"
                    title="Dieses Bild speichern"
                    @click.stop="emit('downloadSingleImage', name)"
                  >
                    <i class="bi bi-download panel-icon-success"></i>
                  </button>

                  <button
                    class="panel-icon-button"
                    title="Vorschau"
                    @click.stop="emit('previewLocalImage', name, data.url)"
                  >
                    <i class="bi bi-search panel-icon-primary"></i>
                  </button>

                  <button
                    class="panel-icon-button panel-icon-button-danger"
                    title="Aus Bilder-Pool entfernen"
                    @click.stop="emit('entferneBildAusPool', name)"
                  >
                    <i class="bi bi-trash panel-icon-danger"></i>
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
