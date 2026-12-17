import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CATALOG, lookupPhoto, photoKey, photoLicenseName, type PhotoEntry } from "../../src/app/photos";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

const own = (file?: string): PhotoEntry => ({
  author: "Ada",
  source: "https://example.com/photo",
  license: "own",
  file,
});

describe("photo lookup", () => {
  it("never returns an image for a copyright entry, even when a file exists", () => {
    const files = { "../../vehicles/2202.webp": "/vehicles/2202.webp" };
    const catalog = {
      "2202": { author: "Ada", source: "https://example.com/credit", license: "copyright" as const },
    };
    const photo = lookupPhoto("2202", files, catalog);
    expect(photo).toEqual({ author: "Ada", source: "https://example.com/credit", license: "copyright" });
    expect(photo?.image).toBeUndefined();
  });

  it("ships cc0 and cc-by-sa when a webp exists", () => {
    const files = {
      "../../vehicles/2204.webp": "/vehicles/2204.webp",
      "../../vehicles/2217.webp": "/vehicles/2217.webp",
    };
    const cc0 = lookupPhoto("2204", files, {
      "2204": {
        author: "Valentin Balan",
        source: "https://commons.wikimedia.org/wiki/File:Pesa_122NaJ_2204.jpg",
        license: "cc0",
      },
    });
    expect(cc0?.image).toBe("/vehicles/2204.webp");
    expect(cc0?.license).toBe("cc0");
    const sa = lookupPhoto("2217", files, {
      "2217": {
        author: "Petronis",
        source: "https://commons.wikimedia.org/wiki/File:Bozankaya_Iasi_2217.jpg",
        license: "cc-by-sa",
      },
    });
    expect(sa?.image).toBe("/vehicles/2217.webp");
    expect(sa?.license).toBe("cc-by-sa");
  });

  it("names CC BY and CC BY-SA and leaves CC0 unlabeled", () => {
    expect(photoLicenseName("cc-by")).toBe("CC BY");
    expect(photoLicenseName("cc-by-sa")).toBe("CC BY-SA");
    expect(photoLicenseName("cc0")).toBeNull();
    expect(photoLicenseName("own")).toBeNull();
    expect(photoLicenseName("copyright")).toBeNull();
    const i18n = readFileSync(join(root, "src/app/i18n.ts"), "utf8");
    expect(i18n).toContain('photoBy: "Photo: {author}"');
    expect(i18n).toContain('photoByLicense: "Photo: {author} · {license}"');
    expect(i18n).toContain('photoBy: "Foto: {author}"');
    expect(i18n).toContain('photoByLicense: "Foto: {author} · {license}"');
  });

  it("strips a leading or trailing asterisk", () => {
    expect(photoKey("*1997")).toBe("1997");
    expect(photoKey("432*")).toBe("432");
    expect(photoKey("  *2202* ")).toBe("2202");
    const files = {
      "../../vehicles/1997.jpeg": "/1997.jpeg",
      "../../vehicles/432.webp": "/432.webp",
    };
    const catalog = { "1997": own(), "432": { ...own(), license: "cc-by" as const } };
    expect(lookupPhoto("*1997", files, catalog)?.image).toBe("/1997.jpeg");
    expect(lookupPhoto("432*", files, catalog)?.image).toBe("/432.webp");
  });

  it("prefers webp, then jpeg, then jpg", () => {
    const catalog = { "10": own() };
    const all = {
      "../../vehicles/10.jpg": "/10.jpg",
      "../../vehicles/10.jpeg": "/10.jpeg",
      "../../vehicles/10.webp": "/10.webp",
    };
    expect(lookupPhoto("10", all, catalog)?.image).toBe("/10.webp");
    const noWebp = {
      "../../vehicles/10.jpg": "/10.jpg",
      "../../vehicles/10.jpeg": "/10.jpeg",
    };
    expect(lookupPhoto("10", noWebp, catalog)?.image).toBe("/10.jpeg");
    expect(lookupPhoto("10", { "../../vehicles/10.jpg": "/10.jpg" }, catalog)?.image).toBe("/10.jpg");
  });

  it("uses the named file when it is present", () => {
    const files = {
      "../../vehicles/10.webp": "/10.webp",
      "../../vehicles/10.jpeg": "/10.jpeg",
    };
    expect(lookupPhoto("10", files, { "10": own("10.jpeg") })?.image).toBe("/10.jpeg");
  });

  it("returns a credit without an image when no file matches", () => {
    const photo = lookupPhoto("10", {}, { "10": own() });
    expect(photo).toEqual({ author: "Ada", source: "https://example.com/photo", license: "own" });
  });

  it("returns null when the fleet number is not in the catalog", () => {
    expect(lookupPhoto("9999", { "../../vehicles/9999.webp": "/9999.webp" })).toBeNull();
  });

  it("does not keep the old copyright-only 2202 credit", () => {
    expect(CATALOG["2202"]?.source ?? "").not.toContain("transphoto.org");
    expect(CATALOG["2202"]?.license).not.toBe("copyright");
    for (const [key, entry] of Object.entries(CATALOG)) {
      expect(key).toMatch(/^(?:\d{2,4}|E\d{2})$/);
      expect(entry.author.length).toBeGreaterThan(0);
      expect(entry.source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(["cc0", "cc-by", "cc-by-sa", "own"]).toContain(entry.license);
      if (entry.license !== "own") {
        const hit = ["webp", "jpeg", "jpg"].some((ext) => existsSync(join(root, "vehicles", `${key}.${ext}`)));
        expect(hit, key).toBe(true);
      }
    }
  });
});
