export function photoKey(label: string): string;
export function fleetFromLabels(labels: readonly string[]): Map<string, string>;
export function cleanAuthor(artist: string, credit: string): string;
export function classifyLicense(
  shortName: string,
  licenseUrl: string,
):
  | { ok: true; catalog: "cc0" | "cc-by" | "cc-by-sa"; rank: number; label: string }
  | { ok: false; reason: string };
export function matchFleet(
  file: { title: string; description?: string; objectName?: string; categories?: string[] },
  fleet: Map<string, string>,
): { numbers: string[]; ambiguous: boolean };
export function wikiFileUrl(title: string): string;
export function parseCatalog(
  src: string,
): Record<string, { author: string; source: string; license: string; file?: string }>;
export function formatCatalog(
  entries: Record<string, { author: string; source: string; license: string; file?: string }>,
): string;
export function replaceCatalog(
  src: string,
  entries: Record<string, { author: string; source: string; license: string; file?: string }>,
): string;
export function mergeCatalog(
  existing: Record<string, { author: string; source: string; license: string; file?: string }>,
  updates: { key: string; author: string; source: string; license: string }[],
  onDisk: Set<string>,
): Record<string, { author: string; source: string; license: string; file?: string }>;
