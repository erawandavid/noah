function ringContains(ring, lon, lat) {
  let inside = false;
  for (let i = 0, previous = ring.length - 1; i < ring.length; previous = i++) {
    const [x, y] = ring[i];
    const [px, py] = ring[previous];
    if ((y > lat) !== (py > lat) && lon < (px - x) * (lat - y) / (py - y) + x) inside = !inside;
  }
  return inside;
}

export function containsPoint(geometry, lon, lat) {
  if (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") return false;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(([boundary, ...holes]) => ringContains(boundary, lon, lat)
    && !holes.some((ring) => ringContains(ring, lon, lat)));
}
