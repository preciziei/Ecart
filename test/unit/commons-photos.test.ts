import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  classifyLicense,
  cleanAuthor,
  fleetFromLabels,
  formatCatalog,
  matchFleet,
  mergeCatalog,
  parseCatalog,
  photoKey,
  replaceCatalog,
  wikiFileUrl,
} from "../../scripts/fetch-commons-photos.mjs";

const fleet = fleetFromLabels([
  "2204",
  "220",
  "144",
  "1042",
  "1997",
  "1977",
  "1978",
  "2005",
  "2214",
  "2217",
  "105",
  "154",
  "629",
  "103",
  "1064",
  "805",
  "511",
  "1996",
  "280",
  "443",
  "E01",
  "*1997",
  "132_test*",
  "AutoTuristic",
  "GPSAAS*",
  "fmb125*",
]);

describe("commons fleet set", () => {
  it("keeps fleet numbers and drops non-fleet labels", () => {
    const labels = JSON.parse(readFileSync("test/fixtures/tranzy/vehicles.json", "utf8")).map(
      (row: { label: string }) => row.label,
    );
    const live = fleetFromLabels(labels);
    expect(live.get("1997")).toBe("1997");
    expect(live.get("E01")).toBe("E01");
    expect(live.get("2204")).toBe("2204");
    expect(live.has("*1997")).toBe(false);
    expect(live.has("AutoTuristic")).toBe(false);
    expect(live.has("GPSAAS")).toBe(false);
    expect(live.has("fmb125")).toBe(false);
    expect(live.has("132_test")).toBe(false);
    expect(live.get("132")).toBe("132");
    expect(photoKey("  *2202* ")).toBe("2202");
  });
});

describe("commons license", () => {
  it("allows CC0, public domain, CC BY, and CC BY-SA", () => {
    expect(classifyLicense("CC0", "http://creativecommons.org/publicdomain/zero/1.0/deed.en")).toMatchObject({
      ok: true,
      catalog: "cc0",
      rank: 0,
    });
    expect(classifyLicense("Public domain", "")).toMatchObject({ ok: true, catalog: "cc0", rank: 1 });
    expect(classifyLicense("CC BY 3.0", "https://creativecommons.org/licenses/by/3.0")).toMatchObject({
      ok: true,
      catalog: "cc-by",
      rank: 2,
    });
    expect(classifyLicense("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0")).toMatchObject({
      ok: true,
      catalog: "cc-by-sa",
      rank: 3,
    });
    expect(classifyLicense("Attribution-ShareAlike 4.0", "https://creativecommons.org/licenses/by-sa/4.0")).toMatchObject({
      catalog: "cc-by-sa",
    });
  });

  it("rejects missing, copyright, NC, ND, and other licenses", () => {
    expect(classifyLicense("", "")).toMatchObject({ ok: false, reason: "missing" });
    expect(classifyLicense("Copyright", "")).toMatchObject({ ok: false, reason: "copyright" });
    expect(classifyLicense("All rights reserved", "")).toMatchObject({ ok: false, reason: "copyright" });
    expect(classifyLicense("CC BY-NC 4.0", "https://creativecommons.org/licenses/by-nc/4.0")).toMatchObject({
      ok: false,
      reason: "nc",
    });
    expect(classifyLicense("CC BY-NC-SA 4.0", "")).toMatchObject({ ok: false, reason: "nc" });
    expect(classifyLicense("CC BY-ND 4.0", "https://creativecommons.org/licenses/by-nd/4.0")).toMatchObject({
      ok: false,
      reason: "nd",
    });
    expect(classifyLicense("CC BY-SA-ND 4.0", "")).toMatchObject({ ok: false, reason: "nd" });
    expect(classifyLicense("GFDL", "https://www.gnu.org/licenses/fdl.html")).toMatchObject({ ok: false, reason: "other" });
  });
});

