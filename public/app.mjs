import { areas, estimateRisk, levels, observedLevel, scenarios } from "./risk.mjs";
import { setupLocationSearch } from "./location-search.mjs";
import { containsPoint } from "./map-geometry.mjs";
import { campuses } from "./campuses.mjs";

const id = (name) => document.getElementById(name);
const tabs = [...document.querySelectorAll("[data-mode]")];
const areaIds = Object.keys(areas);
const formatNumber = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" });
const dateTimeFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta",
});

const state = {
  mode: "scenario", area: "cawang", preset: "upstream", scenario: getScenario("upstream"),
  cases: [], caseDate: null, forecast: null, liveStatus: "idle", nearby: null, place: null,
};
const layers = new Map();
const nearbyLayers = new Map();
const areaButtons = new Map();
const nearbyStyle = { color: "#859ca9", weight: 1, fillOpacity: 0, opacity: .5 };
let map;
let placeMarker;

function focusLayer(layer) {
  if (map && layer) map.fitBounds(layer.getBounds(), { padding: [48, 44], maxZoom: 15, animate: false });
}

function getScenario(key) {
  const { localMm, upstreamMm } = scenarios[key];
  return { localMm: Object.fromEntries(areaIds.map((area, index) => [area, localMm[index]])), upstreamMm };
}

function labelFor(level) {
  if (state.mode !== "history") return levels[level].label;
  return { low: "Di bawah 50 cm", medium: "50–99 cm", high: "100 cm atau lebih", unknown: "Tanpa catatan" }[level];
}

function measurements() {
  if (state.mode === "live") return state.forecast?.regions ?? {};
  if (state.mode === "history") {
    return Object.fromEntries(Object.entries(activeCase()?.records ?? {}).map(([key, entry]) => [key, {
      ...entry, level: observedLevel(entry.depthCm),
    }]));
  }
  return Object.fromEntries(areaIds.map((area) => {
    const localMm = state.scenario.localMm[area];
    return [area, { localMm, ...estimateRisk(localMm, state.scenario.upstreamMm) }];
  }));
}

function activeCase() {
  return state.cases.find(({ date }) => date === state.caseDate);
}

function styleFor(level, selected) {
  const { color, fill } = levels[level];
  return { color: selected ? "#173961" : color, fillColor: fill, fillOpacity: selected ? 0.65 : 0.50,
    opacity: 1, weight: selected ? 3 : 2, dashArray: level === "unknown" ? "4 5" : "" };
}

function clearNearby() {
  if (!state.nearby) return;
  const layer = nearbyLayers.get(state.nearby.id);
  if (layer) {
    layer.setStyle(nearbyStyle);
    layer.unbindTooltip();
    layer.bringToBack();
  }
  state.nearby = null;
}

function clearPlace() {
  placeMarker?.remove();
  placeMarker = undefined;
  state.place = null;
}

function chooseArea(area, fromSearch = false) {
  clearNearby();
  clearPlace();
  if (!fromSearch) locationSearch.clear();
  state.area = area;
  render();
}

function choosePlace(location) {
  clearNearby();
  clearPlace();
  state.place = location;
  const { lat, lon, name } = location;
  const area = [...layers].find(([, layer]) => containsPoint(layer.feature.geometry, lon, lat))?.[0];
  if (area) state.area = area;
  else state.nearby = location;

  if (map) {
    const position = [lat, lon];
    map.setView(position, 16, { animate: false });
    placeMarker = L.circleMarker(position, { radius: 8, color: "#fff", weight: 3, fillColor: "#2156ba", fillOpacity: 1 });
    const label = document.createElement("span");
    label.textContent = name;
    placeMarker.bindTooltip(label, { permanent: true, direction: "top", offset: [0, -8], className: "area-tooltip is-selected" });
    placeMarker.addTo(map);
  }
  render();
}

