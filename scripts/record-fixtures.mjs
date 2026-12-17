#!/usr/bin/env node
// Records raw Tranzy responses into test/fixtures/tranzy/ so tests can run against real Iasi data.
//   TRANZY_API_KEY=xxx node scripts/record-fixtures.mjs
// It also prints what the speed field looks like, which settles the m/s vs km/h question.
import { mkdir, writeFile } from "node:fs/promises";

const key = process.env.TRANZY_API_KEY;
if (!key) {
  console.error("Set TRANZY_API_KEY first.");
  process.exit(1);
}
const agency = process.env.TRANZY_AGENCY_ID ?? "1";
const base = "https://api.tranzy.ai/v1/opendata";
const dir = new URL("../test/fixtures/tranzy/", import.meta.url);
await mkdir(dir, { recursive: true });

const get = async (path, headers = {}) => {
  const res = await fetch(base + path, { headers: { "X-API-KEY": key, Accept: "application/json", ...headers } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};

const agencies = await get("/agency");
console.log("agencies:", agencies.map((a) => `${a.agency_id}=${a.agency_name}`).join(", "));
await writeFile(new URL("agency.json", dir), JSON.stringify(agencies, null, 1));

for (const name of ["routes", "stops", "trips", "stop_times", "shapes", "vehicles"]) {
  const t0 = Date.now();
  const rows = await get(`/${name}`, { "X-Agency-Id": agency });
  await writeFile(new URL(`${name}.json`, dir), JSON.stringify(rows));
  console.log(`${name}: ${rows.length} rows in ${Date.now() - t0} ms`);
  if (name === "vehicles") {
    // Tests need the recording time; file mtimes are lost on git checkout.
    await writeFile(new URL("recorded-at.json", dir), JSON.stringify({ "vehicles.json": Date.now() }) + "\n");
    console.log("sample vehicle:", rows[0]);
    const moving = rows.map((v) => v.speed).filter((s) => s > 0);
    console.log("max reported speed:", Math.max(...moving), "(over ~25 suggests km/h, under ~20 suggests m/s)");
  }
}
