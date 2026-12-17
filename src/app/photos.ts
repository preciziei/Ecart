/** Fleet photo credits. A copyright entry never yields an image URL. */

export type PhotoLicense = "copyright" | "own" | "cc0" | "cc-by" | "cc-by-sa";

export interface PhotoEntry {
  author: string;
  source: string;
  license: PhotoLicense;
  /** Basename under vehicles/. Used only when the license allows shipping the file. */
  file?: string;
}

export interface PhotoCredit {
  author: string;
  source: string;
  license: PhotoLicense;
  /** Present only for a shippable file that is actually in the repo. */
  image?: string;
}

export const CATALOG: Record<string, PhotoEntry> = {
  "105": {
    author: "Tiberiu Sufitchi",
    source: "https://commons.wikimedia.org/wiki/File:Ex-Darmstadt_tram_at_Gara_on_Iasi_route_6_in_January_2006.jpg",
    license: "cc0",
  },
  "107": {
    author: "Cristina Albu & Radu Czech",
    source: "https://commons.wikimedia.org/wiki/File:Iasi_tram_107_(ex-Darmstadt_29)_eastbound_at_Piata_Unirii_in_2005.jpg",
    license: "cc0",
  },
  "109": {
    author: "Cristina Albu & Radu Czech",
    source: "https://commons.wikimedia.org/wiki/File:Ex-Darmstadt_tram_passing_the_Grand_Hotel_Traian_in_Iasi%2C_October_2005.jpg",
    license: "cc0",
  },
  "111": {
    author: "Argenna",
    source: "https://commons.wikimedia.org/wiki/File:National_College_%E2%80%9EMihail_Sadoveanu%E2%80%9C_in_Ia%C5%9Fi_7._JPG.JPG",
    license: "cc-by-sa",
  },
  "126": {
    author: "Cezar Suceveanu",
    source: "https://commons.wikimedia.org/wiki/File:Tramvai_din_Iasi6.jpg",
    license: "cc-by",
  },
  "127": {
    author: "Cezar Suceveanu",
    source: "https://commons.wikimedia.org/wiki/File:Tramvai_din_Iasi1.jpg",
    license: "cc-by",
  },
  "128": {
    author: "Thetigerbeast",
    source: "https://commons.wikimedia.org/wiki/File:GT4-60.jpg",
    license: "cc-by-sa",
  },
  "131": {
    author: "Cezar Suceveanu",
    source: "https://commons.wikimedia.org/wiki/File:Tramvaiul_din_Iasi12.jpg",
    license: "cc-by",
  },
  "133": {
    author: "Argenna",
    source: "https://commons.wikimedia.org/wiki/File:National_College_%E2%80%9EMihail_Sadoveanu%E2%80%9C_in_Ia%C5%9Fi_4._JPG.JPG",
    license: "cc-by-sa",
  },
  "134": {
    author: "Stefan Puscasu",
    source: "https://commons.wikimedia.org/wiki/File:GT4_134_Iasi.jpg",
    license: "cc0",
  },
  "137": {
    author: "Stefan Puscasu",
    source: "https://commons.wikimedia.org/wiki/File:GT4_137_Iasi.jpg",
    license: "cc0",
  },
  "144": {
    author: "Tiberiu Sufitchi",
    source: "https://commons.wikimedia.org/wiki/File:Ex-Halle_GT4_886_in_Iasi%2C_westbound_on_Strada_Padurii_in_2006.jpg",
    license: "cc0",
  },
  "147": {
    author: "Cristina Albu & Radu Czech",
    source: "https://commons.wikimedia.org/wiki/File:Iasi_tram_147_(ex-Halle_890%2C_ex-Freiburg)_westbound_on_Strada_Padurii_in_2006.jpg",
    license: "cc0",
  },
  "280": {
    author: "Cezar Suceveanu",
    source: "https://commons.wikimedia.org/wiki/File:Tramvai_din_Iasi3.jpg",
    license: "cc-by",
  },
  "296": {
    author: "SSBChris",
    source: "https://commons.wikimedia.org/wiki/File:D%C3%BCwag_M6D_Iasi.jpg",
    license: "cc-by-sa",
  },
  "329": {
    author: "Cezar Suceveanu",
    source: "https://commons.wikimedia.org/wiki/File:Tramvai_din_Iasi9.jpg",
    license: "cc-by",
  },
  "805": {
    author: "Cristina Albu & Radu Czech",
    source: "https://commons.wikimedia.org/wiki/File:MAN_GT8_805%2C_tram_line_5%2C_Ia%C8%99i%2C_2011.jpg",
    license: "cc0",
  },
  "1053": {
    author: "Stefan Puscasu",
    source: "https://commons.wikimedia.org/wiki/File:Citiport_1053_Iasi.jpg",
    license: "cc0",
  },
  "1057": {
    author: "Stefan Puscasu",
    source: "https://commons.wikimedia.org/wiki/File:EuroBus_1057_Iasi.jpg",
    license: "cc0",
  },
  "1075": {
    author: "Stefan Puscasu",
    source: "https://commons.wikimedia.org/wiki/File:Scania_1075_Iasi.jpg",
    license: "cc0",
  },
  "2203": {
    author: "SSBChris",
    source: "https://commons.wikimedia.org/wiki/File:Pesa_Swing_122NaJ_Iasi.jpg",
    license: "cc-by-sa",
  },
  "2204": {
    author: "Valentin Balan",
    source: "https://commons.wikimedia.org/wiki/File:Pesa_122NaJ_2204.jpg",
    license: "cc0",
  },
  "2213": {
    author: "Rgvis",
    source: "https://commons.wikimedia.org/wiki/File:Pesa_Swing_122NaJ.jpg",
    license: "cc-by-sa",
  },
  "2217": {
    author: "Petronis",
    source: "https://commons.wikimedia.org/wiki/File:Bozankaya_Iasi_2217.jpg",
    license: "cc-by-sa",
  },
  "2221": {
    author: "SSBChris",
    source: "https://commons.wikimedia.org/wiki/File:Bozankaya_Tramway_Iasi.jpg",
    license: "cc-by-sa",
  },
  "2222": {
    author: "Petronis",
    source: "https://commons.wikimedia.org/wiki/File:Bozankaya_Iasi_2222.jpg",
    license: "cc-by-sa",
  },
};