function chooseLocation(location) {
  if (Number.isFinite(location.lat) && Number.isFinite(location.lon)) {
    choosePlace(location);
    return;
  }
  const layer = (location.monitored ? layers : nearbyLayers).get(location.id);
  if (location.monitored) {
    chooseArea(location.id, true);
  } else {
    clearNearby();
    clearPlace();
    state.nearby = location;
    layer.setStyle({ color: "#52616a", weight: 2, fillColor: "#aab7be", fillOpacity: .3, opacity: 1, dashArray: "4 4" });
    layer.bindTooltip(location.name, { direction: "center", permanent: true, className: "area-tooltip is-selected" });
    layer.bringToFront();
    render();
  }

  focusLayer(layer);
}

async function readJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response.json();
}

async function setupMap() {
  try {
    const boundaries = await readJson("/data/areas.geojson");
    map = L.map("map", { scrollWheelZoom: false, zoomControl: false, zoomSnap: .25, minZoom: 11, maxZoom: 17 });
    L.control.zoom({ position: "topright", zoomInTitle: "Perbesar peta", zoomOutTitle: "Perkecil peta" }).addTo(map);
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 17, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    const polygons = L.geoJSON(boundaries, {
      style: styleFor("unknown", false),
      filter: (feature) => Object.hasOwn(areas, feature.properties.id),
      onEachFeature(feature, layer) {
        const area = feature.properties.id;
        layers.set(area, layer);
        layer.bindTooltip(areas[area].name, { direction: "center", permanent: true, className: "area-tooltip" });
        layer.on("click", () => chooseArea(area));
      },
    }).addTo(map);
    const fit = () => map.fitBounds(polygons.getBounds(), { padding: [27, 27], maxZoom: 14 });
    fit();
    id("map-fit").addEventListener("click", () => { chooseArea(state.area); fit(); });
    map.attributionControl.addAttribution(boundaries.attribution ?? "");
    addMapContext();
    if (state.place) choosePlace(state.place);
    else render();
  } catch {
    const message = document.createElement("p");
    message.className = "map-error";
    message.textContent = "Batas peta belum bisa dimuat. Detail risiko tetap tersedia di daftar kelurahan.";
    id("map").replaceChildren(message);
    id("map-fit").disabled = true;
  }
}

async function addMapContext() {
  try {
    const context = await readJson("/data/context.geojson");
    const group = L.geoJSON(context, {
      interactive: false,
      style: (feature) => feature.geometry.type.includes("Line")
        ? { color: "#588ec9", weight: 3, opacity: .68 }
        : nearbyStyle,
      onEachFeature({ properties }, layer) {
        if (properties.id) nearbyLayers.set(properties.id, layer);
      },
    }).addTo(map);
    group.bringToBack();
    locationSearch.add(context.features.filter(({ properties }) => properties.id).map(({ properties }) => ({
      ...properties, monitored: false,
    })));
  } catch {
    // Peta dasar dan batas kelurahan cukup untuk menampilkan risiko.
  }
}

function setFlag(element, level) {
  const { color, ink } = levels[level];
  element.style.setProperty("--flag", color);
  element.style.setProperty("--ink", ink);
}

function renderFlag(element, level, label = labelFor(level)) {
  const dot = document.createElement("span");
  dot.className = "swatch";
  dot.setAttribute("aria-hidden", "true");
  setFlag(element, level);
  element.replaceChildren(dot, document.createTextNode(label));
}

function setupAreaList() {
  for (const [key, area] of Object.entries(areas)) {
    const button = document.createElement("button");
    const name = document.createElement("span");
    const status = document.createElement("span");
    button.type = "button";
    button.className = "area-button";
    name.textContent = area.name;
    status.className = "area-btn-status";
    button.append(name, status);
    button.addEventListener("click", () => { chooseArea(key); focusLayer(layers.get(key)); });
    id("area-list").append(button);
    areaButtons.set(key, { button, status });
  }
}

function renderLegend() {
  const heading = document.createElement("b");
  heading.textContent = state.mode === "history" ? "Kedalaman tercatat" : "Risiko genangan";
  const items = Object.keys(levels).map((level) => {
    const item = document.createElement("span");
    item.className = "legend-item";
    renderFlag(item, level);
    return item;
  });
  id("legend").replaceChildren(heading, ...items);
}

