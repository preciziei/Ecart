import { App } from "@capacitor/app";
import { create } from "zustand";
import { isNative, REPO } from "../platform";
import { useStore } from "../store";
import { EcartNative } from "./bridge";

export type UpdateStatus = "idle" | "checking" | "uptodate" | "available" | "downloading" | "ready" | "installing" | "error";

export interface Release {
  build: number;
  tag: string;
  notes: string;
  url: string;
}

interface UpdateState {
  status: UpdateStatus;
  percent: number;
  latest: Release | null;
  /** Installed versionName and build (versionCode); null on the web. */
  installed: { version: string; build: number } | null;
  /** Set when installing needs the user to allow "install unknown apps" first. */
  needsPermission: boolean;
}

export const useUpdate = create<UpdateState>(() => ({
  status: "idle",
  percent: 0,
  latest: null,
  installed: null,
  needsPermission: false,
}));

const set = useUpdate.setState;
const CHECK_EVERY_MS = 30 * 60 * 1000;
let lastCheck = 0;
let downloadedBuild = 0;
let busy = false;

/** Release tags look like v0.1.N, where N is the CI run number and the APK's versionCode. */
export function parseBuild(tag: string): number {
  const m = /^v?\d+\.\d+\.(\d+)$/.exec(tag.trim());
  return m ? Number(m[1]) : 0;
}

async function download(rel: Release): Promise<void> {
  set({ status: "downloading", percent: 0 });
  const sub = await EcartNative.addListener("downloadProgress", (e) => set({ percent: e.percent }));
  try {
    await EcartNative.downloadApk({ url: rel.url });
    downloadedBuild = rel.build;
    set({ status: "ready", percent: 100 });
  } finally {
    void sub.remove();
  }
}

/** Checks GitHub for a newer build. Throttled to every 30 minutes unless `force`. */
export async function checkForUpdate(force = false): Promise<void> {
  if (!isNative || busy) return;
  if (!force && Date.now() - lastCheck < CHECK_EVERY_MS) return;
  busy = true;
  lastCheck = Date.now();
  set({ status: "checking" });
  try {
    const info = await App.getInfo();
    const installed = { version: info.version, build: Number(info.build) || 0 };
    set({ installed });
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      tag_name: string;
      body?: string;
      assets?: { name: string; browser_download_url: string }[];
    };
    const asset = json.assets?.find((a) => a.name === "ecart.apk");
    const rel: Release = {
      build: parseBuild(json.tag_name),
      tag: json.tag_name,
      notes: (json.body ?? "").trim(),
      url: asset?.browser_download_url ?? "",
    };
    set({ latest: rel });
    if (!asset || rel.build <= installed.build) {
      set({ status: "uptodate" });
      return;
    }
    if (downloadedBuild === rel.build) {
      set({ status: "ready" });
      return;
    }
    set({ status: "available" });
    if (useStore.getState().autoInstall) await download(rel);
  } catch {
    set({ status: "error" });
  } finally {
    busy = false;
  }
}

/** Installs the update: downloads it first if that has not happened yet. */
export async function installUpdate(): Promise<void> {
  const { latest } = useUpdate.getState();
  if (!isNative || !latest) return;
  set({ needsPermission: false });
  try {
    if (downloadedBuild !== latest.build) await download(latest);
    set({ status: "installing" });
    await EcartNative.installApk();
  } catch (e) {
    const msg = String((e as { message?: string })?.message ?? e);
    if (msg.includes("needs_permission")) set({ status: "ready", needsPermission: true });
    else set({ status: "error" });
  }
}

let started = false;
/** Check on launch and every time the app returns to the foreground. */
export function startUpdater(): void {
  if (!isNative || started) return;
  started = true;
  void checkForUpdate();
  void App.addListener("resume", () => void checkForUpdate());
}
