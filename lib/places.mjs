const bounds = [106.50, -6.75, 107.30, -5.90];

function readPlace(feature) {
  const { geometry, properties } = feature ?? {};
  const coordinates = geometry?.coordinates;
  if (geometry?.type !== "Point" || !Array.isArray(coordinates) || !properties) return null;
  const [lon, lat] = coordinates;
  const [west, south, east, north] = bounds;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lon < west || lon > east || lat < south || lat > north) return null;
  if (typeof properties.name !== "string" || !properties.name.trim()) return null;
  const address = [...new Set([properties.street, properties.district, properties.city ?? properties.county]
    .filter((value) => typeof value === "string" && value.trim()))].join(", ");

  return { name: properties.name.slice(0, 160), address: address.slice(0, 200), lat, lon };
}

export function createPlaceHandler({ fetchData = fetch } = {}) {
  return async function places(url) {
    const query = url.searchParams.get("q")?.trim().replace(/\s+/g, " ") ?? "";
    if (query.length < 3 || query.length > 80 || !/\p{L}/u.test(query)) {
      return Response.json({ error: "Masukkan nama tempat sepanjang 3–80 karakter." }, { status: 400 });
    }

    const endpoint = new URL("https://photon.komoot.io/api/");
    endpoint.search = new URLSearchParams({ q: query, limit: "7", bbox: bounds.join(",") });
    try {
      const response = await fetchData(endpoint, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(`Photon status ${response.status}`);
      const { features } = await response.json();
      const seen = new Set();
      const results = features.map(readPlace).filter((place) => {
        if (!place) return false;
        const key = `${place.name.toLowerCase()}|${place.lat.toFixed(4)}|${place.lon.toFixed(4)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return Response.json({ results }, { headers: { "Cache-Control": "private, max-age=300" } });
    } catch {
      return Response.json({ error: "Pencarian tempat sementara belum tersedia." }, { status: 503 });
    }
  };
}
