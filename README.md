# Filmsimulation Studio for Fujifilm cameras

Create your own film simulation recipes, keep them in a searchable archive and transfer them over USB-C to your camera's custom settings C1–C7.

- **Camera model:** pick it at the top right (X series and GFX, from the X-T1 to the X-T5, X100VI and GFX100 II). Recipes then use only the film simulations and settings that model has. When you connect a camera, the model is detected automatically. Recipes made for a different model are adapted when you edit or transfer them, and the app shows what changed.
- **Language:** switch between German (DE) and English (EN) at the top right.
- **Your own sample photos:** "Change photos" in the genre step (or "Own photo" / drag & drop in the look step) permanently replaces the default photos for that genre. ↺ or "Restore default" brings back the bundled photos. Your photos stay on your Mac.

## Installation (via Git)

Requirements: a Mac with macOS 11 or later, [Google Chrome](https://www.google.com/chrome/) and the Xcode command line tools (free, one-time install):

```bash
xcode-select --install
```

Then clone the project in Terminal and build the launcher:

```bash
git clone https://github.com/StephanHerbe/filmsimulation-studio.git "Filmsimulation Studio"
cd "Filmsimulation Studio"
./bridge/build-app.sh
```

The folder now contains the **Filmsimulation Studio** app with a camera icon. It is built on your own Mac, so it works on both Apple silicon and Intel Macs.
Important: use `git clone`, not "Download ZIP" in the browser. Otherwise macOS blocks the app on first launch (then right-click → *Open*).

To update: `git pull`, then run `./bridge/build-app.sh` again.

## Launching

Double-click **Filmsimulation Studio** (the app with the camera icon in this folder). It starts the small camera bridge (a local server) in the background and opens the app in its own Google Chrome window.
The app has to stay inside the project folder. Tip: drag the icon to the Dock to launch it with one click.

## Workflow

1. **Choose a genre:** Landscape, Portrait, Street, Architecture, Night & city, Nature & forest, Food or Travel & everyday.
2. **Shape the look:** you see three sample photos. Pick a starting point and use the sliders for colour, light and texture to change the look.
   The app continuously derives the matching Fuji recipe: film simulation, white balance shift, highlights/shadows, colour, grain, Color Chrome, sharpness and clarity.
   At the top you choose the view: **Recipe**, **Before | After** (drag the divider) or **Original**. Pressing and holding a photo also shows the original. **⤢** opens a full-resolution large view. Use "Own photo" or drag & drop to work with your own images.
3. **Review and save the recipe:** fine-tune every value and add a name, tags and notes. Then save it to the archive or write it straight to the camera.

## Archive

Search and filter by genre, film simulation, colour or black & white, colour mood (warm/cool), grain, tags, favourites and "on the camera". Sort by date or name.
Every recipe can be edited, duplicated, exported or deleted. The settings card shows all values for entering them manually on the camera.

The archive lives in Chrome's local storage and belongs to the address `localhost:8765`. Back it up regularly with **Export all** as a JSON file; **Import** brings it back.

## Transferring to the camera

Transfers run through a small native Mac bridge (`bridge/fujibridge`), which the app icon starts automatically. It talks to the camera via Apple's ImageCaptureCore, so no system service has to be stopped.

1. **Set the camera's USB mode (important):** *MENU → SET UP → CONNECTION SETTING → CONNECTION MODE* → **USB RAW CONV./BACKUP RESTORE**. In card reader / photo import mode the camera locks custom settings C1–C7. The app detects this and shows a hint.
2. Connect the camera with a USB-C **data cable** and switch it on.
3. Quit X Acquire and X RAW Studio.
4. In the **Camera** tab click "Connect camera". The app then reads C1–C7. Choose a recipe and a slot and click "Write to camera".

Before a slot is overwritten, the app backs up its previous contents; you can restore it under "Slot backups". After writing, the app reads every value back and verifies it.
You can also copy existing slots **to the archive**.

The bridge log is at `~/Library/Logs/FujiBridge.log`. After changing the Swift code, `bridge/build-app.sh` rebuilds the bridge and the launcher.

> **Important:** Fujifilm does not officially document this interface. The property codes come from the open-source project [FilmKit](https://github.com/eggricesoy/filmkit) (MIT licence). Use at your own risk.

**Models:** tested on the X-T5; X-Processor 5 models (X-H2/H2S, X-S20, X100VI, X-T50, X-M5, X-E5, GFX100 II …) use the same interface. For X-Trans IV and III models the app checks on connect whether C1–C7 are accessible. X-Trans II models cannot receive recipes over USB; for those the app shows the settings card for manual entry.

## About the preview

The preview only approximates the character of the film simulations; the camera's JPEGs look somewhat different. There is no preview for sharpness, clarity, noise reduction or dynamic range.
The sample photos come from Unsplash and need an internet connection. Without internet the app shows placeholder images.

## Files

| File | Contents |
|---|---|
| `js/recipe.js` | Recipe model, look → recipe derivation |
| `js/cameras.js` | Camera models, features, model detection, recipe adaptation |
| `js/photos.js` | Your own genre photos (IndexedDB) |
| `js/i18n.js`, `js/i18n-en.js` | Language switching and English texts |
| `js/render.js` | Preview engine |
| `js/genres.js` | Genres, sample photos, starting points |
| `js/archive.js` | Archive, filters, export/import, slot backups |
| `js/ptp.js` | PTP client (talks to the camera through the Mac bridge) |
| `js/camera.js` | Reading and writing custom slots C1–C7 |
| `js/app.js` | User interface |
| `bridge/FujiBridge.swift` | Native Mac bridge: serves the app and passes PTP commands to the camera |
| `bridge/launcher.applescript`, `bridge/build-app.sh` | Launcher app with icon |

## Privacy

Recipes, slot backups, settings and your own photos are stored only locally in Chrome on your Mac – not in the project folder and not in the Git repository.
