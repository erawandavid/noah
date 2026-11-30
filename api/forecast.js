import { createWeatherHandlers } from "../lib/weather.mjs";

export const GET = createWeatherHandlers().forecast;
