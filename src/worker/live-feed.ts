import { DurableObject } from "cloudflare:workers";
import { SpeedModel, type SpeedModelJson } from "../shared/eta";
import { arrivalsForStop } from "../shared/arrivals";
import { Tracker, type RuntimePattern } from "../shared/tracker";
import type { ArrivalInfo, LiveSnapshot, StaticBundle } from "../shared/types";
import { buildStatic, patternPath } from "./build-static";
import {
  fetchRoutes,
  fetchShapes,
  fetchStops,
  fetchStopTimes,
  fetchTrips,
  fetchVehicles,
  usesMock,
} from "./tranzy";

/** Poll upstream this often while someone is watching. */
const POLL_MS = 15_000;
/** Stop polling when no client has asked for data for this long. */
const IDLE_MS = 5 * 60_000;
/** A snapshot older than this is refreshed on demand, even if the alarm is late. */
const MAX_SNAPSHOT_AGE_MS = 40_000;
const MODEL_SAVE_MS = 5 * 60_000;
/** Durable Object storage rows are limited to 2 MB; stay well below it. */
const CHUNK = 400_000;

export interface LiveResponse {
  etag: string;
  body: string;
  at: number;
}

export interface StaticResponse {
  version: string;
  body: string;
}

export interface HealthInfo {
  ok: boolean;
  mock: boolean;
  bundle: string | null;
  patterns: number;
  vehicles: number;
  snapshotAgeS: number | null;
  stale: boolean;
  failures: number;
  speedUnit: string;
  skewMs: number;
  modelSize: number;
  lastError: string | null;
}

const log = (msg: string, extra: Record<string, unknown> = {}) => console.log(JSON.stringify({ msg, ...extra }));

