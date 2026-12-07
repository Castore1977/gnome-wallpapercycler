# Wallpaper Cycler (XML) for GNOME Shell

**Platform:** Linux — GNOME Shell 48 / 49 / 50 / 51 (Wayland & X11) | **UUID:** `wallpapercycler@enricob`

**Direct Download (Latest Release):**
- **[Download Extension Package (`.zip`)](https://github.com/Castore1977/gnome-wallpapercycler/releases/latest/download/wallpapercycler@enricob.shell-extension.zip)**
- **[All Release Assets](https://github.com/Castore1977/gnome-wallpapercycler/releases/latest)**

---

A **zero-overhead** wallpaper cycler for **GNOME Shell** that generates a native GNOME XML slideshow (`GnomeBG.BGSlideShow`) from any folder, with an optional **anti-lag image cache** to pre-scale high-resolution photos.

## How It Works

- **`extension.js` is intentionally inert:** It runs **no** JavaScript timers, **no** file monitors, and **no** main-thread hooks inside GNOME Shell. Screen lock/unlock stays completely free of reloads.
- **`prefs.js` does all the work:** When you click **"Genera XML e applica"** in the extension settings, it scans the chosen folder, optionally pre-scales large images into `~/.cache/wallpapercycler-enricob/`, writes a native GNOME slideshow XML to `~/.local/share/backgrounds/wallpapercycler-{a|b}.xml`, and applies it to `org.gnome.desktop.background` (`picture-uri` and `picture-uri-dark`).
- Once you close the settings window, the preferences process exits and **GNOME Shell handles the slideshow natively**.

## Key Features

- **Zero Runtime Overhead:** No background daemon, no Shell timers, no RAM/CPU footprint after configuration.
- **Anti-Lag Image Cache (Default: Enabled):** Automatically detects your largest monitor resolution (accounting for display scaling), center-crops (`zoom` / cover) and pre-scales high-resolution photos into `~/.cache/wallpapercycler-enricob/` (JPEG quality 92) while preserving EXIF orientation. Original files are never modified, small images and `.svg` files are used directly, and stale cache entries are pruned automatically.
- **Flexible Timing & Transitions:** Configure the change interval in **seconds**, **minutes**, or **hours** (`1–1440`, minimum 5 seconds), and optional crossfade duration (`0–10 s`; `0` gives instant switching with minimal VRAM usage).
- **Shuffle & Recursive Scan:** Optional random slide order and recursive subfolder scanning.
- **Wide Format Support:** `.jpg`, `.jpeg`, `.png`, `.webp`, `.jxl`, `.avif`, `.svg`.
- **Safe Backup & Restore:** Automatically backs up your previous light/dark wallpaper URIs and `picture-options` before applying a slideshow, with one-click restore and one-click cache cleanup in the settings window.
- **Native GTK4 / Libadwaita UI:** Clean preferences window integrated directly into GNOME Extensions.

---

## Installation

### Option 1 — Install the Ready-Made `.zip` (Recommended)
```bash
curl -LO https://github.com/Castore1977/gnome-wallpapercycler/releases/latest/download/wallpapercycler@enricob.shell-extension.zip
gnome-extensions install --force wallpapercycler@enricob.shell-extension.zip
```
Then **log out and back in** (required on Wayland) and enable the extension:
```bash
gnome-extensions enable wallpapercycler@enricob
```

### Option 2 — Build & Install from Source
```bash
git clone https://github.com/Castore1977/gnome-wallpapercycler.git
cd gnome-wallpapercycler
glib-compile-schemas schemas/
gnome-extensions pack --force \
  --extra-source=slideshowGenerator.js \
  --schema=schemas/org.gnome.shell.extensions.wallpapercycler.gschema.xml \
  .
gnome-extensions install --force wallpapercycler@enricob.shell-extension.zip
```
Then **log out and back in** and enable it:
```bash
gnome-extensions enable wallpapercycler@enricob
```

## Usage

1. Open **GNOME Extensions** (or run `gnome-extensions prefs wallpapercycler@enricob`).
2. Select your wallpaper folder and adjust interval, transition, shuffle, and cache options.
3. Click **"Genera XML e applica"**.
4. Whenever you add or remove wallpapers in your folder, reopen preferences and click **"Genera XML e applica"** again to refresh the XML slideshow and prune unused cached files.

## Uninstall
```bash
gnome-extensions uninstall wallpapercycler@enricob
```
Optionally remove generated files and cache:
```bash
rm -rf ~/.cache/wallpapercycler-enricob ~/.local/share/backgrounds/wallpapercycler-*.xml
```
