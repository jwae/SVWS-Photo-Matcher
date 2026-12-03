# SVWS Foto-Matcher – Version 1.0.7
Erweiterte SVWS-Konfiguration und Mehrschulbetrieb

Die `config.ini` wurde um die Parameter `schema` und `name` erweitert. Dadurch werden vier Betriebsarten unterstützt:

- **Freier Betrieb:** Server und Datenbankschema können frei ausgewählt werden.
- **Servergebundener Betrieb:** Der SVWS-Server wird vorbelegt, das Datenbankschema kann ausgewählt werden.
- **Schulgebundener Betrieb:** Server und Datenbankschema sind fest vorgegeben. Der Schulname wird in der Anmeldemaske angezeigt.
- **Mehrschulbetrieb:** Mehrere Schulen mit unterschiedlichen Servern und Datenbankschemata können konfiguriert und über ein Dropdown in der Anmeldemaske ausgewählt werden.

Die Betriebsart wird automatisch anhand der `config.ini` erkannt. Im schulgebundenen Betrieb und Mehrschulbetrieb werden die Server- und Schemaauswahl ausgeblendet.

Die Erweiterung unterstützt sowohl die Windows- als auch die Docker-Version. Bestehende Konfigurationsdateien bleiben kompatibel.


# SVWS Foto-Matcher – Version 1.0.6
- Schulmodus / Klassenmodus ergänzt: alle aktiven Schüler, Klassenauswahl deaktiviert.
- Auto-Match per vollständiger Schüler-ID, inklusive Erkennung mehrdeutiger Zuordnungen.
- Fotos werden im Hintergrund nachgeladen, maximal vier gleichzeitig.
- Schüleranzahl und Klassenspalte ergänzt; im Schulmodus nach Name oder Klasse sortierbar.
- Moduswechsel löscht Zuordnungen, erhält aber geladene Bilder.
- Tabellenköpfe angeglichen, Hover-Texte ergänzt und Fokusrahmen farblich angepasst.
- Kurzanleitung angepasst


# SVWS Foto-Matcher – Version 1.0.5

- Serveradresse kann beim Start in config.ini vorbelegt werden
- config.ini wird in Docker und Windows mitgeliefert. Bei Portable hat eine externe config.ini neben der EXE Vorrang.
- Fortschrittsbalken mit Anzahl verarbeiteter Fotos beim Upload.
- Fehlerliste mit Schuelerzuordnung, Dateiname und Fehlergrund nach dem Sammel-Upload.
- Versionsbadge auf der Anmeldeseite.
- Windows-Setup und portable EXE werden nach dem Windows-Workflow automatisch als Downloads ergaenzt. config.ini wird ebenfalls separat bereitgestellt.

# SVWS Foto-Matcher – Version 1.0.3

- Web- und Electron-Version in einem gemeinsamen Projekt zusammengefuehrt.
- Gemeinsame Oberflaeche, Fachlogik und Express-Backend; separate Start- und Build-Befehle fuer Web und Desktop.
- Bestaetigtes Klassen-Dropdown mit maximal zehn sichtbaren Eintraegen und innenliegendem, gestaltetem Scrollbalken uebernommen.
- Kurzanleitung zeigt die gemeinsame App-Version dynamisch, klein und zentriert an.
- Kamera-Hinweis um ein am Computer als Kamera eingerichtetes Smartphone ergaenzt.
- Projekt- und Desktop-Anleitungen sowie AGENTS.md an die gemeinsame Architektur angepasst.

Die zuvor gefundenen Funktionsfehler sind nicht Bestandteil dieser Zusammenfuehrung.

---

# SVWS Foto-Matcher – Version 1.0.2

Zusammenfassung der aktuellen Änderungen gegenüber Version 1.0.1.

## Klassenliste

- Das Klassen-Dropdown zeigt maximal zehn Einträge gleichzeitig. Weitere Klassen sind vertikal scrollbar.

## Kurzanleitung

- Am Ende steht eine gemeinsame Zeile: **App-Version: 1.0.2 · © 2026 J. Waedt**.
