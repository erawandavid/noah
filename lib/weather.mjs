import { areas, estimateRisk, upstream } from "../public/risk.mjs";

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
  const rss = await response.text();
  if (!/<rss\s/.test(rss)) throw new Error("Unexpected alert feed");
  return { rss };
}

export function createWeatherHandlers({ fetchData = fetch, clock = Date.now } = {}) {
  const loadForecast = recentResult((now) => requestForecast(fetchData, now), clock, 15 * 60 * 1000);
  const loadAlerts = recentResult(() => requestAlerts(fetchData), clock, 5 * 60 * 1000);

  return {
    async forecast() {
      try {
        return Response.json(await loadForecast());
      } catch {
        return Response.json({ error: "Data prakiraan belum tersedia." }, { status: 503 });
      }
    },
    async alerts() {
      try {
        return Response.json(await loadAlerts());
      } catch {
        return Response.json({ error: "Umpan BMKG belum tersedia." }, { status: 503 });
      }
    },
  };
}
