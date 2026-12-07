import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    applySlideshowXml,
    clearCache,
    computeIntervalSeconds,
    getCacheDir,
    listImages,
    optimizeImageToCache,
    pruneCache,
    restorePreviousWallpaper,
    shuffleArray,
} from './slideshowGenerator.js';

const UNIT_IDS = ['seconds', 'minutes', 'hours'];
const UNIT_LABELS = ['Secondi', 'Minuti', 'Ore'];

function detectTargetResolution() {
    let maxW = 1920;
    let maxH = 1080;

    try {
        const display = Gdk.Display.get_default();
        const monitors = display?.get_monitors();
        if (monitors && monitors.get_n_items() > 0) {
            maxW = 0;
            maxH = 0;
            for (let i = 0; i < monitors.get_n_items(); i++) {
                const mon = monitors.get_item(i);
                const geom = mon.get_geometry();
                const scale = mon.get_scale_factor() || 1;
                const w = geom.width * scale;
                const h = geom.height * scale;
                if (w * h > maxW * maxH) {
                    maxW = w;
                    maxH = h;
                }
            }
        }
    } catch (_e) {
        // Fallback to 1920x1080.
    }

    return {
        width: maxW > 0 ? maxW : 1920,
        height: maxH > 0 ? maxH : 1080,
    };
}