describe("commons fleet match", () => {
  const hit = (file: { title: string; description?: string; objectName?: string; categories?: string[] }) =>
    matchFleet(file, fleet);

  it("matches a fleet number in the filename and not a longer number", () => {
    expect(hit({ title: "File:Pesa_122NaJ_2204.jpg", description: "Pesa 122NaJ (2204) on route 1" }).numbers).toEqual([
      "2204",
    ]);
    expect(hit({ title: "File:Pesa_122NaJ_22040.jpg", description: "tram 22040" }).numbers).toEqual([]);
    expect(hit({ title: "File:tram_220.jpg", description: "tram 220 beside 2204" }).numbers).toEqual(["220", "2204"]);
  });

  it("does not treat a model token or a hyphenated model as the fleet number", () => {
    expect(hit({ title: "File:Pesa Swing 122NaJ.jpg", description: "Pesa Swing 122NaJ" }).numbers).toEqual([]);
    expect(hit({ title: "File:MAZ.Iasi-Romania.JPG", description: "MAZ-103 city bus in Iasi" }).numbers).toEqual([]);
    expect(hit({ title: "File:MAN 1064 Iasi.jpg", description: "MAN NL 313 (1064) on route 46" }).numbers).toEqual([
      "1064",
    ]);
  });

  it("skips years, foreign numbers, and historical photos", () => {
    expect(
      hit({
        title: "File:Ex-Halle GT4 886 in Iasi in 2005.jpg",
        description: "Iași tram 144 in October 2005. Car 144 is ex-Halle 1042, built in 1978.",
      }).numbers,
    ).toEqual(["144"]);
    expect(hit({ title: "File:depot.jpg", description: "a 1978 Tatra acquired in 1997" }).numbers).toEqual([]);
    expect(hit({ title: "File:Pesa_122NaJ_1997.jpg", description: "Pesa 122NaJ" }).numbers).toEqual(["1997"]);
    expect(hit({ title: "File:square.jpg", description: "tramvai 1997" }).numbers).toEqual(["1997"]);
    expect(hit({ title: "File:Iasi tram '110' 1906 01.jpg", description: "tram 110" }).numbers).toEqual([]);
    expect(
      hit({
        title: "File:trolley.jpg",
        description: "Iași trolleybus 511. Number 511 was a 1996 Rocar.",
      }).numbers,
    ).toEqual(["511"]);
  });

  it("uses fleet-number categories and skips ambiguous files", () => {
    expect(
      hit({
        title: "File:Tramvai din Iasi5.jpg",
        description: "Tram in Iași.",
        categories: ["June 2010 in Iași", "Trams with fleet number 105"],
      }).numbers,
    ).toEqual(["105"]);
    expect(
      hit({
        title: "File:Ex-Bern tram 629.jpg",
        description: "Iasi tram 154, ex-Bern 629",
        categories: ["Trams with fleet number 629"],
      }).numbers,
    ).toEqual(["154"]);
    const group = hit({
      title: "File:Iasi trams December 2022.jpg",
      description: "Pesa 122NaJ (2214), Bozankaya (2217), and a GT4.",
    });
    expect(group.ambiguous).toBe(true);
    expect(group.numbers).toEqual(["2214", "2217"]);
  });

  it("matches an E-number and ignores retired trolleybus numbers", () => {
    expect(hit({ title: "File:Solaris_E01.jpg", description: "bus E01" }).numbers).toEqual(["E01"]);
    expect(hit({ title: "File:skoda.jpg", categories: ["Trolleybus 511 (Iași)"] }).numbers).toEqual([]);
    expect(
      hit({
        title: "File:Iași trolleybus 443.jpg",
        description: "Iași trolleybus 443 on route 43",
        categories: ["Trolleybuses in Iași"],
      }).numbers,
    ).toEqual([]);
  });
});

describe("commons catalog merge", () => {
  it("strips the author html and points at the file page", () => {
    expect(cleanAuthor("Cristina Albu &amp; Radu Czech", "")).toBe("Cristina Albu & Radu Czech");
    expect(cleanAuthor("Anonymous ( writer ) Unknown author", "Own work")).toBe("Own work");
    expect(cleanAuthor("", "")).toBe("Wikimedia Commons");
    expect(wikiFileUrl("File:Pesa 122NaJ 2204.jpg")).toBe(
      "https://commons.wikimedia.org/wiki/File:Pesa_122NaJ_2204.jpg",
    );
  });

  it("removes the 2202 copyright credit, keeps own entries, and does not duplicate keys", () => {
    const src = `export const CATALOG: Record<string, PhotoEntry> = {\n  "10": {\n    author: "Ada",\n    source: "https://example.com/a",\n    license: "own",\n  },\n  "2202": {\n    author: "sofspotter",\n    source: "https://transphoto.org/photo/2264769/",\n    license: "copyright",\n  },\n};\n`;
    const existing = parseCatalog(src);
    const updates = [
      { key: "2204", author: "Valentin Balan", source: "https://commons.wikimedia.org/wiki/File:Pesa_122NaJ_2204.jpg", license: "cc0" },
      { key: "10", author: "Someone", source: "https://commons.wikimedia.org/wiki/File:10.jpg", license: "cc-by" },
      { key: "2202", author: "Ada", source: "https://commons.wikimedia.org/wiki/File:2202.jpg", license: "cc-by-sa" },
    ];
    const first = mergeCatalog(existing, updates, new Set());
    expect(first["10"]).toMatchObject({ author: "Ada", license: "own" });
    expect(first["2202"]).toMatchObject({ license: "cc-by-sa" });
    expect(first["2204"].license).toBe("cc0");
    const again = mergeCatalog(first, updates, new Set(["2204", "2202", "10"]));
    expect(again).toEqual(first);
    const written = replaceCatalog(src, first);
    expect(parseCatalog(written)).toEqual(first);
    expect(written).toContain(formatCatalog(first));
    expect(written).not.toContain("transphoto.org");
  });
});
