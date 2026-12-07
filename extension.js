import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

/**
 * Intentionally inert extension entry point.
 *
 * All configuration, optional image pre-scaling, and XML generation happen
 * exclusively inside prefs.js (a separate process that exits when closed).
 * GNOME Shell then runs the slideshow natively via GnomeBG.BGSlideShow with
 * zero JS timers, zero file monitors, and zero main-thread overhead.
 */
export default class WallpaperCyclerExtension extends Extension {
    enable() {
        // No runtime hooks in GNOME Shell.
    }

    disable() {
        // No cleanup needed; keeps screen lock/unlock completely free of reloads.
    }
}