export default class WallpaperCyclerPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;
        let idleSourceId = 0;

        window.connect('close-request', () => {
            if (idleSourceId) {
                GLib.source_remove(idleSourceId);
                idleSourceId = 0;
            }
            return false;
        });

        const page = new Adw.PreferencesPage({
            title: 'Sfondi XML',
            icon_name: 'preferences-desktop-wallpaper-symbolic',
        });

        // --- Source Folder Group ---
        const sourceGroup = new Adw.PreferencesGroup({
            title: 'Cartella sfondi',
            description: 'Genera uno slideshow XML nativo di GNOME. Nessun processo resta attivo in background.',
        });

        const folderRow = new Adw.ActionRow({
            title: 'Cartella selezionata',
            subtitle: settings.get_string('folder-path') || 'Nessuna cartella selezionata',
        });

        const chooseBtn = new Gtk.Button({
            label: 'Scegli…',
            valign: Gtk.Align.CENTER,
        });
        chooseBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({
                title: 'Seleziona la cartella degli sfondi',
            });
            const currentPath = settings.get_string('folder-path');
            if (currentPath && GLib.file_test(currentPath, GLib.FileTest.IS_DIR))
                dialog.set_initial_folder(Gio.File.new_for_path(currentPath));

            dialog.select_folder(window, null, (dlg, res) => {
                try {
                    const folder = dlg.select_folder_finish(res);
                    if (folder) {
                        const path = folder.get_path();
                        settings.set_string('folder-path', path);
                        folderRow.set_subtitle(path);
                    }
                } catch (_e) {
                    // User cancelled dialog.
                }
            });
        });
        folderRow.add_suffix(chooseBtn);
        folderRow.set_activatable_widget(chooseBtn);
        sourceGroup.add(folderRow);

        const recursiveRow = new Adw.SwitchRow({
            title: 'Includi sottocartelle',
            subtitle: 'Cerca immagini anche nelle sottocartelle interne.',
        });
        settings.bind('recursive', recursiveRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        sourceGroup.add(recursiveRow);
        page.add(sourceGroup);

        // --- Timing & Behavior Group ---
        const timingGroup = new Adw.PreferencesGroup({
            title: 'Ciclo e prestazioni',
            description: 'Adattamento fisso su zoom centrato (riempie lo schermo senza distorsioni).',
        });

        const intervalRow = new Adw.SpinRow({
            title: 'Intervallo di cambio',
            subtitle: 'Tempo di permanenza di ogni sfondo.',
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 1440,
                step_increment: 1,
                page_increment: 5,
            }),
        });
        settings.bind('interval-value', intervalRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        timingGroup.add(intervalRow);

        const unitRow = new Adw.ComboRow({
            title: 'Unità di tempo',
            model: Gtk.StringList.new(UNIT_LABELS),
        });
        const currentUnitIdx = Math.max(0, UNIT_IDS.indexOf(settings.get_string('interval-unit')));
        unitRow.set_selected(currentUnitIdx);
        unitRow.connect('notify::selected', () => {
            const idx = unitRow.get_selected();
            if (idx >= 0 && idx < UNIT_IDS.length)
                settings.set_string('interval-unit', UNIT_IDS[idx]);
        });
        timingGroup.add(unitRow);

        const transitionRow = new Adw.SpinRow({
            title: 'Dissolvenza (secondi)',
            subtitle: '0 = cambio immediato (minore uso di VRAM).',
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 10,
                step_increment: 1,
                page_increment: 2,
            }),
        });
        settings.bind('transition-seconds', transitionRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        timingGroup.add(transitionRow);

        const shuffleRow = new Adw.SwitchRow({
            title: 'Ordine casuale',
            subtitle: 'Mescola la sequenza degli sfondi quando rigeneri il file XML.',
        });
        settings.bind('shuffle', shuffleRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        timingGroup.add(shuffleRow);

        const targetRes = detectTargetResolution();
        const optimizeRow = new Adw.SwitchRow({
            title: 'Ottimizza immagini in cache (anti-lag)',
            subtitle: `Pre-scala le foto grandi a ${targetRes.width}×${targetRes.height} in ~/.cache senza toccare gli originali.`,
        });
        settings.bind('optimize-cache', optimizeRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        timingGroup.add(optimizeRow);

        page.add(timingGroup);

        // --- Actions Group ---
        const actionsGroup = new Adw.PreferencesGroup({
            title: 'Generazione XML',
        });

        const statusRow = new Adw.ActionRow({
            title: 'Stato',
            subtitle: settings.get_string('last-status') || 'Pronto. Premi "Genera XML e applica".',
        });

        const applyBtn = new Gtk.Button({
            label: 'Genera XML e applica',
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });

        const restoreBtn = new Gtk.Button({
            label: 'Ripristina precedente',
            valign: Gtk.Align.CENTER,
        });

        const clearCacheBtn = new Gtk.Button({
            label: 'Svuota cache',
            valign: Gtk.Align.CENTER,
        });

        const setBusy = busy => {
            applyBtn.set_sensitive(!busy);
            chooseBtn.set_sensitive(!busy);
            restoreBtn.set_sensitive(!busy);
            clearCacheBtn.set_sensitive(!busy);
        };

        applyBtn.connect('clicked', () => {
            const folderPath = settings.get_string('folder-path');
            if (!folderPath || !GLib.file_test(folderPath, GLib.FileTest.IS_DIR)) {
                statusRow.set_subtitle('Seleziona prima una cartella valida.');
                return;
            }

            const recursive = settings.get_boolean('recursive');
            let images = listImages(folderPath, recursive);
            if (images.length === 0) {
                statusRow.set_subtitle('Nessuna immagine compatibile trovata nella cartella.');
                return;
            }

            if (settings.get_boolean('shuffle'))
                images = shuffleArray(images);

            const optimize = settings.get_boolean('optimize-cache');
            const intervalSec = computeIntervalSeconds(
                settings.get_int('interval-value'),
                settings.get_string('interval-unit')
            );
            const transitionSec = settings.get_int('transition-seconds');
            const cacheDir = getCacheDir();

            setBusy(true);
            statusRow.set_subtitle(optimize
                ? `Ottimizzazione 0/${images.length}…`
                : 'Generazione XML…');

            const finalPaths = [];
            const keepCacheSet = new Set();
            let idx = 0;

            idleSourceId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                if (idx < images.length) {
                    const entry = images[idx];
                    if (optimize) {
                        const res = optimizeImageToCache(entry, targetRes.width, targetRes.height, cacheDir);
                        finalPaths.push(res.path);
                        if (res.cached)
                            keepCacheSet.add(res.path);
                        statusRow.set_subtitle(`Ottimizzazione ${idx + 1}/${images.length}…`);
                    } else {
                        finalPaths.push(entry.path);
                    }
                    idx++;
                    return GLib.SOURCE_CONTINUE;
                }

                idleSourceId = 0;
                try {
                    if (optimize)
                        pruneCache(cacheDir, keepCacheSet);

                    applySlideshowXml(settings, finalPaths, intervalSec, transitionSec);

                    const unitIdx = Math.max(0, UNIT_IDS.indexOf(settings.get_string('interval-unit')));
                    const unitLabel = UNIT_LABELS[unitIdx].toLowerCase();
                    const optLabel = optimize ? `cache ${targetRes.width}×${targetRes.height}` : 'originali';
                    const msg = `Attivo: ${finalPaths.length} sfondi (${optLabel}), cambio ogni ${settings.get_int('interval-value')} ${unitLabel}.`;
                    settings.set_string('last-status', msg);
                    statusRow.set_subtitle(msg);
                } catch (err) {
                    statusRow.set_subtitle(`Errore: ${err.message}`);
                } finally {
                    setBusy(false);
                }
                return GLib.SOURCE_REMOVE;
            });
        });

        restoreBtn.connect('clicked', () => {
            const ok = restorePreviousWallpaper(settings);
            const msg = ok
                ? 'Sfondo precedente ripristinato.'
                : 'Nessuno sfondo precedente salvato.';
            settings.set_string('last-status', msg);
            statusRow.set_subtitle(msg);
        });

        clearCacheBtn.connect('clicked', () => {
            clearCache();
            statusRow.set_subtitle('Cache svuotata. Premi "Genera XML e applica" se usi la cache.');
        });

        statusRow.add_suffix(applyBtn);
        actionsGroup.add(statusRow);

        const maintenanceRow = new Adw.ActionRow({
            title: 'Manutenzione',
            subtitle: 'Ripristina lo sfondo originale o elimina le copie ottimizzate in ~/.cache.',
        });
        maintenanceRow.add_suffix(clearCacheBtn);
        maintenanceRow.add_suffix(restoreBtn);
        actionsGroup.add(maintenanceRow);

        page.add(actionsGroup);
        window.add(page);
    }
}
