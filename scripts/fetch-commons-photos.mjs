#!/usr/bin/env node
// Downloads openly licensed CTP Iași vehicle photos from Wikimedia Commons
// and merges them into src/app/photos.ts.
//   node scripts/fetch-commons-photos.mjs
//   node scripts/fetch-commons-photos.mjs --dry-run
//
// Only CC0, public domain, CC BY, and CC BY-SA are kept. Thumbnails are
// derivatives, so ND licenses are skipped. One webp per fleet number.

import { readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const UA = "Ecart/1.0 (https://github.com/preciziei/Ecart; local catalog script)";
const API = "https://commons.wikimedia.org/w/api.php";
const PHOTOS = new URL("../src/app/photos.ts", import.meta.url);
const VEHICLES_DIR = new URL("../vehicles/", import.meta.url);
const LABELS_FILE = new URL("../test/fixtures/tranzy/vehicles.json", import.meta.url);

const ROOTS = [
  ["Category:Trams in Iași", "Category:Trams in Iasi"],
  ["Category:Buses in Iași", "Category:Buses in Iasi"],
  ["Category:Trolleybuses in Iași", "Category:Trolleybuses in Iasi"],
];

const MONTHS =
  "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie";

/** Same normalization as photoKey in src/app/photos.ts. */
export function photoKey(label) {
  return String(label ?? "")
    .trim()
    .replace(/^\*+|\*+$/g, "");
}

export function fleetFromLabels(labels) {
  const map = new Map();
  for (const raw of labels) {
    const text = String(raw ?? "");
    if (text.includes("_test")) continue;
    const key = photoKey(text);
    if (/^\d{2,4}$/.test(key) || /^E\d{2}$/.test(key)) map.set(key, key);
  }
  return map;
}

export function stripHtml(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, n) => codePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => codePoint(parseInt(n, 16)))
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function codePoint(n) {
  if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) return "";
  try {
    return String.fromCodePoint(n);
  } catch {
    return "";
  }
}