export class LiveFeed extends DurableObject<Env> {
  private bundle: StaticBundle | null = null;
  private bundleJson = "";
  private tracker: Tracker | null = null;
  private model = new SpeedModel();
  private snapshot: LiveSnapshot | null = null;
  private snapshotJson = "";
  private etag = "";
  private lastClient = 0;
  private failures = 0;
  private lastError: string | null = null;
  private lastModelSave = 0;
  private polling: Promise<void> | null = null;
  private refreshing: Promise<void> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(() => this.load());
  }

  /* ---------- storage helpers ---------- */

  private async readBlob(name: string): Promise<string | null> {
    const n = await this.ctx.storage.get<number>(`${name}:n`);
    if (!n) return null;
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      const part = await this.ctx.storage.get<string>(`${name}:${i}`);
      if (part === undefined) return null;
      parts.push(part);
    }
    return parts.join("");
  }

  private async writeBlob(name: string, data: string): Promise<void> {
    const old = (await this.ctx.storage.get<number>(`${name}:n`)) ?? 0;
    const chunks = Math.max(1, Math.ceil(data.length / CHUNK));
    for (let i = 0; i < chunks; i++) await this.ctx.storage.put(`${name}:${i}`, data.slice(i * CHUNK, (i + 1) * CHUNK));
    await this.ctx.storage.put(`${name}:n`, chunks);
    for (let i = chunks; i < old; i++) await this.ctx.storage.delete(`${name}:${i}`);
  }

  private async load(): Promise<void> {
    try {
      const [bundleJson, tripsJson, modelJson] = await Promise.all([
        this.readBlob("bundle"),
        this.readBlob("trips"),
        this.readBlob("model"),
      ]);
      if (modelJson) this.model = SpeedModel.fromJSON(JSON.parse(modelJson) as SpeedModelJson);
      if (bundleJson && tripsJson) {
        this.activate(JSON.parse(bundleJson) as StaticBundle, bundleJson, JSON.parse(tripsJson));
      }
    } catch (err) {
      log("liveFeed.load_failed", { error: String(err) });
    }
  }

  private activate(bundle: StaticBundle, bundleJson: string, tripPattern: Record<string, number>) {
    const patterns: RuntimePattern[] = bundle.patterns.map((p) => ({ ...p, path: patternPath(p) }));
    const raw = String(this.env.TRANZY_SPEED_UNIT);
    const unit = raw === "kmh" || raw === "ms" ? raw : "auto";
    this.bundle = bundle;
    this.bundleJson = bundleJson;
    const tsRaw = String(this.env.TRANZY_TS_MODE);
    const tsMode = tsRaw === "utc" || tsRaw === "local" ? tsRaw : "auto";
    this.tracker = new Tracker(patterns, tripPattern, this.model, unit, tsMode);
    this.snapshot = null;
    this.snapshotJson = "";
  }

  /* ---------- static data ---------- */

  async refreshStatic(force = false): Promise<{ version: string; changed: boolean }> {
    if (!this.refreshing) {
      this.refreshing = this.doRefreshStatic(force).finally(() => {
        this.refreshing = null;
      });
    }
    await this.refreshing;
    return { version: this.bundle?.version ?? "", changed: true };
  }

  private async doRefreshStatic(force: boolean): Promise<void> {
    const t0 = Date.now();
    const env = this.env;
    const [routes, stops, trips, stopTimes, shapes] = await Promise.all([
      fetchRoutes(env),
      fetchStops(env),
      fetchTrips(env),
      fetchStopTimes(env),
      fetchShapes(env),
    ]);
    const built = buildStatic({ routes, stops, trips, stopTimes, shapes });
    if (built.bundle.patterns.length === 0) throw new Error("static refresh produced no patterns");
    if (!force && this.bundle?.version === built.bundle.version) {
      log("static.unchanged", { version: built.bundle.version });
      return;
    }
    const bundleJson = JSON.stringify(built.bundle);
    await this.writeBlob("bundle", bundleJson);
    await this.writeBlob("trips", JSON.stringify(built.tripPattern));
    this.activate(built.bundle, bundleJson, built.tripPattern);
    log("static.refreshed", {
      version: built.bundle.version,
      routes: built.bundle.routes.length,
      stops: built.bundle.stops.length,
      patterns: built.bundle.patterns.length,
      bytes: bundleJson.length,
      ms: Date.now() - t0,
    });
  }

  private async ensureStatic(): Promise<void> {
    if (!this.bundle) await this.refreshStatic();
  }

  async staticBundle(): Promise<StaticResponse> {
    await this.ensureStatic();
    return { version: this.bundle!.version, body: this.bundleJson };
  }

  /* ---------- live data ---------- */

  async live(): Promise<LiveResponse> {
    this.lastClient = Date.now();
    await this.ensureStatic();
    const age = this.snapshot ? Date.now() - this.snapshot.at : Infinity;
    if (!this.snapshot || age > MAX_SNAPSHOT_AGE_MS) await this.poll();
    if (!this.snapshot) throw new Error(this.lastError ?? "no live data yet");
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + POLL_MS);
    return { etag: this.etag, body: this.snapshotJson, at: this.snapshot.at };
  }

  async arrivals(stopId: string): Promise<{ stopId: string; at: number; arrivals: ArrivalInfo[] }> {
    const res = await this.live();
    const snap = JSON.parse(res.body) as LiveSnapshot;
    return {
      stopId,
      at: snap.at,
      arrivals: arrivalsForStop(stopId, snap.vehicles, this.bundle!.patterns, Date.now()).slice(0, 20),
    };
  }

  async alarm(): Promise<void> {
    if (Date.now() - this.lastClient > IDLE_MS) {
      await this.saveModel();
      log("poller.idle_stop");
      return;
    }
    await this.poll();
    const backoff = Math.min(POLL_MS * 2 ** Math.min(this.failures, 3), 120_000);
    await this.ctx.storage.setAlarm(Date.now() + (this.failures ? backoff : POLL_MS));
  }

  private poll(): Promise<void> {
    if (!this.polling) {
      this.polling = this.doPoll().finally(() => {
        this.polling = null;
      });
    }
    return this.polling;
  }

  private async doPoll(): Promise<void> {
    const tracker = this.tracker;
    if (!tracker || !this.bundle) return;
    const t0 = Date.now();
    try {
      const rows = await fetchVehicles(this.env);
      const now = Date.now();
      const vehicles = tracker.process(rows, now);
      this.snapshot = { bundle: this.bundle.version, at: now, stale: false, vehicles };
      this.serialize();
      this.failures = 0;
      this.lastError = null;
      log("poll.ok", {
        ms: now - t0,
        upstream: rows.length,
        vehicles: vehicles.length,
        matched: vehicles.filter((v) => v.p >= 0).length,
        skewMs: tracker.skewMs,
        speedUnit: tracker.speedUnit,
        model: this.model.size,
      });
      if (now - this.lastModelSave > MODEL_SAVE_MS) await this.saveModel();
    } catch (err) {
      this.failures++;
      this.lastError = String(err);
      log("poll.failed", { error: this.lastError, failures: this.failures, ms: Date.now() - t0 });
      if (this.snapshot && !this.snapshot.stale) {
        this.snapshot = { ...this.snapshot, stale: true };
        this.serialize();
      }
    }
  }

  private serialize() {
    const s = this.snapshot!;
    this.snapshotJson = JSON.stringify(s);
    this.etag = `W/"${s.at.toString(36)}${s.stale ? "s" : ""}"`;
  }

  private async saveModel() {
    this.lastModelSave = Date.now();
    try {
      await this.writeBlob("model", JSON.stringify(this.model.toJSON()));
    } catch (err) {
      log("model.save_failed", { error: String(err) });
    }
  }

  async health(): Promise<HealthInfo> {
    return {
      ok: this.failures === 0,
      mock: usesMock(this.env),
      bundle: this.bundle?.version ?? null,
      patterns: this.bundle?.patterns.length ?? 0,
      vehicles: this.snapshot?.vehicles.length ?? 0,
      snapshotAgeS: this.snapshot ? Math.round((Date.now() - this.snapshot.at) / 1000) : null,
      stale: this.snapshot?.stale ?? false,
      failures: this.failures,
      speedUnit: this.tracker?.speedUnit ?? "kmh",
      skewMs: this.tracker?.skewMs ?? 0,
      modelSize: this.model.size,
      lastError: this.lastError,
    };
  }
}
