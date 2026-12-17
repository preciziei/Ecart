import { describe, expect, it } from "vitest";
import { CATALOG, lookupPhoto, photoKey, type PhotoEntry } from "../../src/app/photos";

const own = (file?: string): PhotoEntry => ({
  author: "Ada",
  source: "https://example.com/photo",
  license: "own",
  file,
});

describe("photo lookup", () => {
  it("credits 2202 without an image, even when a file exists", () => {
    const photo = lookupPhoto("2202", { "../../vehicles/2202.webp": "/vehicles/2202.webp" });
    expect(photo).toEqual({
      author: "sofspotter",
      source: "https://transphoto.org/photo/2264769/",
      license: "copyright",
    });
    expect(photo?.image).toBeUndefined();
    expect(CATALOG["2202"]?.license).toBe("copyright");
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
});