export function cleanAuthor(artist, credit) {
  const usable = (value) => {
    const text = stripHtml(value).replace(/[{}]/g, " ").replace(/\s+/g, " ").trim();
    if (!text) return "";
    const norm = text
      .toLowerCase()
      .replace(/[()]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (/^(unknown|unknown author|anonymous|anonymous writer|anonymous writer unknown author)$/.test(norm)) return "";
    if (/^anonymous\b/.test(norm) && /\bunknown\b/.test(norm)) return "";
    return text;
  };
  return usable(artist) || usable(credit) || "Wikimedia Commons";
}

/**
 * @returns {{ ok: true, catalog: "cc0" | "cc-by" | "cc-by-sa", rank: number, label: string } | { ok: false, reason: string }}
 */
export function classifyLicense(shortName, licenseUrl) {
  const name = stripHtml(shortName).replace(/\s+/g, " ").trim();
  const url = stripHtml(licenseUrl).trim();
  const blob = `${name} ${url}`.toLowerCase();
  if (!name && !url) return { ok: false, reason: "missing" };
  if (/\bnc\b|non-?commercial|by-nc/.test(blob)) return { ok: false, reason: "nc" };
  if (/\bnd\b|no-?deriv|by-nd|noderiv/.test(blob)) return { ok: false, reason: "nd" };
  const cc = /creativecommons|\bcc0\b|\bcc[\s-]*by\b|\bpublic domain\b|\bpdm\b|\bpd-/.test(blob);
  if ((/\ball rights reserved\b/.test(blob) || /^copyright(?:ed)?$/.test(name.toLowerCase())) && !cc) {
    return { ok: false, reason: "copyright" };
  }
  const label = name || url;
  if (/\bcc0\b|cc-zero|publicdomain\/zero/.test(blob)) return { ok: true, catalog: "cc0", rank: 0, label: name || "CC0" };
  if (/by-sa|licenses\/by-sa/.test(blob) && /creativecommons|\bcc[\s-]*by/.test(blob)) {
    return { ok: true, catalog: "cc-by-sa", rank: 3, label: name || "CC BY-SA" };
  }
  if ((/\bcc[\s-]*by\b/.test(blob) || /licenses\/by\//.test(blob)) && /creativecommons|\bcc[\s-]*by\b/.test(blob)) {
    return { ok: true, catalog: "cc-by", rank: 2, label: name || "CC BY" };
  }
  if (/\bpublic domain\b|\bpdm\b|\bpd-|\bpublicdomain\/mark\b|\bno known copyright\b|\bno restrictions\b/.test(blob)) {
    return { ok: true, catalog: "cc0", rank: 1, label: name || "Public domain" };
  }
  return { ok: false, reason: "other" };
}

function canonical(token, fleet) {
  if (fleet.has(token)) return fleet.get(token);
  const upper = token.toUpperCase();
  if (fleet.has(upper)) return fleet.get(upper);
  return null;
}

function fileStem(title) {
  return title
    .replace(/^File:/i, "")
    .replace(/\.[^.]+$/, "")
    .replace(/_/g, " ");
}

function historicalFile(title) {
  const years = fileStem(title).match(/\b(?:18|19|20)\d{2}\b/g) ?? [];
  return years.some((year) => Number(year) <= 1950);
}

function maskNonVehicle(text) {
  const masks = [
    /\b(?:19|20)\d{2}[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])\b/gi,
    /\b(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:19|20)\d{2}\b/gi,
    /\b(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\b/g,
    new RegExp(String.raw`\b(?:${MONTHS})\.?\s+(?:19|20)\d{2}\b`, "gi"),
    new RegExp(String.raw`\b(?:0?[1-9]|[12]\d|3[01])\s+(?:${MONTHS})\.?\s+(?:19|20)\d{2}\b`, "gi"),
    /\b(?:19|20)\d{2}\s*[–-]\s*(?:built|\d{2,4})\b/gi,
    /\b(?:in|în|anul|year|built|acquired|dated|withdrawn|photographed|taken|opened|closed|since|until|during|circa|around|from)\s+(?:in\s+|în\s+)?(?:19|20)\d{2}\b/gi,
    /\b(?:routes?|lines?|linia|liniei|ruta)\s+#?\s*\d{1,3}\b/gi,
  ];
  let out = text;
  for (const re of masks) out = out.replace(re, (part) => part.replace(/\d/g, "#"));
  return out;
}

function foreignNumbers(text, fleet) {
  const found = new Set();
  const patterns = [
    /\bex[-\s]+[\p{L}.'’]+(?:[-\s]+[\p{L}.'’]+)?(?:[-\s]+(?:cars?|trams?|number))?\s+(\d{2,4})\b/giu,
    /\b(?:had been|last been)\s+number\s+(\d{2,4})\b/gi,
    /\bpreviously\s+(?:number\s+)?(\d{2,4})\b/gi,
    /\bpreviously\s+\([^)]{0,40}\)\s*(\d{2,4})\b/gi,
    /\bsystem\s+car\s+(\d{2,4})\b/gi,
  ];
  for (const re of patterns) {
    for (const match of text.matchAll(re)) {
      const key = canonical(match[1], fleet) ?? match[1];
      found.add(key);
    }
  }
  return found;
}

function yearIsVehicle(text, index) {
  const before = text.slice(Math.max(0, index - 48), index);
  return /(?:tramvai(?:ul)?|tram(?:car|way|s)?|troleibuz(?:ul)?|trolleybus(?:es)?|autobuz(?:ul)?|bus(?:es)?|vehicul(?:ul)?|vehicle|vagon(?:ul)?|car|nr\.?|no\.?|number|#|\()\s*['"„«]?\s*$/i.test(
    before,
  );
}

function filenameYearOk(text, index) {
  if (yearIsVehicle(text, index)) return true;
  const prev = text
    .slice(0, index)
    .trimEnd()
    .match(/(\S+)\s*$/)?.[1]
    ?.replace(/[.,;:]+$/g, "") ?? "";
  if (!/[A-Za-z]/.test(prev)) return false;
  if (/^(?:of|the|a|an|in|în|from|at|on|and|or|view|built|new|type)$/i.test(prev)) return false;
  if (new RegExp(`^(?:${MONTHS})$`, "i").test(prev)) return false;
  return true;
}

