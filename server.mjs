import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";
import { createWeatherHandlers } from "./lib/weather.mjs";
import { createPlaceHandler } from "./lib/places.mjs";

const publicDir = new URL("./public/", import.meta.url);
const leafletDir = new URL("./node_modules/leaflet/dist/", import.meta.url);
const mime = { ".html": "text/html", ".css": "text/css", ".mjs": "text/javascript",
  ".js": "text/javascript", ".json": "application/json", ".geojson": "application/geo+json",
  ".png": "image/png", ".svg": "image/svg+xml" };

export function createNoahServer(options) {
  const weather = createWeatherHandlers(options);
  const apiRoutes = new Map([
    ["/api/forecast", weather.forecast],
    ["/api/weather-alerts", weather.alerts],
    ["/api/places", createPlaceHandler(options)],
  ]);

  return createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const { pathname } = url;
    const send = (status, body, contentType = "text/plain") => {
      response.writeHead(status, { "Content-Type": contentType, "X-Content-Type-Options": "nosniff" });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    if (!["GET", "HEAD"].includes(request.method)) { send(405, "Metode tidak didukung."); return; }
    const handler = apiRoutes.get(pathname);
    if (handler) {
      const result = await handler(url);
      response.writeHead(result.status, { ...Object.fromEntries(result.headers), "X-Content-Type-Options": "nosniff" });
      response.end(request.method === "HEAD" ? undefined : await result.text());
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
