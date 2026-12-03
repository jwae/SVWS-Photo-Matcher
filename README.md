# SVWS Foto-Matcher

Eine App zum Zuordnen und Hochladen von Schülerfotos zum SVWS-Server.
Es gibt eine Docker-Version und eine Windows-Version mit Setup-Routine.


## Windows Version

Die Electron-Version des SVWS-Foto-Matchers läuft als eigenständige
Windows-App. Für den Start brauchst du weder Docker noch eine separate
Node.js-Installation.

1. Öffne die [GitHub-Releases](https://github.com/jwae/SVWS-Photo-Matcher/releases) und wähle die gewünschte Version.
2. Lade unter **Assets** die Setup-Datei (`.exe`) herunter. Führe sie aus und starte anschließend den SVWS-Foto-Matcher über das Windows-Startmenü.
3. Gib in der App die Adresse deines erreichbaren SVWS-Servers, das Schema und deine Zugangsdaten ein.

Falls unter **Assets** auch eine portable `.exe` angeboten wird, kannst du diese direkt ohne Installation starten.


## Docker-Version

Der Docker-Image des SVWS-Foto-Matcher läuft unter Docker Desktop auf Windows-x64-PCs im Linux-Container-Modus.

### 1. Docker Desktop installieren

Wenn Docker Desktop auf deinem PC bereits läuft, kannst du diesen Abschnitt überspringen und direkt zu Schritt 2 gehen.

1. Installiere [Docker Desktop für Windows](https://docs.docker.com/desktop/setup/install/windows-install/). Aktiviere bei der Installation `WSL 2`. Starte Docker Desktop.
2. Installation testen. Öffne PowerShell und führe `docker run --rm hello-world` aus.
   Wenn „Hello from Docker!“ erscheint, ist Docker einsatzbereit.

### 2. Foto-Matcher herunterladen und starten

1. Lade die [compose.yaml](compose.yaml) über die Download-Schaltfläche
   auf GitHub herunter und speichere sie zum Beispiel in
   `C:\SVWS-Foto-Matcher`.
2. Warte, bis Docker Desktop betriebsbereit ist. Öffne dann PowerShell
   und führe diese Befehle aus:

   ```powershell
   cd C:\SVWS-Foto-Matcher
   docker compose up -d
   ```

3. Öffne [http://localhost:3100](http://localhost:3100) auf demselben PC.
   Gib den SVWS-Server, das Schema und deine Zugangsdaten ein.

Beim ersten Start lädt Docker die in `compose.yaml` angegebene Version
automatisch herunter. Bei einem öffentlichen Image ist keine
GitHub-Anmeldung nötig. Docker Desktop muss während der Nutzung laufen.
Der Container muss den SVWS-Server erreichen können.

### Zugriff von anderen Schul-PCs

Standardmäßig ist der Foto-Matcher auf dem Docker-PC auch für andere PCs erreichbar.
Die Schul-IT kann einen HTTPS-Reverse-Proxy einrichten. Rufe den Foto-Matcher dort über die HTTPS-Adresse auf
und erlaube den Kamerazugriff im Browser.

### Tipp:
Wenn der SVWS-Server auf demselben Windows-PC läuft, ersetze ggf. in deiner funktionierenden SVWS-Adresse (i.d.R. https://localhost:8443) den Hostnamen wie folgt: https://host.docker.internal:8443


## SVWS-Konfiguration: vier Betriebsarten

Die `config.ini` wird beim Programm-/Backendstart ausschliesslich gelesen.
Ein Modusschalter ist nicht erforderlich. Nach Aenderungen die Windows-App bzw.
den Docker-Container neu starten.

| Konfiguration | Anmeldung |
| --- | --- |
| Kein Server (auch ohne Datei) | Freier Betrieb mit bisheriger Server- und Schemaauswahl |
| Nur Server | Server ist vorbelegt; Schemata mit „Mit Server verbinden“ abrufen |
| Server und Schema | Schulname anzeigen; nur Benutzername und Passwort eingeben |
| Nummerierte Schulabschnitte | Schule auswaehlen, dann Benutzername und Passwort eingeben |

Freier Betrieb (mitgelieferter Standard):

```ini
[svws]
server=
schema=
name=
```

Servergebundener Betrieb (bisherige Vorbelegung):

```ini
[svws]
server=https://svws-server:8443
```

Schulgebundener Betrieb:

```ini
[svws]
server=https://svws-server:8443
schema=gymnasium
name=Gymnasium Musterstadt
```

Mehrschulbetrieb, auch mit mehreren Schemata auf demselben Server:

```ini
[svws1]
server=https://svws-server:8443
schema=gymnasium
name=Gymnasium Musterstadt

[svws2]
server=https://svws-server:8443
schema=realschule
name=Realschule Musterstadt

[svws3]
server=https://svws-server2:8443
schema=gesamtschule
name=Gesamtschule Musterstadt
```

`schema` und `name` sind in `[svws]` optional. Ohne Schulnamen wird bei festem
Schema dessen Name angezeigt. In nummerierten Abschnitten sind alle drei Werte
Pflicht. Die Dateireihenfolge bestimmt die Dropdown-Reihenfolge, ohne feste
Hoechstzahl. Eine einzelne Schule wird automatisch ausgewaehlt, auch bei einem
nummerierten Abschnitt. `[svws]` darf nicht mit nummerierten Abschnitten gemischt
werden. Ein Schema ohne Server ist ungueltig. Fehler werden in der Anmeldemaske
angezeigt und sperren den Zugriff; es gibt keinen Rueckfall in den freien Betrieb.

Bei festem Schema werden keine weiteren Schemata abgefragt. Das Backend ermittelt
Server und Schema aus seiner eigenen Konfiguration und bindet sie mit den
Zugangsdaten an eine zufaellige Sitzung. Zielangaben aus dem Frontend koennen diese
Bindung nicht ueberschreiben. Die SVWS-Rechtepruefung bleibt bestehen. Parallele
Browser-Tabs/Benutzer haben getrennte Sitzungen. Sitzungen liegen nur im
Arbeitsspeicher und enden bei Abmeldung, Backend-Neustart oder nach 12 Stunden.

Ein Schulwechsel erfordert eine Abmeldung. Diese bricht laufende Anfragen ab,
widerruft die Sitzung und laedt die Oberflaeche neu. Schuelerdaten, Fotos,
Zuordnungen, Kamera und temporaere Verarbeitung werden dadurch verworfen; spaete
Antworten gelangen nicht in eine neue Sitzung. Zugangsdaten und Sitzungsschluessel
werden nicht im Browser-Speicher oder in der INI gespeichert.

- Windows-App: `config.ini` liegt neben der installierten Programm-EXE.
- Portable Windows-App: eine `config.ini` neben der portablen EXE hat Vorrang vor der mitgelieferten Datei.
- Docker: eigene Datei neben `compose.yaml` ablegen und die vorbereiteten `volumes`-Zeilen aktivieren (`./config.ini:/app/config.ini:ro`). Die Konfiguration wird im Backend durchgesetzt.
- Entwicklung und lokale Webversion: `config.ini` liegt im Projektordner.

## Voraussetzungen

- Node.js gemaess `engines` in `package.json`: ^20.19.0 oder >=22.12.0.
- Abhaengigkeiten installieren: `npm ci`.
- Fuer echte Schuelerdaten ist ein erreichbarer SVWS-Server erforderlich.


## Start und Build

| Zweck | Befehl |
| --- | --- |
| Webentwicklung mit Vite und Backend | `npm run dev` (alternativ `npm run serve`) |
| Gemeinsame Oberflaeche bauen | `npm run build` |
| Gebaute Webversion lokal starten | `npm start` (alternativ `npm run preview`) |
| Oberflaeche bauen und Electron starten | `npm run desktop` |
| Entpackte Windows-App erstellen | `npm run desktop:pack` |
| Windows-Installer und portable EXE erstellen | `npm run desktop:dist` |
| Automatische Tests | `npm test` |

Die lokale Webversion ist unter `http://127.0.0.1:3100` erreichbar. In der Entwicklung zeigt Vite seine eigene Adresse im Terminal an und leitet `/api` an das Backend auf Port 3100 weiter. `PORT` aendert den Backend-Port; der Vite-Proxy muss bei abweichendem Entwicklungsport passend konfiguriert werden. `HOST` aendert die Bind-Adresse beim Webstart (Standard: `127.0.0.1`, im Container: `0.0.0.0`). Das interne Electron-Backend bleibt unabhaengig von dieser Umgebungsvariable auf Loopback.

Electron startet das Backend automatisch auf einem freien lokalen Port und beendet es mit der App. Ein separat gestarteter Webserver ist dafuer nicht erforderlich. Auf Windows-Zielrechnern benoetigt die gebaute Desktop-App keine separate Node.js-Installation.


## Gemeinsame Architektur

- `src/`: gemeinsame Vue-Oberflaeche und fachliche Module fuer beide Varianten.
- `backend/`: Express-Backend fuer SVWS-Zugriffe und Berechtigungspruefung.
- `lib/`: gemeinsames Modul zum Laden und Normalisieren von Klassen und Schuelern.
- `desktop/src/main.js`: Electron-Fenster, App-Protokoll, Backend-Lebenszyklus und Desktop-Sicherheitsregeln.
- `dist/`: erzeugter Web-Build, der auch in die Desktop-App eingebunden wird.
- `release/`: erzeugte Windows-Anwendungen.

Das Frontend verwendet lokale `/api/svws/...`-Routen. Im Desktopbetrieb vermittelt `sfm://app` zum internen Backend. Node-Zugriff im Renderer ist deaktiviert; Sandbox und Context-Isolation sind aktiv. Eine Preload-Bridge ist aktuell nicht vorhanden.

## Version und Pflege

Die gemeinsame Versionsnummer steht in `package.json` und `package-lock.json`. Die Kurzanleitung liest sie aus `package.json`, das Electron-Fenster aus `app.getVersion()`. Versionswechsel deshalb zentral mit `npm version <Version> --no-git-tag-version` vornehmen und beide Varianten neu bauen.

Gemeinsame Aenderungen werden einmal in `src/`, `backend/` oder `lib/` gepflegt. Nur Desktop-spezifische Funktionen gehoeren nach `desktop/`. Web und Desktop werden ab Version 1.0.3 gemeinsam veroeffentlicht. Bereits veroeffentlichte Tags bleiben unveraendert.

Projektanleitungen werden mit Git versioniert. `node_modules/`, `dist/` und `release/` sind erzeugte Dateien und bleiben ausgeschlossen. Die bisherigen separaten Projektordner bleiben bis zur Abnahme erhalten.

## Pruefung vor einem Release

1. `npm test` und `npm run build` ausfuehren.
2. Webversion mit `npm start` und Desktopversion mit `npm run desktop` pruefen.
3. Klassen-Dropdown, Kurzanleitung, Login, Kamera und Fotoablauf in beiden Varianten kontrollieren; Schreibtests nur mit geeigneten Testdaten.
4. Bei Desktop-Releases die Windows-Pakete bauen und pruefen.

Details zum Desktopbetrieb und zum automatischen Starttest stehen in `desktop/README.txt`. Funktionsfehler aus der vorherigen Codepruefung sind separate Aufgaben und werden durch die Zusammenfuehrung nicht automatisch behoben.

## Verwendete SVWS-Endpunkte

Der Umschalter **Klassenmodus | Schulmodus** erweitert die linke Schülerliste auf
alle Schüler mit SVWS-Status **Aktiv (2)** im aktuellen Schuljahresabschnitt,
einschließlich Schülern ohne Klasse. Externe Schüler sind nicht eingeschlossen.
Die Klassenauswahl ist im Schulmodus deaktiviert. Beim Moduswechsel werden
Zuordnungen aufgehoben; geladene Bilder bleiben im Pool.

Im Schulmodus vergleicht Auto-Match den vollständigen Dateinamen ohne Erweiterung
mit der Schüler-ID (`4711.jpg` → `4711`). Unbekannte IDs und mehrere Bilder für
dieselbe ID bleiben unzugeordnet. Noch nicht geladene SVWS-Fotos werden dort im
Hintergrund mit maximal vier gleichzeitigen Abrufen geladen und zwischengespeichert.
Bereits geprüfte Einträge ohne Foto werden ebenfalls übersprungen. Während eines
Uploads pausiert das Nachladen; beim Verlassen des Schulmodus werden keine weiteren
Abrufe gestartet. Fehlgeschlagene Abrufe lassen sich per Klick erneut versuchen.
Im Klassenmodus bleibt das bisherige Matching erhalten.

Die schulweite Liste nutzt denselben Auswahllistenabruf wie der Klassenmodus.
Die Vollständigkeit der Daten und die Laufzeit bei großen Schulen sind vor dem
produktiven Einsatz am jeweiligen SVWS-Server zu prüfen.

- `GET /config/db/schemata`
- `GET /db/{schema}/benutzer/angemeldet/daten`
- `GET /db/{schema}/schule/stammdaten`
- `GET /db/{schema}/schueler/abschnitt/{idSchuljahresabschnitt}/auswahlliste`
- `GET /db/{schema}/schueler/{id}/stammdaten`
- `PATCH /db/{schema}/schueler/{id}/stammdaten`

## Screenshots
<img width="500" height="350" alt="fotomatcher01" src="https://github.com/user-attachments/assets/157f86c2-73c7-4635-b3e0-441c050b292e" />
<img width="700" height="487" alt="fotomatcher02" src="https://github.com/user-attachments/assets/7a3c23b4-7482-4478-83c6-b53f649c3717" />