/** @param {"filename" | "text"} mode */
function numbersIn(text, fleet, foreign, mode) {
  const found = new Set();
  const re = /(?<![A-Za-z0-9-])(\d{2,4}|E\d{2})(?![A-Za-z0-9])/gi;
  for (const match of text.matchAll(re)) {
    const key = canonical(match[1], fleet);
    if (!key || foreign.has(key)) continue;
    if (/^(19|20)\d{2}$/.test(key)) {
      const ok = mode === "filename" ? filenameYearOk(text, match.index) : yearIsVehicle(text, match.index);
      if (!ok) continue;
    }
    found.add(key);
  }
  return found;
}

function categoryNumber(category, fleet) {
  const title = category.trim();
  const fleetCat = title.match(/^(?:Trams|Buses|Trolleybuses) with fleet number ([A-Za-z]?\d{2,4})$/i);
  const named = title.match(/^(?:Tram|Bus|Trolleybus) ([A-Za-z]?\d{2,4}) \(Ia[sșş]i\)$/i);
  const numbered = title.match(/^Number ([A-Za-z]?\d{2,4}) on (?:buses|trams|trolleybuses)$/i);
  const raw = fleetCat?.[1] ?? named?.[1] ?? numbered?.[1];
  return raw ? canonical(raw, fleet) : null;
}

/**
 * Fleet numbers this file identifies as the vehicle itself.
 * More than one distinct known number is ambiguous.
 */
export function matchFleet(file, fleet) {
  const title = file.title ?? "";
  if (historicalFile(title)) return { numbers: [], ambiguous: false };
  // The Iași trolleybus system closed in 2006. A colliding fleet number in the live feed is a different vehicle.
  const kind = `${title}\n${file.objectName ?? ""}\n${(file.categories ?? []).join("\n")}`;
  if (/trolleybus|troleibuz/i.test(kind)) return { numbers: [], ambiguous: false };
  const stem = fileStem(title);
  const description = stripHtml(file.description).replace(/_/g, " ");
  const objectName = stripHtml(file.objectName).replace(/_/g, " ");
  const plain = `${stem}\n${objectName}\n${description}`;
  const foreign = foreignNumbers(plain, fleet);
  const fromName = numbersIn(maskNonVehicle(stem), fleet, foreign, "filename");
  const fromText = numbersIn(maskNonVehicle(`${objectName}\n${description}`), fleet, foreign, "text");
  const numbers = new Set([...fromName, ...fromText]);
  for (const category of file.categories ?? []) {
    const key = categoryNumber(category, fleet);
    if (key && !foreign.has(key)) numbers.add(key);
  }
  const list = [...numbers].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return { numbers: list, ambiguous: list.length > 1 };
}

