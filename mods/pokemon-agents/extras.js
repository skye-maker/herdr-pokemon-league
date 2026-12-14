// Extras for the Pokémon strip: legendaries, time of day, live weather and trainer badges.
import { div as gpuiDiv, image as gpuiImage } from "gpui-kit";
import { REC, recDiv, recImage } from "./bake.js";
// recorders while bake.js bakes this layer
const div = (...a) => (REC.on ? recDiv() : gpuiDiv(...a));
const image = (path) => (REC.on ? recImage(path) : gpuiImage(path));
import { weatherArt, wideWeatherArt, WIDE_W, WIDE_H } from "./art.js";

// #1-493 legendaries and mythicals: never handed out at random; they come as rare wild encounters.
export const LEGENDS = new Set([144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251, 377, 378, 379, 380, 381, 382, 383, 384, 385, 386, 480, 481, 482, 483, 484, 485, 486, 487, 488, 489, 490, 491, 492, 493]);
// Total finished tasks at which a legendary shows up: 250, 500, 1000, then every 500.
export const nextLegendAfter = (tasks) => (tasks < 250 ? 250 : tasks < 500 ? 500 : Math.floor(tasks / 500) * 500 + 500);

// Scenes that are already dark (no night tint on top), and ones with no sky (no weather).
const DARK = new Set(["night", "city", "forest", "space", "cave", "underwater", "volcano"]);
const INDOOR = new Set(["cave", "space", "underwater"]);

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// The light right now: a color wash over the scene, strongest at night.
function tintNow(scene) {
  const d = new Date();
  const h = d.getHours() + d.getMinutes() / 60;
  const dark = DARK.has(scene);
  if (h >= 5 && h < 8) return ["#ffb07a", 0.16]; // dawn
  if (h >= 8 && h < 16) return null; // day
  if (h >= 16 && h < 18) return ["#ff9a3a", 0.14]; // golden hour
  if (h >= 18 && h < 20) return ["#5a3a98", dark ? 0.12 : 0.28]; // dusk
  return ["#0a1030", dark ? 0.15 : 0.45]; // night
}
const hex2 = (a) => Math.round(a * 255).toString(16).padStart(2, "0");
const night = () => { const h = new Date().getHours(); return h >= 20 || h < 5; };

// World Weather Online codes (what wttr.in reports) -> what to draw.
const RAIN = [176, 263, 266, 281, 284, 293, 296, 299, 302, 305, 308, 311, 314, 353, 356, 359];
const SNOW = [179, 182, 185, 227, 230, 317, 320, 323, 326, 329, 332, 335, 338, 350, 362, 365, 368, 371, 374, 377];
const FOG = [143, 248, 260];
const STORM = [200, 386, 389, 392, 395];
export function weatherKind(code) {
  if (STORM.includes(code)) return "storm";
  if (RAIN.includes(code)) return "rain";
  if (SNOW.includes(code)) return "snow";
  if (FOG.includes(code)) return "fog";
  return "clear";
}

// Current weather where you are (wttr.in guesses the place from your connection unless one is given).
export async function fetchWeather(place = "") {
  const r = await fetch(`https://wttr.in/${encodeURIComponent(place)}?format=j1`);
  const j = await r.json();
  const c = j?.current_condition?.[0];
  return { kind: weatherKind(Number(c?.weatherCode)), desc: c?.weatherDesc?.[0]?.value ?? "", place: j?.nearest_area?.[0]?.areaName?.[0]?.value ?? "" };
}

// Time-of-day light and weather, drawn over the scene (under the Pokémon).
// What skyFx draws depends on only this (bake.js keys its images by it).
export function skyKey(scene, weather, opts) {
  const kind = opts.weather && !INDOOR.has(scene) ? weather?.kind : null;
  return JSON.stringify([scene, opts.timeOfDay ? tintNow(scene) : 0, opts.timeOfDay && night(), kind, kind ? wideWeatherArt(kind === "snow" ? "snow" : "rain") ?? weatherArt(kind === "snow" ? "snow" : "rain") : 0]);
}

