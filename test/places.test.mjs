import assert from "node:assert/strict";
import { test } from "node:test";
import { createPlaceHandler } from "../lib/places.mjs";
import { containsPoint } from "../public/map-geometry.mjs";

const place = (lon, lat) => ({ geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { name: "Monumen Nasional", district: "Gambir", city: "Jakarta" } });

test("place search keeps named results inside Jabodetabek and rejects short queries", async () => {
  let calls = 0;
  const search = createPlaceHandler({ fetchData: async (url) => {
    calls += 1;
    assert.equal(url.searchParams.get("q"), "Monumen Nasional");
    return Response.json({ features: [place(106.83, -6.17), place(106.83, -6.17), place(110, -6.17)] });
  } });
  assert.equal((await search(new URL("http://localhost/?q=Mo"))).status, 400);
  const response = await search(new URL("http://localhost/?q=Monumen%20Nasional"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { results: [{ name: "Monumen Nasional", address: "Gambir, Jakarta", lon: 106.83, lat: -6.17 }] });
  assert.equal(calls, 1);
});

test("a pin matches a monitored polygon only when it falls inside its boundary", () => {
  const polygon = { type: "Polygon", coordinates: [
    [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]],
    [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]],
  ] };
  assert.equal(containsPoint(polygon, 3, 2), true);
  assert.equal(containsPoint(polygon, 1.5, 1.5), false);
  assert.equal(containsPoint({ type: "MultiPolygon", coordinates: [polygon.coordinates] }, 0.5, 0.5), true);
  assert.equal(containsPoint(polygon, 5, 3), false);
});
