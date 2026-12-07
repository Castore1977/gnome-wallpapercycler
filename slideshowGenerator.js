import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const SUPPORTED_EXTENSIONS = new Set([
    '.jpg',
    '.jpeg',
    '.png',
    '.webp',
    '.jxl',
    '.avif',
    '.svg',
]);

const SKIP_SCALE_EXTENSIONS = new Set(['.svg']);
const BG_SCHEMA = 'org.gnome.desktop.background';
const CACHE_DIR_NAME = 'wallpapercycler-enricob';
const XML_PREFIX = 'wallpapercycler-';

export function getCacheDir() {
    return GLib.build_filenamev([GLib.get_user_cache_dir(), CACHE_DIR_NAME]);
}

export function getBackgroundsDir() {
    return GLib.build_filenamev([GLib.get_user_data_dir(), 'backgrounds']);
}

export function escapeXml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

export function computeIntervalSeconds(value, unit) {
    const safeVal = Math.max(1, Number(value) || 15);
    if (unit === 'seconds')
        return Math.max(5, safeVal);
    if (unit === 'hours')
        return safeVal * 3600;
    return safeVal * 60;
}

export function listImages(folderPath, recursive = false) {
    const results = [];
    if (!folderPath)
        return results;

    const scanDir = dirPath => {
        const dir = Gio.File.new_for_path(dirPath);
        let enumerator;
        try {
            enumerator = dir.enumerate_children(
                'standard::name,standard::type,standard::size,time::modified',
                Gio.FileQueryInfoFlags.NONE,
                null
            );
        } catch (_e) {
            return;
        }

        let info;
        while ((info = enumerator.next_file(null)) !== null) {
            const name = info.get_name();
            if (name.startsWith('.'))
                continue;

            const fileType = info.get_file_type();
            const fullPath = GLib.build_filenamev([dirPath, name]);

            if (fileType === Gio.FileType.DIRECTORY && recursive) {
                scanDir(fullPath);
                continue;
            }

            if (fileType !== Gio.FileType.REGULAR)
                continue;

            const dotIdx = name.lastIndexOf('.');
            if (dotIdx === -1)
                continue;

            const ext = name.slice(dotIdx).toLowerCase();
            if (!SUPPORTED_EXTENSIONS.has(ext))
                continue;

            results.push({
                path: fullPath,
                ext,
                size: info.get_size(),
                mtime: info.get_attribute_uint64('time::modified'),
            });
        }
        enumerator.close(null);
    };

    scanDir(folderPath);
    results.sort((a, b) => a.path.localeCompare(b.path));
    return results;
}

export function shuffleArray(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

export function optimizeImageToCache(imageEntry, targetW, targetH, cacheDir) {
    if (SKIP_SCALE_EXTENSIONS.has(imageEntry.ext))
        return {path: imageEntry.path, cached: false};

    GLib.mkdir_with_parents(cacheDir, 0o755);

    const keyInput = `${imageEntry.path}|${imageEntry.mtime}|${imageEntry.size}|${targetW}x${targetH}`;
    const hash = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, keyInput, -1);
    const cachePath = GLib.build_filenamev([cacheDir, `${hash}.jpg`]);

    if (GLib.file_test(cachePath, GLib.FileTest.EXISTS))
        return {path: cachePath, cached: true};

    try {
        const raw = GdkPixbuf.Pixbuf.new_from_file(imageEntry.path);
        const pixbuf = raw.apply_embedded_orientation() || raw;
        const srcW = pixbuf.get_width();
        const srcH = pixbuf.get_height();

        // Keep small/already-sized images as-is.
        if (srcW <= targetW && srcH <= targetH && imageEntry.size <= 2 * 1024 * 1024)
            return {path: imageEntry.path, cached: false};

        // Center-crop to target aspect ratio (exact 'zoom' / cover behavior), then scale.
        const targetRatio = targetW / targetH;
        const srcRatio = srcW / srcH;

        let cropW = srcW;
        let cropH = srcH;
        let cropX = 0;
        let cropY = 0;

        if (srcRatio > targetRatio) {
            cropW = Math.max(1, Math.min(srcW, Math.round(srcH * targetRatio)));
            cropX = Math.floor((srcW - cropW) / 2);
        } else {
            cropH = Math.max(1, Math.min(srcH, Math.round(srcW / targetRatio)));
            cropY = Math.floor((srcH - cropH) / 2);
        }

        const sub = pixbuf.new_subpixbuf(cropX, cropY, cropW, cropH);
        const outW = Math.min(targetW, cropW);
        const outH = Math.min(targetH, cropH);
        const scaled = (outW === cropW && outH === cropH)
            ? sub
            : sub.scale_simple(outW, outH, GdkPixbuf.InterpType.BILINEAR);

        scaled.savev(cachePath, 'jpeg', ['quality'], ['92']);
        return {path: cachePath, cached: true};
    } catch (_e) {
        // Fallback safely to original file if GdkPixbuf cannot decode this format.
        return {path: imageEntry.path, cached: false};
    }
}

