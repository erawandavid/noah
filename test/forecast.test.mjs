import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { estimateRisk } from "../public/risk.mjs";
import { createNoahServer } from "../server.mjs";
import { summarizeRain } from "../lib/weather.mjs";

const now = Date.parse("2025-03-01T02:30:00Z");
const first = Date.parse("2025-03-01T02:00:00Z") / 1000;
const hours = Array.from({ length: 26 }, (_, index) => first + index * 3600);
const forecastPoint = (rain) => ({ latitude: -6.25, longitude: 106.75, hourly: {
  time: hours, precipitation: hours.map((_, index) => index === 0 ? 99 : rain),
} });

test("rule includes upstream rainfall and keeps missing data unknown", () => {
  assert.equal(estimateRisk(58, 84).level, "high");
  assert.equal(estimateRisk(10, 84).level, "medium");
  assert.equal(estimateRisk(10, 14).level, "low");
  assert.equal(estimateRisk(null, 84).level, "unknown");
});

test("rain totals use the next 24 complete intervals", () => {
  const { hourly } = forecastPoint(2);
  assert.equal(summarizeRain(hourly, first + 3600), 48);
  assert.equal(summarizeRain(hourly, first + 4 * 3600), null);
  hourly.precipitation[8] = null;
  assert.equal(summarizeRain(hourly, first + 3600), null);
});

test("forecast API serves a shared snapshot and passes through weather alerts", async (context) => {
  let requests = 0;
  const server = createNoahServer({ clock: () => now, fetchData: async (url) => {
    requests += 1;
    if (url.includes("bmkg.go.id")) return new Response('<rss version="2.0"><channel/></rss>');
    return Response.json([forecastPoint(1), forecastPoint(2), forecastPoint(3), forecastPoint(1), forecastPoint(3)]);
  } });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => server.close());
  const root = `http://127.0.0.1:${server.address().port}`;
  const snapshots = await Promise.all([fetch(`${root}/api/forecast`), fetch(`${root}/api/forecast`)]);
  const data = await snapshots[0].json();
  assert.equal(snapshots[0].status, 200);
  assert.deepEqual(data, await snapshots[1].json());
  assert.equal(data.regions.cawang.localMm, 72);
  assert.equal(data.regions.cawang.level, "high");
  assert.equal(data.localGridCount, 1);
  assert.equal(data.startAt, "2025-03-01T02:00:00.000Z");
  assert.equal(data.endAt, "2025-03-02T02:00:00.000Z");
  const alerts = await (await fetch(`${root}/api/weather-alerts`)).json();
  assert.match(alerts.rss, /<rss/);
  assert.equal(requests, 2);
});
