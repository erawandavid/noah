import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";
import { areas, estimateRisk, upstream } from "./public/risk.mjs";

const publicDir = new URL("./public/", import.meta.url);
const leafletDir = new URL("./node_modules/leaflet/dist/", import.meta.url);
const cacheDuration = 15 * 60 * 1000;
const mime = { ".html": "text/html", ".css": "text/css", ".mjs": "text/javascript",
  ".js": "text/javascript", ".json": "application/json", ".geojson": "application/geo+json",
  ".png": "image/png", ".svg": "image/svg+xml" };

export function summarizeRain(series, startEpoch, hours = 24) {
  const start = series?.time?.indexOf(startEpoch);
  if (!Number.isInteger(start) || start < 0) return null;
  const amounts = series.precipitation?.slice(start, start + hours) ?? [];
  if (amounts.length !== hours || amounts.some((amount) => !Number.isFinite(amount) || amount < 0)) return null;
  if (amounts.some((_, index) => series.time[start + index] !== startEpoch + index * 3600)) return null;
  return Math.round(amounts.reduce((sum, amount) => sum + amount, 0) * 10) / 10;
}

async function requestForecast(fetchData, now) {
  const entries = Object.entries(areas);
  const locations = [...entries.map(([, area]) => area), upstream];
  const params = new URLSearchParams({
    latitude: locations.map(({ lat }) => lat).join(","),
    longitude: locations.map(({ lon }) => lon).join(","),
    hourly: "precipitation", timezone: "GMT", timeformat: "unixtime", forecast_hours: "26",
    models: "ecmwf_ifs025",
  });
  const response = await fetchData(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error(`Forecast status ${response.status}`);
  const points = await response.json();
  if (!Array.isArray(points) || points.length !== locations.length) throw new Error("Unexpected forecast data");

  const start = Math.floor(now / 3_600_000) * 3600 + 3600;
  const upstreamMm = summarizeRain(points.at(-1)?.hourly, start);
  const regions = Object.fromEntries(entries.map(([id], index) => {
    const localMm = summarizeRain(points[index]?.hourly, start);
    return [id, { localMm, ...estimateRisk(localMm, upstreamMm) }];
  }));
  if (upstreamMm === null || Object.values(regions).every(({ localMm }) => localMm === null)) {
    throw new Error("Incomplete forecast window");
  }
  const localGridCount = new Set(points.slice(0, -1).map(({ latitude, longitude }) => `${latitude},${longitude}`)).size;
  return {
    retrievedAt: new Date(now).toISOString(), startAt: new Date((start - 3600) * 1000).toISOString(),
    endAt: new Date((start + 23 * 3600) * 1000).toISOString(), upstreamMm, localGridCount, regions,
  };
}

function recentResult(request, clock, duration) {
  let cached;
  let cachedAt;
  let pending;
  return function load() {
    const now = clock();
    if (cached && now - cachedAt < duration) return Promise.resolve(cached);
    pending ??= request(now)
      .then((result) => { cached = result; cachedAt = now; return result; })
      .finally(() => { pending = undefined; });
    return pending;
  };
}

async function requestAlerts(fetchData) {
  const response = await fetchData("https://www.bmkg.go.id/alerts/nowcast/id", {
    signal: AbortSignal.timeout(5500),
  });
  if (!response.ok) throw new Error(`Alerts status ${response.status}`);
  const xml = await response.text();
  if (!/<rss\s/.test(xml)) throw new Error("Unexpected alert feed");
  return xml;
}

export function createNoahServer({ fetchData = fetch, clock = Date.now } = {}) {
  const loadForecast = recentResult((now) => requestForecast(fetchData, now), clock, cacheDuration);
  const loadAlerts = recentResult(() => requestAlerts(fetchData), clock, 5 * 60 * 1000);

  return createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const send = (status, body, contentType = "text/plain") => {
      response.writeHead(status, { "Content-Type": contentType, "X-Content-Type-Options": "nosniff" });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    if (!["GET", "HEAD"].includes(request.method)) { send(405, "Metode tidak didukung."); return; }
    if (pathname === "/api/forecast") {
      try {
        send(200, JSON.stringify(await loadForecast()), "application/json");
      } catch {
        send(503, JSON.stringify({ error: "Data prakiraan belum tersedia." }), "application/json");
      }
      return;
    }
    if (pathname === "/api/weather-alerts") {
      try {
        send(200, JSON.stringify({ rss: await loadAlerts() }), "application/json");
      } catch {
        send(503, JSON.stringify({ error: "Umpan BMKG belum tersedia." }), "application/json");
      }
      return;
    }
    if (pathname === "/favicon.ico") { send(204); return; }

    const asset = pathname === "/" ? "index.html" : pathname.slice(1);
    if (!/^[a-zA-Z0-9_./-]+$/.test(asset) || asset.split("/").some((entry) => entry.startsWith("."))) {
      send(404, "Halaman tidak ditemukan.");
      return;
    }
    const vendor = asset.startsWith("leaflet/");
    try {
      const body = await readFile(new URL(vendor ? asset.slice(8) : asset, vendor ? leafletDir : publicDir));
      send(200, body, mime[extname(asset)] ?? "application/octet-stream");
    } catch {
      send(404, "Halaman tidak ditemukan.");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8780);
  const host = process.env.HOST ?? "127.0.0.1";
  createNoahServer().listen(port, host, () => console.log(`Noah berjalan di http://${host}:${port}`));
}
