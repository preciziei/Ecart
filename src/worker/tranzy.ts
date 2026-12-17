import { z } from "zod";
import { mockTranzy } from "./mock";

export const TRANZY_BASE = "https://api.tranzy.ai/v1/opendata";

const id = z.union([z.string(), z.number()]).transform(String);
const num = z
  .union([z.number(), z.string()])
  .transform((v) => (typeof v === "number" ? v : Number(v)))
  .refine((v) => Number.isFinite(v));
const optNum = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => (v == null || v === "" ? null : Number(v)))
  .transform((v) => (v != null && Number.isFinite(v) ? v : null));
const optStr = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v) => (v == null ? "" : String(v)));
/**
 * Tranzy sends accessibility as enum strings (WHEELCHAIR_ACCESSIBLE, BIKE_INACCESSIBLE),
 * but booleans and 0/1 have been seen too. Anything with "INACCESSIBLE" or "NOT" is false.
 */
const flag = z
  .union([z.boolean(), z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v === 1;
    if (typeof v !== "string") return false;
    const s = v.trim().toUpperCase();
    if (s.includes("INACCESSIBLE") || s.includes("NOT_") || s === "NO_INFO") return false;
    return s === "1" || s === "TRUE" || s.endsWith("ACCESSIBLE");
  });

export const RouteRow = z.object({
  route_id: id,
  route_short_name: optStr,
  route_long_name: optStr,
  route_color: optStr,
  route_type: optNum,
});
export const StopRow = z.object({
  stop_id: id,
  stop_name: optStr,
  stop_lat: num,
  stop_lon: num,
});
export const TripRow = z.object({
  route_id: id,
  trip_id: id,
  trip_headsign: optStr,
  direction_id: optNum,
  shape_id: optStr,
});
export const StopTimeRow = z.object({
  trip_id: id,
  stop_id: id,
  stop_sequence: num,
});
export const ShapeRow = z.object({
  shape_id: id,
  shape_pt_lat: num,
  shape_pt_lon: num,
  shape_pt_sequence: num,
});
export const VehicleRow = z.object({
  id: id,
  label: optStr,
  // Inactive vehicles report null coordinates.
  latitude: optNum,
  longitude: optNum,
  timestamp: optStr,
  speed: optNum,
  route_id: optStr,
  trip_id: optStr,
  wheelchair_accessible: flag,
  bike_accessible: flag,
});

export type RouteRow = z.infer<typeof RouteRow>;
export type StopRow = z.infer<typeof StopRow>;
export type TripRow = z.infer<typeof TripRow>;
export type StopTimeRow = z.infer<typeof StopTimeRow>;
export type ShapeRow = z.infer<typeof ShapeRow>;
export type VehicleRow = z.infer<typeof VehicleRow>;

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Max share of rows that may fail validation before the whole response is rejected. */
const MAX_BAD_RATIO = 0.2;

export function parseRows<T>(schema: z.ZodType<T>, rows: unknown, name: string): T[] {
  if (!Array.isArray(rows)) throw new UpstreamError(`${name}: expected an array`);
  const out: T[] = [];
  let bad = 0;
  let firstIssue = "";
  for (const row of rows) {
    const r = schema.safeParse(row);
    if (r.success) out.push(r.data);
    else {
      bad++;
      if (!firstIssue) firstIssue = r.error.issues[0]?.message ?? "invalid";
    }
  }
  if (rows.length > 0 && bad / rows.length > MAX_BAD_RATIO) {
    throw new UpstreamError(`${name}: ${bad}/${rows.length} rows failed validation (${firstIssue})`);
  }
  if (bad > 0) console.warn(JSON.stringify({ msg: "tranzy.rows_dropped", name, bad, total: rows.length }));
  return out;
}

export interface TranzyEnv {
  TRANZY_API_KEY?: string;
  TRANZY_AGENCY_ID?: string;
  ALLOW_MOCK?: string;
}

export function usesMock(env: TranzyEnv): boolean {
  return !env.TRANZY_API_KEY && env.ALLOW_MOCK === "1";
}

async function getJson(env: TranzyEnv, path: string): Promise<unknown> {
  if (usesMock(env)) return mockTranzy(path);
  if (!env.TRANZY_API_KEY) throw new UpstreamError("TRANZY_API_KEY is not configured");
  const res = await fetch(`${TRANZY_BASE}${path}`, {
    headers: {
      "X-API-KEY": env.TRANZY_API_KEY,
      "X-Agency-Id": env.TRANZY_AGENCY_ID || "1",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new UpstreamError(`${path}: HTTP ${res.status}`, res.status);
  return res.json();
}

export const fetchRoutes = async (env: TranzyEnv) => parseRows(RouteRow, await getJson(env, "/routes"), "routes");
export const fetchStops = async (env: TranzyEnv) => parseRows(StopRow, await getJson(env, "/stops"), "stops");
export const fetchTrips = async (env: TranzyEnv) => parseRows(TripRow, await getJson(env, "/trips"), "trips");
export const fetchStopTimes = async (env: TranzyEnv) =>
  parseRows(StopTimeRow, await getJson(env, "/stop_times"), "stop_times");
export const fetchShapes = async (env: TranzyEnv) => parseRows(ShapeRow, await getJson(env, "/shapes"), "shapes");
export type LocatedVehicle = Omit<VehicleRow, "latitude" | "longitude"> & { latitude: number; longitude: number };

/** Vehicles that currently report a position. */
export async function fetchVehicles(env: TranzyEnv): Promise<LocatedVehicle[]> {
  const rows = parseRows(VehicleRow, await getJson(env, "/vehicles"), "vehicles");
  return rows.filter((v): v is LocatedVehicle => v.latitude !== null && v.longitude !== null);
}