const SHIPPABLE = new Set<PhotoLicense>(["own", "cc0", "cc-by", "cc-by-sa"]);

/** Short license name for the vehicle-sheet credit. CC0, own, and copyright stay unlabeled. */
export function photoLicenseName(license: PhotoLicense): string | null {
  if (license === "cc-by") return "CC BY";
  if (license === "cc-by-sa") return "CC BY-SA";
  return null;
}

/** webp, then jpeg, then jpg. */
const EXT_RANK: Record<string, number> = { webp: 0, jpeg: 1, jpg: 2 };

/** Catalog key: the fleet number, without a leading or trailing asterisk. */
export function photoKey(label: string): string {
  return label.trim().replace(/^\*+|\*+$/g, "");
}

function basename(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? path : path.slice(slash + 1);
}

function stem(base: string): string {
  const dot = base.lastIndexOf(".");
  return dot < 0 ? base : base.slice(0, dot);
}

function rankOf(base: string): number | undefined {
  const dot = base.lastIndexOf(".");
  if (dot < 0) return undefined;
  return EXT_RANK[base.slice(dot + 1).toLowerCase()];
}

/**
 * URL for a shippable photo. `files` is a Vite glob: path → URL.
 * An explicit `file` wins when that basename is present; otherwise the best
 * extension whose name matches the fleet number.
 */
export function resolveImage(key: string, file: string | undefined, files: Record<string, string>): string | undefined {
  let named: string | undefined;
  let best: { rank: number; url: string } | undefined;
  const want = file?.toLowerCase();
  for (const [path, url] of Object.entries(files)) {
    const base = basename(path);
    const rank = rankOf(base);
    if (rank === undefined) continue;
    if (want && base.toLowerCase() === want) named = url;
    if (stem(base) === key && (!best || rank < best.rank)) best = { rank, url };
  }
  return named ?? best?.url;
}

/** Credit for a fleet number, or null when the catalog has no entry. */
export function lookupPhoto(
  label: string,
  files: Record<string, string>,
  catalog: Record<string, PhotoEntry> = CATALOG,
): PhotoCredit | null {
  const key = photoKey(label);
  const entry = catalog[key];
  if (!entry) return null;
  const credit: PhotoCredit = { author: entry.author, source: entry.source, license: entry.license };
  if (!SHIPPABLE.has(entry.license)) return credit;
  const image = resolveImage(key, entry.file, files);
  if (image) credit.image = image;
  return credit;
}