export function pruneCache(cacheDir, keepPathsSet) {
    if (!GLib.file_test(cacheDir, GLib.FileTest.IS_DIR))
        return;

    const dir = Gio.File.new_for_path(cacheDir);
    let enumerator;
    try {
        enumerator = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    } catch (_e) {
        return;
    }

    let info;
    while ((info = enumerator.next_file(null)) !== null) {
        const fullPath = GLib.build_filenamev([cacheDir, info.get_name()]);
        if (!keepPathsSet.has(fullPath)) {
            try {
                Gio.File.new_for_path(fullPath).delete(null);
            } catch (_e) {
                // Ignore delete errors.
            }
        }
    }
    enumerator.close(null);
}

export function clearCache() {
    pruneCache(getCacheDir(), new Set());
}

export function buildSlideshowXml(imagePaths, intervalSeconds, transitionSeconds) {
    const now = GLib.DateTime.new_now_local();
    const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<background>',
        '  <starttime>',
        `    <year>${now.get_year()}</year>`,
        `    <month>${now.get_month()}</month>`,
        `    <day>${now.get_day_of_month()}</day>`,
        `    <hour>${now.get_hour()}</hour>`,
        `    <minute>${now.get_minute()}</minute>`,
        `    <second>${now.get_second()}</second>`,
        '  </starttime>',
    ];

    const safeDuration = Math.max(5, Number(intervalSeconds) || 900);
    const safeTransition = Math.max(0, Number(transitionSeconds) || 0);

    for (let i = 0; i < imagePaths.length; i++) {
        const current = escapeXml(imagePaths[i]);
        const next = escapeXml(imagePaths[(i + 1) % imagePaths.length]);

        lines.push('  <static>');
        lines.push(`    <duration>${safeDuration.toFixed(1)}</duration>`);
        lines.push(`    <file>${current}</file>`);
        lines.push('  </static>');

        if (safeTransition > 0) {
            lines.push('  <transition type="overlay">');
            lines.push(`    <duration>${safeTransition.toFixed(1)}</duration>`);
            lines.push(`    <from>${current}</from>`);
            lines.push(`    <to>${next}</to>`);
            lines.push('  </transition>');
        }
    }

    lines.push('</background>');
    return `${lines.join('\n')}\n`;
}

export function isManagedUri(uri) {
    return typeof uri === 'string' && uri.includes(`/${XML_PREFIX}`) && uri.endsWith('.xml');
}

export function backupCurrentWallpaper(extSettings) {
    const bgSettings = new Gio.Settings({schema_id: BG_SCHEMA});
    const currentLight = bgSettings.get_string('picture-uri');
    const currentDark = bgSettings.get_string('picture-uri-dark');

    if (isManagedUri(currentLight) || isManagedUri(currentDark))
        return;

    extSettings.set_string('backup-picture-uri', currentLight);
    extSettings.set_string('backup-picture-uri-dark', currentDark);
    extSettings.set_string('backup-picture-options', bgSettings.get_string('picture-options'));
}

export function applySlideshowXml(extSettings, imagePaths, intervalSeconds, transitionSeconds) {
    backupCurrentWallpaper(extSettings);

    const bgSettings = new Gio.Settings({schema_id: BG_SCHEMA});
    bgSettings.set_string('picture-options', 'zoom');

    // GNOME BGSlideShow requires at least 2 slides; set single image directly if only 1 exists.
    if (imagePaths.length === 1) {
        const uri = Gio.File.new_for_path(imagePaths[0]).get_uri();
        bgSettings.set_string('picture-uri', uri);
        bgSettings.set_string('picture-uri-dark', uri);
        return {uri, xmlPath: null};
    }

    const bgDir = getBackgroundsDir();
    GLib.mkdir_with_parents(bgDir, 0o755);

    const prevSlot = extSettings.get_string('active-xml-slot') === 'a' ? 'a' : 'b';
    const nextSlot = prevSlot === 'a' ? 'b' : 'a';
    const xmlPath = GLib.build_filenamev([bgDir, `${XML_PREFIX}${nextSlot}.xml`]);
    const oldXmlPath = GLib.build_filenamev([bgDir, `${XML_PREFIX}${prevSlot}.xml`]);

    const xmlContent = buildSlideshowXml(imagePaths, intervalSeconds, transitionSeconds);
    GLib.file_set_contents(xmlPath, xmlContent);

    const uri = Gio.File.new_for_path(xmlPath).get_uri();
    bgSettings.set_string('picture-uri', uri);
    bgSettings.set_string('picture-uri-dark', uri);
    extSettings.set_string('active-xml-slot', nextSlot);

    if (GLib.file_test(oldXmlPath, GLib.FileTest.EXISTS)) {
        try {
            Gio.File.new_for_path(oldXmlPath).delete(null);
        } catch (_e) {
            // Ignore cleanup errors.
        }
    }

    return {uri, xmlPath};
}

export function restorePreviousWallpaper(extSettings) {
    const backupLight = extSettings.get_string('backup-picture-uri');
    const backupDark = extSettings.get_string('backup-picture-uri-dark');
    const backupOptions = extSettings.get_string('backup-picture-options');

    if (!backupLight && !backupDark)
        return false;

    const bgSettings = new Gio.Settings({schema_id: BG_SCHEMA});
    if (backupLight)
        bgSettings.set_string('picture-uri', backupLight);
    if (backupDark)
        bgSettings.set_string('picture-uri-dark', backupDark);
    if (backupOptions)
        bgSettings.set_string('picture-options', backupOptions);

    return true;
}
