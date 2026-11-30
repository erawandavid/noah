import { cp, mkdir } from "node:fs/promises";

const leaflet = new URL("../node_modules/leaflet/", import.meta.url);
const destination = new URL("../public/leaflet/", import.meta.url);
await mkdir(destination, { recursive: true });

await Promise.all(["leaflet.js", "leaflet.js.map", "leaflet.css", "images"].map((asset) =>
  cp(new URL(`dist/${asset}`, leaflet), new URL(asset, destination), { recursive: true })
));
await cp(new URL("LICENSE", leaflet), new URL("LICENSE", destination));
