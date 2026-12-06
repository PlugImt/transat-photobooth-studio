import {readdir} from "node:fs/promises";
import path from "node:path";

// Example results of each preset of the studio: pictures dropped in public/studio-examples/<PRESET>/ (the preset is
// the booth's layout type, like GRID_2X2, or BLANK_LANDSCAPE / BLANK_PORTRAIT). A preset without pictures shows
// none.
const DIRS = [path.join(process.cwd(), "build/client/studio-examples"), path.join(process.cwd(), "public/studio-examples")];
const PRESET_RE = /^[A-Z0-9_]{1,40}$/;
const IMAGE_RE = /\.(jpe?g|png|webp)$/i;

export async function studioExamples(): Promise<Record<string, string[]>> {
    const out: Record<string, string[]> = {};
    // The built copy in production, public/ in development: a preset takes the first folder that has pictures.
    for (const dir of DIRS) {
        let presets: string[];
        try {
            presets = await readdir(dir);
        } catch {
            continue;
        }
        for (const preset of presets) {
            if (!PRESET_RE.test(preset) || out[preset]) continue;
            try {
                const files = (await readdir(path.join(dir, preset))).filter((f) => IMAGE_RE.test(f) && !f.startsWith(".")).sort();
                if (files.length > 0) out[preset] = files.map((f) => `/studio-examples/${preset}/${encodeURIComponent(f)}`);
            } catch {
                /* not a folder */
            }
        }
    }
    return out;
}