function showMetrics(entries) {
  id("metrics").replaceChildren(...entries.map(([label, value]) => {
    const card = document.createElement("div");
    const title = document.createElement("dt");
    const detail = document.createElement("dd");
    title.textContent = label;
    detail.textContent = value;
    card.append(title, detail);
    return card;
  }));
}

function amount(value, unit) {
  return Number.isFinite(value) ? `${formatNumber.format(value)} ${unit}` : "Belum ada";
}

function renderSelected(entry) {
  if (state.nearby) {
    const { name, address, district, city } = state.nearby;
    id("area-title").textContent = name;
    id("area-district").textContent = address || [district, city].filter(Boolean).join(", ") || "Hasil pencarian tempat";
    renderFlag(id("area-tag"), "unknown", "Di luar pantauan");
    showMetrics([]);
    id("area-reason").textContent = "Pilih kelurahan pantauan untuk melihat estimasi risiko atau riwayat genangan.";
    return;
  }

  const area = areas[state.area];
  id("area-title").textContent = area.name;
  id("area-district").textContent = [state.place?.name, area.district, "Jakarta Timur"].filter(Boolean).join(" · ");
  renderFlag(id("area-tag"), entry?.level ?? "unknown");

  if (state.mode === "history") {
    const selectedCase = activeCase();
    const compare = id("history-compare").checked;
    const archivedRain = selectedCase?.forecast?.localMm[state.area];
    const archivedLevel = estimateRisk(archivedRain, selectedCase?.forecast?.upstreamMm).level;
    showMetrics([
      ["Tinggi genangan", amount(entry?.depthCm, "cm")],
      compare ? ["Risiko dari arsip", levels[archivedLevel].label] : ["Mulai tercatat", entry?.start ? `${entry.start} WIB` : "Belum ada"],
      ...(compare ? [["Hujan kelurahan", amount(archivedRain, "mm")],
        ["Hujan hulu", amount(selectedCase?.forecast?.upstreamMm, "mm")]] : []),
    ]);
    id("area-reason").textContent = entry ? `Lokasi tercatat di ${entry.location}.` : "Sumber yang dipakai belum mencatat genangan di kelurahan ini pada tanggal terpilih.";
    return;
  }

  const upstreamMm = state.mode === "scenario" ? state.scenario.upstreamMm : state.forecast?.upstreamMm;
  showMetrics([["Hujan kelurahan", amount(entry?.localMm, "mm")], ["Hujan hulu", amount(upstreamMm, "mm")]]);
  id("area-reason").textContent = entry?.reason ?? "Estimasi tersedia setelah prakiraan berhasil dimuat.";
}

function renderControls() {
  id("control-history").hidden = state.mode !== "history";
  id("control-live").hidden = state.mode !== "live";
  id("control-scenario").hidden = state.mode !== "scenario";
  tabs.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode)));
  id("mode-caption").textContent = {
    scenario: "Skenario contoh", live: "Estimasi prototipe", history: "Catatan kejadian 2025",
  }[state.mode];

  if (state.mode === "scenario") {
    const { upstreamMm, localMm } = state.scenario;
    id("preset").value = state.preset;
    id("upstream-rain").value = upstreamMm;
    id("local-rain").value = localMm[state.area];
    id("upstream-value").textContent = amount(upstreamMm, "mm");
    id("local-value").textContent = amount(localMm[state.area], "mm");
    id("local-label").textContent = `Hujan di ${areas[state.area].name}`;
    id("local-slider-field").hidden = Boolean(state.nearby);
  } else if (state.mode === "live") {
    id("refresh").disabled = state.liveStatus === "pending";
    const window = state.forecast;
    id("live-window").textContent = window
      ? `${dateTimeFormat.format(new Date(window.startAt))} sampai ${dateTimeFormat.format(new Date(window.endAt))} WIB.`
      : state.liveStatus === "pending" ? "Mengambil prakiraan hujan…" : "Prakiraan saat ini belum tersedia. Coba perbarui sebentar lagi.";
    id("weather-grid").hidden = !window || window.localGridCount >= areaIds.length;
  } else {
    id("history-description").textContent = activeCase()?.description ?? "Arsip kejadian belum bisa dimuat.";
    id("history-compare").disabled = !activeCase()?.forecast;
  }
}

