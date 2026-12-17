import { lookupPhoto, type PhotoCredit } from "./photos";

/** Images committed under vehicles/, named by fleet number (2202.webp). */
const files = import.meta.glob<string>("../../vehicles/*.{webp,jpeg,jpg,WEBP,JPEG,JPG}", {
  eager: true,
  query: "?url",
  import: "default",
});

export function photoFor(label: string): PhotoCredit | null {
  return lookupPhoto(label, files);
}
