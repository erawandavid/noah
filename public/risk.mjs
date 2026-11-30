export const areas = {
  "kampung-melayu": { name: "Kampung Melayu", district: "Jatinegara", lat: -6.224, lon: 106.863 },
  "bidara-cina": { name: "Bidara Cina", district: "Jatinegara", lat: -6.229, lon: 106.870 },
  cawang: { name: "Cawang", district: "Kramat Jati", lat: -6.247, lon: 106.871 },
  cililitan: { name: "Cililitan", district: "Kramat Jati", lat: -6.263, lon: 106.864 },
};

export const upstream = { name: "Katulampa, Bogor", lat: -6.633, lon: 106.837 };

export const levels = {
  low: { label: "Rendah", color: "#53a68b", fill: "#78c7ac", ink: "#17664f" },
  medium: { label: "Sedang", color: "#d3842b", fill: "#efae4d", ink: "#855010" },
  high: { label: "Tinggi", color: "#ca5658", fill: "#ef786f", ink: "#a9363b" },
  unknown: { label: "Data belum cukup", color: "#8e9ba2", fill: "#aab7be", ink: "#52616a" },
};

export const scenarios = {
  upstream: { label: "Hujan deras di hulu", upstreamMm: 84, localMm: [22, 32, 58, 39] },
  light: { label: "Hujan ringan", upstreamMm: 14, localMm: [9, 14, 13, 18] },
  widespread: { label: "Hujan deras merata", upstreamMm: 111, localMm: [81, 91, 104, 93] },
};

const validRain = (value) => Number.isFinite(value) && value >= 0;

export function estimateRisk(localMm, upstreamMm) {
  if (!validRain(localMm) || !validRain(upstreamMm)) {
    return { level: "unknown", reason: "Data hujan kelurahan dan hulu dibutuhkan untuk menghitung risiko." };
  }
  if (localMm >= 45 && upstreamMm >= 65) {
    return { level: "high", reason: "Akumulasi hujan di kelurahan dan hulu sama-sama tinggi menurut ambang prototipe." };
  }
  if (localMm >= 75 || upstreamMm >= 100) {
    const location = localMm >= 75 ? "kelurahan" : "hulu";
    return { level: "high", reason: `Akumulasi hujan di ${location} melewati ambang tinggi prototipe.` };
  }
  if (upstreamMm >= 50 || localMm >= 35) {
    return {
      level: "medium",
      reason: upstreamMm >= 50 ? "Akumulasi hujan di hulu mencapai ambang sedang prototipe."
        : "Akumulasi hujan setempat mencapai ambang sedang prototipe.",
    };
  }
  return { level: "low", reason: "Curah hujan setempat dan di hulu berada di bawah ambang sedang prototipe." };
}

export function observedLevel(depthCm) {
  if (!Number.isFinite(depthCm)) return "unknown";
  if (depthCm >= 100) return "high";
  if (depthCm >= 50) return "medium";
  return "low";
}
