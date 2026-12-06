// Copies the booth's layouts into the studio, so its starting points are exactly the tablet's.
//
//   cd ../../Photobooth   # the booth app
//   LAYOUT_TEMPLATES_OUT=/tmp/layouts.tsv ./gradlew :app:testDebugUnitTest --tests '*LayoutTemplateExport'
//   node scripts/sync-booth-presets.mjs /tmp/layouts.tsv
//
// Input: one line per layout, tab separated: ratio, type, title, width, height, title zone, photo zones "x,y,w,h,shot;…".
import {readFileSync, writeFileSync} from "node:fs";

const RATIOS = {"4:3": "RATIO_4_3", "3:2": "RATIO_3_2", "16:9": "RATIO_16_9"};
const source = process.argv[2];
if (!source) throw new Error("usage: node scripts/sync-booth-presets.mjs <layouts.tsv>");

const aspects = {};
for (const line of readFileSync(source, "utf8").split("\n").filter(Boolean)) {
    const [ratio, type, title, width, height, , zones] = line.split("\t");
    const aspect = RATIOS[ratio];
    if (!aspect) throw new Error(`unknown ratio ${ratio}`);
    const photos = zones.split(";").map((z) => {
        const [x, y, w, h, shot] = z.split(",").map(Number);
        return {x, y, w, h, shot};
    });
    (aspects[aspect] ??= []).push({type, title, width: Number(width), height: Number(height), photos});
}
writeFileSync(new URL("../app/lib/booth-presets.json", import.meta.url), JSON.stringify({aspects}, null, 1) + "\n");
console.log(Object.entries(aspects).map(([a, l]) => `${a}: ${l.length}`).join(", "));
