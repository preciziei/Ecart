// Renders public/icon.svg into the PNG sizes the web manifest and iOS need.
//   node scripts/make-icons.mjs
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const svg = await readFile(new URL("../public/icon.svg", import.meta.url));
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname;

await sharp(svg).resize(192, 192).png().toFile(out("icon-192.png"));
await sharp(svg).resize(512, 512).png().toFile(out("icon-512.png"));
await sharp(svg).resize(180, 180).png().toFile(out("apple-touch-icon.png"));

// Maskable icons need the artwork inside the central 80% safe zone.
const inner = await sharp(svg).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#1565c0" } })
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile(out("icon-maskable-512.png"));
console.log("icons written");

/* ---------- Android: adaptive icon layers, legacy icons and splash ---------- */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";

const res = new URL("../android/app/src/main/res/", import.meta.url).pathname;
if (existsSync(res)) {
  const src = svg.toString();
  const glyph = src.slice(src.indexOf("<g "), src.lastIndexOf("</svg>"));
  // The adaptive icon canvas is 108dp with a 66dp safe zone, so the glyph is shrunk to ~58%.
  const layer = (body) =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(0.58) translate(-256 -256)">${body}</g></svg>`,
    );
  const mono = glyph.replace(/#ffffff|#ffd54f/g, "#000000");
  const fg = layer(glyph);
  const monoLayer = layer(mono);
  const adaptive = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
  const legacy = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  for (const d of Object.keys(adaptive)) {
    const dir = `${res}mipmap-${d}/`;
    await mkdir(dir, { recursive: true });
    await sharp(fg).resize(adaptive[d], adaptive[d]).png().toFile(`${dir}ic_launcher_foreground.png`);
    await sharp(monoLayer).resize(adaptive[d], adaptive[d]).png().toFile(`${dir}ic_launcher_monochrome.png`);
    const n = legacy[d];
    await sharp(svg).resize(n, n).png().toFile(`${dir}ic_launcher.png`);
    const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"><circle cx="${n / 2}" cy="${n / 2}" r="${n / 2}"/></svg>`);
    await sharp(svg).resize(n, n).composite([{ input: circle, blend: "dest-in" }]).png().toFile(`${dir}ic_launcher_round.png`);
  }
  await mkdir(`${res}mipmap-anydpi-v26/`, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`;
  await writeFile(`${res}mipmap-anydpi-v26/ic_launcher.xml`, adaptiveXml);
  await writeFile(`${res}mipmap-anydpi-v26/ic_launcher_round.xml`, adaptiveXml);
  await writeFile(
    `${res}values/ic_launcher_background.xml`,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1565C0</color>\n</resources>\n`,
  );

  // Splash: plain surface color with the logo centered. Keeps every density/orientation the project ships.
  const logo = await sharp(svg).resize(240, 240).png().toBuffer();
  const rounded = await sharp(logo)
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" rx="54"/></svg>`), blend: "dest-in" }])
    .png()
    .toBuffer();
  const { readdir } = await import("node:fs/promises");
  for (const dir of await readdir(res)) {
    if (!dir.startsWith("drawable") || !existsSync(`${res}${dir}/splash.png`)) continue;
    const file = `${res}${dir}/splash.png`;
    const { width, height } = await sharp(file).metadata();
    const scale = Math.min(width, height) / 1080;
    const size = Math.max(48, Math.round(240 * Math.max(scale, 0.4) * 1.6));
    await sharp({ create: { width, height, channels: 4, background: "#fdfbff" } })
      .composite([{ input: await sharp(rounded).resize(size, size).toBuffer(), gravity: "center" }])
      .png()
      .toFile(`${file}.tmp`);
    await (await import("node:fs/promises")).rename(`${file}.tmp`, file);
  }
  console.log("android resources written");
}