export function skyFx(scene, w, h, ground, weather, opts) {
  const layer = div().absolute().inset_0();
  if (opts.timeOfDay) {
    const tint = tintNow(scene);
    if (tint) layer.child(div().absolute().inset_0().bg(`${tint[0]}${hex2(tint[1])}`));
    if (night() && !DARK.has(scene)) for (let i = 0; i < Math.floor(w / 40); i++) {
      const x = ((i * 7919) % 997) / 997 * w, y = 4 + ((i * 104729) % 613) / 613 * ground * 0.45;
      layer.child(div().absolute().left(Math.round(x / 2) * 2).top(Math.round(y / 2) * 2).size(2).bg("#e8eeff").loop("opacity", { from: 0.3, to: 1, period: 1600 + (i % 5) * 400 }));
    }
  }
  const kind = opts.weather && !INDOOR.has(scene) ? weather?.kind : null;
  if (kind === "rain" || kind === "storm" || kind === "snow") {
    const src = weatherArt(kind === "snow" ? "snow" : "rain");
    const wide = wideWeatherArt(kind === "snow" ? "snow" : "rain");
    if (wide) { for (let x = 0; x < w; x += WIDE_W) for (let y = 0; y < h; y += WIDE_H) layer.child(image(wide).absolute().left(x).top(y).w(WIDE_W).h(WIDE_H)); } else
    for (let x = 0; x < w; x += 128) for (let y = 0; y < h; y += 128) layer.child(image(src).absolute().left(x).top(y).w(128).h(128));
    if (kind !== "snow") layer.child(div().absolute().inset_0().bg("#10203018"));
    if (kind === "storm") layer.child(div().absolute().inset_0().bg("#ffffff").loop("opacity", { from: 0, to: 0.14, period: 6000, easing: "ease-in" }));
  } else if (kind === "fog") {
    for (let i = 0; i < 3; i++) {
      const y = ground - 30 + i * 12;
      layer.child(div().absolute().top(y).w(w * 0.8).h(8).bg("#e8eef4").opacity(0.18)
        .loop("left", { from: -w * 0.2 + i * 40, to: w * 0.3 - i * 30, period: 18000 + i * 5000 }));
    }
    layer.child(div().absolute().inset_0().bg("#c8d4e026"));
  }
  return layer;
}

// Badges, in the game's order. `img` is the official badge art (PokeAPI sprites/badges/<n>.png).
// `has(t, x)` gets the trainer record and extra counts { seen, shinies }.
export const BADGES = [
  { name: "Boulder", what: "First finished task", img: 1, has: (t) => t.tasks >= 1 },
  { name: "Cascade", what: "100 tasks", img: 2, has: (t) => t.tasks >= 100 },
  { name: "Thunder", what: "First evolution", img: 3, has: (t) => t.evolutions >= 1 },
  { name: "Rainbow", what: "Catch a wild Pokémon", img: 4, has: (t) => t.caught >= 1 },
  { name: "Soul", what: "Own a shiny", img: 5, has: (t) => !!t.shinyOwned },
  { name: "Marsh", what: "10-workday streak", img: 6, has: (t) => Math.max(streakOf(t.days), t.bestStreak ?? 0) >= 10 },
  { name: "Volcano", what: "500 tasks", img: 7, has: (t) => t.tasks >= 500 },
  { name: "Earth", what: "1,000 tasks", img: 8, has: (t) => t.tasks >= 1000 },
];

// After all 8: the Elite Four (Kanto's, each shown with their type), then the Champion.
export const ELITE_FOUR = [
  { name: "Lorelei", type: 15, what: "20-workday streak", has: (t) => Math.max(streakOf(t.days), t.bestStreak ?? 0) >= 20 },
  { name: "Bruno", type: 2, what: "2,000 tasks", has: (t) => t.tasks >= 2000 },
  { name: "Agatha", type: 8, what: "10 evolutions", has: (t) => t.evolutions >= 10 },
  { name: "Lance", type: 16, what: "Catch 3 legendaries", has: (t) => (t.legends ?? []).length >= 3 },
];

// New Game+ (after becoming Champion): the Johto badges, with bigger goals, and shinies at 1 in 50.
export const JOHTO = [
  { name: "Zephyr", what: "1,250 tasks", img: 9, has: (t) => t.tasks >= 1250 },
  { name: "Hive", what: "25 evolutions", img: 10, has: (t) => t.evolutions >= 25 },
  { name: "Plain", what: "Catch 10 wild Pokémon", img: 11, has: (t) => t.caught >= 10 },
  { name: "Fog", what: "Own 3 shinies", img: 12, has: (t, x) => (x?.shinies ?? 0) >= 3 },
  { name: "Storm", what: "30-workday streak", img: 13, has: (t) => Math.max(streakOf(t.days), t.bestStreak ?? 0) >= 30 },
  { name: "Mineral", what: "2,500 tasks", img: 14, has: (t) => t.tasks >= 2500 },
  { name: "Glacier", what: "See 100 Pokémon in the Pokédex", img: 15, has: (t, x) => (x?.seen ?? 0) >= 100 },
  { name: "Rising", what: "3,000 tasks", img: 16, has: (t) => t.tasks >= 3000 },
];

// Workdays in a row (weekends skipped) with at least one finished task, ending today or the last workday.
export function streakOf(days = {}) {
  const d = new Date();
  let n = 0;
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1); // today not started yet: count from yesterday
  for (let i = 0; i < 400; i++) {
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) {
      if (!days[dayKey(d)]) break;
      n++;
    }
    d.setDate(d.getDate() - 1);
  }
  return n;
}
