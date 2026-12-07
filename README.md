# Wallpaper Cycler (XML)

Estensione GNOME Shell (48–51) ultra-leggera a **zero overhead runtime**.

## Come funziona
- `extension.js` non esegue timer, monitoraggi o scansioni in GNOME Shell.
- `prefs.js` (finestra Impostazioni) genera uno slideshow XML nativo (`~/.local/share/backgrounds/wallpapercycler-{a|b}.xml`) gestito direttamente da `GnomeBG.BGSlideShow`.
- L'opzione **Ottimizza immagini in cache** (attiva di default) pre-scala e ritaglia dal centro (`zoom`) le foto ad alta risoluzione in `~/.cache/wallpapercycler-enricob/` alla risoluzione del monitor, eliminando i rallentamenti di Mutter senza toccare gli originali.

## Installazione locale
```bash
glib-compile-schemas schemas/
gnome-extensions pack --force --extra-source=slideshowGenerator.js
gnome-extensions install --force wallpapercycler@enricob.shell-extension.zip
```
