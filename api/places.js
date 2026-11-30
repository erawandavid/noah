import { createPlaceHandler } from "../lib/places.mjs";

const places = createPlaceHandler();

export function GET(request) {
  return places(new URL(request.url));
}