function render() {
  const regions = measurements();
  renderControls();
  renderLegend();
  renderSelected(regions[state.area]);
  for (const area of areaIds) {
    const level = regions[area]?.level ?? "unknown";
    const selected = !state.nearby && area === state.area;
    const { button, status } = areaButtons.get(area);
    button.setAttribute("aria-pressed", String(selected));
    renderFlag(status, level);
    const layer = layers.get(area);
    if (layer) {
      layer.setStyle(styleFor(level, selected));
      layer.getTooltip()?.getElement()?.classList.toggle("is-selected", selected);
      if (selected) layer.bringToFront();
    }
  }
  placeMarker?.bringToFront();
}

async function loadForecast() {
  if (state.liveStatus === "pending") return;
  state.liveStatus = "pending";
  state.forecast = null;
  render();
  loadAlerts();
  try {
    state.forecast = await readJson("/api/forecast");
    state.liveStatus = "ready";
  } catch {
    state.liveStatus = "error";
  }
  render();
}

async function loadAlerts() {
  const target = id("weather-alerts");
  target.textContent = "Memeriksa umpan BMKG…";
  try {
    const { rss } = await readJson("/api/weather-alerts");
    const xml = new DOMParser().parseFromString(rss, "text/xml");
    if (xml.querySelector("parsererror")) throw new Error("Umpan tidak terbaca");
    const links = [...xml.querySelectorAll("item")].flatMap((item) => {
      const title = item.querySelector("title")?.textContent.trim();
      const url = item.querySelector("link")?.textContent.trim();
      if (!title || !/\b(?:jakarta|jabodetabek)\b/i.test(title)
        || !url?.startsWith("https://www.bmkg.go.id/alerts/nowcast/")) return [];
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      const published = Date.parse(item.querySelector("pubDate")?.textContent.trim());
      link.textContent = Number.isFinite(published)
        ? `${title} · ${dateTimeFormat.format(new Date(published))} WIB` : title;
      return [link];
    });
    if (links.length) target.replaceChildren(...links);
    else target.textContent = "Umpan BMKG saat ini tidak memuat peringatan untuk Jakarta.";
  } catch {
    target.textContent = "Umpan peringatan BMKG belum tersedia.";
  }
}

async function loadHistory() {
  try {
    state.cases = await readJson("/data/history.json");
    state.caseDate = state.cases[0]?.date;
    id("history-date").replaceChildren(...state.cases.map(({ date }) => {
      const option = document.createElement("option");
      option.value = date;
      option.textContent = dateFormat.format(new Date(`${date}T12:00:00+07:00`));
      return option;
    }));
  } finally {
    render();
  }
}

const locationSearch = setupLocationSearch(id("location-search"), [
  ...Object.entries(areas).map(([key, area]) => ({
    id: key, name: area.name, district: area.district, city: "Jakarta Timur", monitored: true,
  })),
  ...campuses,
], chooseLocation);
setupAreaList();
render();
setupMap();
loadHistory().catch(() => { id("history-date").disabled = true; });

tabs.forEach((button) => button.addEventListener("click", () => {
  state.mode = button.dataset.mode;
  render();
  if (state.mode === "live" && state.liveStatus !== "ready") loadForecast();
}));
id("preset").addEventListener("change", (event) => {
  state.preset = event.target.value;
  state.scenario = getScenario(state.preset);
  render();
});
id("upstream-rain").addEventListener("input", (event) => {
  state.scenario.upstreamMm = Number(event.target.value);
  state.preset = "custom";
  render();
});
id("local-rain").addEventListener("input", (event) => {
  state.scenario.localMm[state.area] = Number(event.target.value);
  state.preset = "custom";
  render();
});
id("history-date").addEventListener("change", (event) => { state.caseDate = event.target.value; render(); });
id("history-compare").addEventListener("change", render);
id("refresh").addEventListener("click", loadForecast);
id("about-open").addEventListener("click", () => id("about").showModal());
