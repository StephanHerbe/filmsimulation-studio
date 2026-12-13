# Filmsimulation Studio für Fujifilm-Kameras

Mit diesem Programm erstellst du eigene Filmsimulations-Rezepte, verwaltest sie in einem Archiv und überträgst sie per USB-C auf die Custom-Settings C1–C7 deiner Kamera.

- **Kameramodell** oben rechts wählen (X-Serie und GFX, von X-T1 bis X-T5/X100VI/GFX100 II). Rezepte nutzen dann nur die Filmsimulationen und Einstellungen, die das Modell hat. Beim Verbinden wird das Modell automatisch erkannt. Rezepte für ein anderes Modell werden beim Bearbeiten oder Übertragen angepasst, und die App zeigt, was sich geändert hat.
- **Sprache** oben rechts zwischen Deutsch (DE) und Englisch (EN) umschalten.
- **Eigene Beispielfotos:** Im Genre-Schritt „Fotos ändern“ (oder im Look-Schritt „Eigenes Foto“ / Drag & Drop) ersetzt die Standardfotos dauerhaft für dieses Genre. ↺ bzw. „Standard wiederherstellen“ holt die mitgelieferten Fotos zurück. Die Fotos bleiben nur auf diesem Mac.

## Installation (über Git)

Voraussetzungen: ein Mac mit macOS 11 oder neuer, [Google Chrome](https://www.google.com/chrome/) und die Xcode-Befehlszeilenwerkzeuge (einmalig, kostenlos):

```bash
xcode-select --install
```

Dann im Terminal das Projekt laden und das Start-Programm bauen:

```bash
git clone https://github.com/StephanHerbe/filmsimulation-studio.git "Filmsimulation Studio"
cd "Filmsimulation Studio"
./bridge/build-app.sh
```

Danach liegt im Ordner das Programm **Filmsimulation Studio** mit Kamera-Icon. Es wird auf deinem Mac gebaut und passt deshalb zu Apple-Chip- und Intel-Macs.
Wichtig: Mit `git clone` laden, nicht über „Download ZIP“ im Browser – sonst blockiert macOS das Programm beim ersten Start (dann Rechtsklick → *Öffnen*).

Aktualisieren: `git pull` und danach erneut `./bridge/build-app.sh`.

## Starten

Doppelklick auf **Filmsimulation Studio** (das Programm mit dem Kamera-Icon in diesem Ordner). Es startet im Hintergrund die kleine Kamera-Brücke (lokaler Server) und öffnet die App als eigenes Fenster in Google Chrome.
Das Programm muss im Projektordner bleiben. Tipp: Zieh das Icon ins Dock, dann startest du es mit einem Klick.

## Ablauf

1. **Genre wählen:** Landschaft, Portrait, Street, Architektur, Nacht, Natur, Food oder Reise.
2. **Look gestalten:** Du siehst drei Beispielfotos. Mit einem Startpunkt und den Reglern für Farbe, Licht und Textur veränderst du den Look.
   Die App leitet daraus laufend das passende Fuji-Rezept ab: Filmsimulation, Weißabgleich-Shift, Lichter/Schatten, Farbe, Korn, Color Chrome, Schärfe und Klarheit.
   Oben wählst du die Ansicht: **Rezept**, **Vorher | Nachher** (Teiler ziehen) oder **Original**. Wenn du ein Foto gedrückt hältst, siehst du ebenfalls das Original. **⤢** öffnet eine Großansicht in voller Auflösung. Über „Eigenes Foto“ oder per Drag & Drop kannst du eigene Bilder verwenden.
3. **Rezept prüfen und speichern:** Hier kannst du jeden Wert noch fein einstellen und Name, Tags und Notizen vergeben. Danach speicherst du ins Archiv oder direkt auf die Kamera.

## Archiv

Im Archiv kannst du suchen und filtern nach Genre, Filmsimulation, Farbe oder Schwarzweiß, Farbstimmung (warm/kühl), Korn, Tags, Favoriten und „liegt auf der Kamera“. Sortieren geht nach Datum oder Name.
Jedes Rezept lässt sich bearbeiten, duplizieren, exportieren oder löschen. Die Einstellkarte zeigt alle Werte für die manuelle Eingabe an der Kamera.

Das Archiv liegt im lokalen Speicher von Chrome und gehört zur Adresse `localhost:8765`. Sichere es deshalb regelmäßig mit **Alle exportieren** als JSON-Datei. Mit **Importieren** holst du es wieder zurück.

## Übertragung auf die Kamera

Die Übertragung läuft über eine kleine native Mac-Brücke (`bridge/fujibridge`). Das Icon startet sie automatisch. Sie spricht über Apples ImageCaptureCore mit der Kamera, deshalb muss kein Systemdienst beendet werden.

1. **USB-Modus der Kamera umstellen (wichtig):** *MENU → Einrichtung → Verbindungs-Einstellung → Verbindungsmodus* auf **USB RAW-KONV./BACKUP-WIEDERH.** stellen. Im Kartenleser- bzw. Foto-Import-Modus sperrt die Kamera die Custom-Settings C1–C7. Die App erkennt das und zeigt einen Hinweis.
2. Kamera mit einem USB-C-**Datenkabel** anschließen und einschalten.
3. X Acquire und X RAW Studio schließen.
4. Im Tab **Kamera** auf „Kamera verbinden“ klicken. Die App liest danach C1–C7 aus. Wähle Rezept und Slot und klicke auf „Auf Kamera schreiben“.

Bevor ein Slot überschrieben wird, sichert die App seinen bisherigen Inhalt. Du kannst ihn unter „Slot-Sicherungen“ wiederherstellen. Nach dem Schreiben liest die App jeden Wert zurück und prüft ihn.
Vorhandene Slots kannst du auch **ins Archiv übernehmen**.

Das Protokoll der Brücke steht in `~/Library/Logs/FujiBridge.log`. Nach Änderungen am Swift-Code baut `bridge/build-app.sh` Brücke und Start-Programm neu.

> **Wichtig:** Fujifilm dokumentiert diese Schnittstelle nicht offiziell. Die Eigenschafts-Codes stammen aus dem Open-Source-Projekt [FilmKit](https://github.com/eggricesoy/filmkit) (MIT-Lizenz). Das Projekt wurde auf der X100VI getestet, für die X-T5 gilt es als „wahrscheinlich kompatibel“. Die Nutzung erfolgt auf eigenes Risiko.

**Modelle:** Auf der X-T5 getestet, auf X-Processor-5-Modellen (X-H2/H2S, X-S20, X100VI, X-T50, X-M5, X-E5, GFX100 II …) dieselbe Schnittstelle. Bei X-Trans IV und III prüft die App beim Verbinden, ob C1–C7 zugänglich sind. X-Trans-II-Modelle können keine Rezepte per USB empfangen – dort zeigt die App die Einstellkarte zum Eintippen.

## Hinweise zur Vorschau

Die Vorschau bildet die Charakteristik der Filmsimulationen nur annähernd nach. Die Kamera-JPEGs sehen etwas anders aus. Für die Wirkung von Schärfe, Klarheit, Rauschunterdrückung und Dynamikbereich gibt es keine Vorschau.
Die Beispielfotos stammen von Unsplash und brauchen eine Internetverbindung. Ohne Internet zeigt die App Ersatzbilder.

## Dateien

| Datei | Inhalt |
|---|---|
| `js/recipe.js` | Rezept-Modell, Ableitung Look → Rezept |
| `js/cameras.js` | Kameramodelle, Ausstattung, Modellerkennung, Anpassung von Rezepten |
| `js/photos.js` | Eigene Genre-Fotos (IndexedDB) |
| `js/i18n.js`, `js/i18n-en.js` | Sprachumschaltung und englische Texte |
| `js/render.js` | Vorschau-Engine |
| `js/genres.js` | Genres, Beispielfotos, Startpunkte |
| `js/archive.js` | Archiv, Filter, Export/Import, Slot-Sicherungen |
| `js/ptp.js` | PTP-Client (spricht über die Mac-Brücke mit der Kamera) |
| `js/camera.js` | Lesen und Schreiben der Custom-Slots C1–C7 |
| `js/app.js` | Oberfläche |
| `bridge/FujiBridge.swift` | Native Mac-Brücke: liefert die App aus und reicht PTP-Befehle an die Kamera durch |
| `bridge/launcher.applescript`, `bridge/build-app.sh` | Start-Programm mit Icon |

## Datenschutz

Rezepte, Slot-Sicherungen, Einstellungen und eigene Fotos werden nur lokal in Chrome auf deinem Mac gespeichert – nicht im Projektordner und nicht im Git-Repository.