export function wikiFileUrl(title) {
  const name = title.replace(/^File:/i, "").replace(/ /g, "_");
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name)}`;
}

export function fleetNumbersOnDisk(names) {
  const set = new Set();
  for (const name of names) {
    const match = name.match(/^(.+)\.(webp|jpe?g)$/i);
    if (match) set.add(match[1]);
  }
  return set;
}

export function parseCatalog(src) {
  const start = src.indexOf("export const CATALOG");
  if (start < 0) throw new Error("photos.ts is missing CATALOG");
  const brace = src.indexOf("{", start);
  let depth = 0;
  let end = -1;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) throw new Error("CATALOG is not closed");
  const body = src.slice(brace + 1, end);
  const entries = {};
  const re = /"((?:[^"\\]|\\.)*)"\s*:\s*\{([^{}]*)\}/g;
  for (const match of body.matchAll(re)) {
    const key = JSON.parse(`"${match[1]}"`);
    const block = match[2];
    const str = (name) => {
      const field = block.match(new RegExp(`\\b${name}\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`));
      return field ? JSON.parse(field[1]) : undefined;
    };
    const entry = {
      author: str("author") ?? "",
      source: str("source") ?? "",
      license: str("license") ?? "copyright",
    };
    const file = str("file");
    if (file) entry.file = file;
    entries[key] = entry;
  }
  return entries;
}

export function formatCatalog(entries) {
  const keys = Object.keys(entries).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const lines = ["export const CATALOG: Record<string, PhotoEntry> = {"];
  for (const key of keys) {
    const entry = entries[key];
    lines.push(`  ${JSON.stringify(key)}: {`);
    lines.push(`    author: ${JSON.stringify(entry.author)},`);
    lines.push(`    source: ${JSON.stringify(entry.source)},`);
    lines.push(`    license: ${JSON.stringify(entry.license)},`);
    if (entry.file) lines.push(`    file: ${JSON.stringify(entry.file)},`);
    lines.push("  },");
  }
  lines.push("};");
  return lines.join("\n");
}

export function replaceCatalog(src, entries) {
  const start = src.indexOf("export const CATALOG");
  if (start < 0) throw new Error("photos.ts is missing CATALOG");
  const brace = src.indexOf("{", start);
  let depth = 0;
  let end = -1;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) throw new Error("CATALOG is not closed");
  let semi = end + 1;
  while (semi < src.length && /\s/.test(src[semi])) semi++;
  if (src[semi] !== ";") throw new Error("CATALOG is missing a semicolon");
  return src.slice(0, start) + formatCatalog(entries) + src.slice(semi + 1);
}

/** Drop the stale 2202 copyright credit. Keep own entries and entries that already have a file. */
export function mergeCatalog(existing, updates, onDisk) {
  const next = {};
  for (const [key, entry] of Object.entries(existing)) {
    if (key === "2202" && entry.license === "copyright") continue;
    next[key] = { ...entry };
  }
  for (const update of updates) {
    const prev = next[update.key];
    if (prev?.license === "own") continue;
    if (prev && onDisk.has(update.key)) continue;
    next[update.key] = { author: update.author, source: update.source, license: update.license };
    if (prev?.file) next[update.key].file = prev.file;
  }
  return next;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function api(params, attempt = 0) {
  const url = new URL(API);
  url.searchParams.set("format", "json");
  url.searchParams.set("maxlag", "5");
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== "") url.searchParams.set(key, String(value));
  }
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(30000),
  });
  if ((res.status === 429 || res.status === 503) && attempt < 4) {
    const wait = Number(res.headers.get("retry-after")) || 5;
    await sleep((wait + 1) * 1000);
    return api(params, attempt + 1);
  }
  if (!res.ok) throw new Error(`Commons HTTP ${res.status}`);
  const data = await res.json();
  if (data.error?.code === "maxlag" && attempt < 4) {
    await sleep(5000 * (attempt + 1));
    return api(params, attempt + 1);
  }
  if (data.error) throw new Error(JSON.stringify(data.error));
  await sleep(100);
  return data;
}

async function resolveRoots() {
  const titles = ROOTS.flat();
  const data = await api({ action: "query", titles: titles.join("|"), prop: "categoryinfo", redirects: "1" });
  const pages = Object.values(data.query?.pages ?? {});
  const resolved = [];
  for (const candidates of ROOTS) {
    const page = candidates
      .map((title) => pages.find((item) => item.title === title && !item.missing))
      .find((item) => item && (item.categoryinfo?.size ?? 0) > 0);
    if (!page) throw new Error(`Commons category not found: ${candidates[0]}`);
    resolved.push(page.title);
  }
  return resolved;
}

async function walk(root) {
  const seen = new Set();
  const files = new Set();
  const queue = [root];
  while (queue.length) {
    const title = queue.shift();
    if (seen.has(title)) continue;
    seen.add(title);
    let cont = {};
    do {
      const data = await api({
        action: "query",
        list: "categorymembers",
        cmtitle: title,
        cmtype: "file|subcat",
        cmlimit: "max",
        ...cont,
      });
      for (const member of data.query?.categorymembers ?? []) {
        if (member.ns === 14) queue.push(member.title);
        else if (member.ns === 6) files.add(member.title);
      }
      cont = data.continue ?? null;
    } while (cont);
  }
  return { categories: seen, files: [...files] };
}

function metaValue(info, key) {
  return info?.extmetadata?.[key]?.value ?? "";
}

async function imageInfos(titles) {
  const byTitle = new Map();
  const chunks = [];
  for (let i = 0; i < titles.length; i += 8) chunks.push(titles.slice(i, i + 8));
  for (const chunk of chunks) {
    let cont = {};
    do {
      const data = await api({
        action: "query",
        prop: "imageinfo|categories",
        titles: chunk.join("|"),
        iiprop: "url|size|mime|extmetadata",
        iiextmetadatafilter: "LicenseShortName|Artist|LicenseUrl|Credit|ImageDescription|ObjectName",
        iiurlwidth: "1600",
        cllimit: "max",
        redirects: "1",
        ...cont,
      });
      for (const page of Object.values(data.query?.pages ?? {})) {
        if (page.missing || page.invalid) continue;
        const prev = byTitle.get(page.title) ?? { info: null, categories: [] };
        if (page.imageinfo?.[0]) prev.info = page.imageinfo[0];
        for (const category of page.categories ?? []) {
          const name = category.title.replace(/^Category:/, "");
          if (!prev.categories.includes(name)) prev.categories.push(name);
        }
        byTitle.set(page.title, prev);
      }
      cont = data.continue ?? null;
    } while (cont);
  }
  return byTitle;
}

function better(a, b) {
  if (a.rank !== b.rank) return a.rank < b.rank ? a : b;
  if (a.area !== b.area) return a.area > b.area ? a : b;
  return a.bytes >= b.bytes ? a : b;
}

async function downloadWebp(sourceUrl, dest) {
  const res = await fetch(sourceUrl, {
    headers: { "User-Agent": UA, Accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("text/html")) throw new Error("not an image");
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > 40_000_000) throw new Error("image too large");
  const part = `${dest}.part`;
  const { default: sharp } = await import("sharp");
  try {
    await sharp(buffer, { failOn: "none" })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(part);
    await rename(part, dest);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

async function pool(items, limit, fn) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await fn(item);
      await sleep(150);
    }
  });
  await Promise.all(workers);
}

function fileName(title) {
  return title.replace(/^File:/i, "").replace(/ /g, "_");
}

function report(lines) {
  console.log(lines.join("\n"));
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const labels = JSON.parse(await readFile(LABELS_FILE, "utf8")).map((row) => row.label);
  const photosSrc = await readFile(PHOTOS, "utf8");
  const existing = parseCatalog(photosSrc);
  const fleet = fleetFromLabels(labels);
  for (const key of Object.keys(existing)) {
    if (/^\d{2,4}$/.test(key) || /^E\d{2}$/.test(key)) fleet.set(key, key);
  }
  const onDisk = fleetNumbersOnDisk(await readdir(VEHICLES_DIR));
  const roots = await resolveRoots();
  console.error(`categories: ${roots.join(", ")}`);
  const files = new Set();
  let categoryCount = 0;
  for (const root of roots) {
    const walked = await walk(root);
    categoryCount += walked.categories.size;
    for (const file of walked.files) files.add(file);
  }
  const titles = [...files];
  console.error(`files: ${titles.length} across ${categoryCount} category visits`);
  const infos = await imageInfos(titles);

  const licenseSkips = [];
  const licenseReasons = new Map();
  const ambiguous = [];
  /** @type {Map<string, object>} */
  const winners = new Map();
  let unmatched = 0;

  for (const title of titles) {
    const page = infos.get(title);
    const info = page?.info;
    if (!info) {
      unmatched++;
      continue;
    }
    const license = classifyLicense(metaValue(info, "LicenseShortName"), metaValue(info, "LicenseUrl"));
    const matched = matchFleet(
      {
        title,
        description: metaValue(info, "ImageDescription"),
        objectName: metaValue(info, "ObjectName"),
        categories: page.categories,
      },
      fleet,
    );
    if (!license.ok) {
      licenseReasons.set(license.reason, (licenseReasons.get(license.reason) ?? 0) + 1);
      licenseSkips.push({ title, reason: license.reason, numbers: matched.numbers, ambiguous: matched.ambiguous });
      continue;
    }
    if (matched.ambiguous) {
      ambiguous.push({ title, numbers: matched.numbers });
      continue;
    }
    if (matched.numbers.length !== 1) {
      unmatched++;
      continue;
    }
    const key = matched.numbers[0];
    const width = info.width ?? 0;
    const height = info.height ?? 0;
    const candidate = {
      key,
      title,
      author: cleanAuthor(metaValue(info, "Artist"), metaValue(info, "Credit")),
      source: wikiFileUrl(title),
      license: license.catalog,
      label: license.label,
      rank: license.rank,
      width,
      height,
      area: width * height,
      bytes: info.size ?? 0,
      mime: info.mime ?? "",
      downloadUrl: Math.max(width, height) > 1600 && info.thumburl ? info.thumburl : info.url,
    };
    const prev = winners.get(key);
    winners.set(key, prev ? better(prev, candidate) : candidate);
  }

  const matched = [...winners.values()].sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));
  const raster = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/tiff"]);
  const downloaded = [];
  const already = [];
  const failed = [];
  const skippedOwn = [];
  const toFetch = [];

  for (const winner of matched) {
    if (existing[winner.key]?.license === "own") {
      skippedOwn.push(winner.key);
      continue;
    }
    if (!winner.downloadUrl || !raster.has(winner.mime)) {
      failed.push(`${winner.key} ${fileName(winner.title)} (${winner.mime || "no url"})`);
      continue;
    }
    if (onDisk.has(winner.key)) {
      already.push(winner);
      continue;
    }
    toFetch.push(winner);
  }

  if (!dry) {
    await pool(toFetch, 3, async (winner) => {
      const dest = new URL(`${winner.key}.webp`, VEHICLES_DIR);
      try {
        await downloadWebp(winner.downloadUrl, dest.pathname);
        downloaded.push(winner);
        onDisk.add(winner.key);
        console.error(`saved ${winner.key}.webp`);
      } catch (error) {
        failed.push(`${winner.key} ${fileName(winner.title)} (${error.message})`);
        console.error(`skip ${winner.key}: ${error.message}`);
      }
    });
  }

  const shipped = new Set(dry ? matched.map((item) => item.key) : [...already, ...downloaded].map((item) => item.key));
  const updates = matched
    .filter((item) => shipped.has(item.key) && existing[item.key]?.license !== "own")
    .map((item) => ({ key: item.key, author: item.author, source: item.source, license: item.license }));
  // Dry-run pretends nothing is on disk so the preview shows which credits would be written.
  const merged = mergeCatalog(existing, updates, dry ? new Set() : onDisk);
  const nextSrc = replaceCatalog(photosSrc, merged);
  if (!dry && nextSrc !== photosSrc) await writeFile(PHOTOS, nextSrc);

  const had2202 = existing["2202"]?.license === "copyright";
  const now2202 = merged["2202"];
  let outcome2202 = "no previous copyright credit";
  if (had2202 && now2202) outcome2202 = `replaced with ${fileName(matched.find((item) => item.key === "2202")?.title ?? now2202.source)} (${now2202.license})`;
  else if (had2202) outcome2202 = "removed (no openly licensed Commons match)";
  else if (now2202) outcome2202 = `kept ${now2202.license}`;

  const lines = [
    `Categories: ${roots.join(", ")}`,
    `Files seen: ${titles.length}`,
    `Matched ${matched.length} fleet numbers:`,
    ...matched.map((item) => `  ${item.key}  ${fileName(item.title)}  ${item.label}  ${item.author}`),
    `Skipped for license: ${licenseSkips.length}${licenseReasons.size ? ` (${[...licenseReasons].map(([k, n]) => `${k} ${n}`).join(", ")})` : ""}`,
  ];
  const licenseHits = licenseSkips.filter((item) => item.numbers.length === 1);
  if (licenseHits.length && licenseHits.length <= 30) {
    for (const item of licenseHits) lines.push(`  ${item.numbers[0]}  ${fileName(item.title)}  ${item.reason}`);
  }
  lines.push(`Skipped as ambiguous: ${ambiguous.length}`);
  if (ambiguous.length <= 40) {
    for (const item of ambiguous) lines.push(`  ${item.numbers.join(", ")}  ${fileName(item.title)}`);
  }
  lines.push(`No fleet match: ${unmatched}`);
  lines.push(`Downloaded: ${dry ? 0 : downloaded.length}${dry ? " (dry-run)" : ""}`);
  lines.push(`Already on disk: ${already.length}`);
  if (skippedOwn.length) lines.push(`Kept own entries: ${skippedOwn.join(", ")}`);
  if (failed.length) {
    lines.push(`Download failed: ${failed.length}`);
    for (const item of failed) lines.push(`  ${item}`);
  }
  lines.push(`Catalog entries: ${Object.keys(merged).length}`);
  lines.push(`2202: ${outcome2202}`);
  report(lines);
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
