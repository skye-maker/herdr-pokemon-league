// Pokémon agents: every agent is a pixel-art Pokémon roaming a strip at the bottom of the window.
// Working ones walk around, idle ones stroll and nap, blocked ones stop and call for you.
// Click one to go to its agent; right-click to choose which of #001-493 it is.
// When an agent finishes unseen, its Pokémon plays its cry (cries.js).
import { View, div as gpuiDiv, image as gpuiImage, PathBuilder, Background } from "gpui-kit";
import { REC, recDiv, recImage, recPaint, baked } from "./bake.js";
// While a layer is being baked (bake.js), these hand out recorders instead of real elements.
const div = (...a) => (REC.on ? recDiv() : gpuiDiv(...a));
const image = (path) => (REC.on ? recImage(path) : gpuiImage(path));
const BG = {
  solid: (c) => (REC.on ? { solid: c } : Background.solid(c)),
  checker: (c, size) => (REC.on ? { checker: c, size } : Background.checkerboard(c, size)),
};
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { checking, home, exec, panes, agents, terminals, spaces, theme, settings, run, props, shared, setShared, openOverlay, closeOverlay, nextCommand, notify } from "herdr";
import { START_ITEMS, emeraldFrame, PIXEL } from "./menus.js";
import { ensureTrees, treeArt, treeReady, ensureWideWeather } from "./art.js";
import { NAMES, COUNT, nameOf, dexNo } from "./names.js";
import { loadSprite, ensureIcons, iconPath, imageMagick } from "./sprites.js";
import { playCry, playUrgent, playSfx } from "./cries.js";
import { LEGENDS, nextLegendAfter, dayKey, fetchWeather, skyFx, skyKey, BADGES, ELITE_FOUR, JOHTO, streakOf } from "./extras.js";
import { TYPES } from "./types.js";
import * as fsp from "fs/promises";
import { EVOLVES } from "./evolutions.js";
import { applyTownBackdrop } from "./towns.js";
import { FEATURES, CONFIG, loadSettings, FORCE_SHINY, XP_PER_TURN, PREVIEW_TAGS, ROTATE_DAYS, FORCE_UNOWN } from "./features.js";
import { ensureUnown, unownArt, unownWordToday, formOf, FORMS } from "./unown.js";
import { ensureArt, sqIcon, badgeArt, typeArt } from "./art.js";

// ---- levels, shinies and the Pokédex (saved in shared state) ---------------------
const XP_KEY = "pokemon-agents-xp"; // { <pane>: finished turns }
const SHINY_KEY = "pokemon-agents-shiny"; // { <pane>: true }
const BOX_KEY = "pokemon-agents-box"; // [{ id, xp, shiny, tag, at }]: Pokémon whose agent closed, waiting for a new one
const BOX_MAX = 150; // oldest PC box entries drop off past this (the Pokédex keeps them)
const BOX_AFTER = 2 * 60 * 1000; // an agent gone this long has closed (not just a restart blip)
const FINAL_KEY = "pokemon-agents-final"; // { <pane>: { id, since } }: when the pane's Pokémon reached its final form
const UNOWN_KEY = "pokemon-agents-unown"; // { day, found, forms: [letters seen], words: [words found] }
const TURN_KEY = "pokemon-agents-turns"; // { <pane>: finished turns already turned into XP }
const DEX_KEY = "pokemon-agents-dex";
const WILD_KEY = "pokemon-agents-wild"; // today's wild Pokémon: { day, id, shiny, at, legend, caught, announced }
const TRAINER_KEY = "pokemon-agents-trainer"; // { tasks, evolutions, caught, shinyOwned, days: { yyyy-mm-dd: n }, legends: [], nextLegendAt, legendPending } // { <dex>: { n: times met, shiny: bool, first: ms } }
const obj = (k) => { const v = shared(k); return v && typeof v === "object" ? v : {}; };
// The trainer record; first use counts the XP already earned as finished tasks.
function trainer() {
  const t = shared(TRAINER_KEY);
  if (t && typeof t === "object" && typeof t.tasks === "number") return t;
  const xp = Object.values(obj("pokemon-agents-xp")).reduce((a, b) => a + (b || 0), 0);
  const box = (Array.isArray(shared("pokemon-agents-box")) ? shared("pokemon-agents-box") : []).reduce((a, m) => a + (m.xp || 0), 0);
  const tasks = xp + box;
  const shinyOwned = Object.keys(obj("pokemon-agents-shiny")).length > 0;
  return { tasks, evolutions: 0, caught: 0, shinyOwned, days: tasks ? { [dayKey()]: tasks } : {}, legends: [], nextLegendAt: nextLegendAfter(tasks), legendPending: false };
}
const saveTrainer = (t) => setShared(TRAINER_KEY, { ...t });
// Counts some badges need: Pokémon seen, shinies owned (from the Pokédex).
function dexCounts() {
  const d = obj("pokemon-agents-dex");
  return { seen: Object.keys(d).length, shinies: Object.values(d).filter((e) => e?.shiny).length };
}
const isChampion = () => !!trainer().champion;
const shinyOdds = () => (isChampion() ? 50 : 100); // New Game+: shinies twice as likely
const levelOf = (xp) => Math.min(100, 5 + (xp || 0)); // one level per finished task
const monLabel = (id, pane) => `${isShiny(pane) ? "★ " : ""}${nameOf(id)}${FEATURES.levels && pane ? ` Lv ${levelOf(obj(XP_KEY)[pane])}` : ""}`;
const isShiny = (pane) => FEATURES.shiny && !!pane && (!!obj(SHINY_KEY)[pane] || FORCE_SHINY.includes(pane));

const KEY = "pokemon-agents"; // shared state: { panes: { <pane id>: <dex number> } }
const SLOT = 128; // width of one Pokémon's column (sprite + name tag)
const LABEL_H = 18; // name tag under the feet
const FEET = 24; // ground line, px above the strip's bottom
const SPEED = { working: 70, idle: 32 }; // px per second
const SLEEP_AFTER = 3 * 60 * 1000; // idle this long: fall asleep

// ---- who is which Pokémon -------------------------------------------------------

const slotOf = (a) => a.pane || a.address;

function savedPicks() {
  const s = shared(KEY);
  return s && typeof s === "object" && s.panes && typeof s.panes === "object" ? s.panes : {};
}

function savePicks(update) {
  const next = { ...savedPicks(), ...update };
  const keys = Object.keys(next);
  for (let i = 0; i < keys.length - 300; i++) delete next[keys[i]]; // forget the oldest panes
  setShared(KEY, { panes: next });
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Saved picks first; a new agent gets a Pokémon nobody on screen has yet (stable per pane).
function assign(list) {
  const saved = savedPicks();
  const ids = {};
  const fresh = {};
  const used = new Set();
  for (const a of list) {
    const id = saved[slotOf(a)];
    if (id >= 1 && id <= COUNT) { ids[a.address] = id; used.add(id); }
  }
  for (const a of list) {
    if (ids[a.address]) continue;
    let id = (hash(slotOf(a)) % COUNT) + 1;
    for (let i = 0; i < COUNT && (used.has(id) || LEGENDS.has(id)); i++) id = (id % COUNT) + 1; // legendaries only come wild
    ids[a.address] = id;
    if (a.pane) fresh[a.pane] = id; // only remember agents that have a pane (sub-agents don't)
    used.add(id);
  }
  return { ids, fresh };
}

// Base forms (nothing evolves into them), legendaries left out.
let BASES = null;
function bases() {
  if (BASES) return BASES;
  const into = new Set();
  for (const opts of Object.values(EVOLVES)) for (const [next] of opts) into.add(next);
  BASES = [];
  for (let id = 1; id <= COUNT; id++) if (!into.has(id) && !LEGENDS.has(id)) BASES.push(id);
  return BASES;
}
// Every species in a base form's line (itself and everything it can evolve into).
function lineOf(id, out = new Set()) {
  if (out.has(id)) return out;
  out.add(id);
  for (const [next] of EVOLVES[id] ?? []) lineOf(next, out);
  return out;
}
const isFinal = (id) => !(EVOLVES[id]?.length);
// A new teammate to work on: a base form you haven't seen, else one whose line still has
// Pokémon you haven't seen, else any base form. Never one already on the team.
function newcomer(seed, used) {
  const dex = obj(DEX_KEY);
  const free = bases().filter((id) => !used.has(id));
  const pools = [
    free.filter((id) => !dex[id]),
    free.filter((id) => [...lineOf(id)].some((x) => !dex[x])),
    free,
  ];
  const pool = pools.find((p) => p.length) ?? [];
  return pool.length ? pool[hash(seed) % pool.length] : null;
}

function tabsById() {
  const out = {};
  for (const s of spaces()) for (const t of s.tabs) out[t.id] = { ...t, space_name: s.name };
  return out;
}

function tagOf(a, tabs) {
  const t = tabs[a.tab];
  return shownTag(t?.named ? t.name : a.space_name || a.tab_name || a.address);
}
// PREVIEW_TAGS (features.js): stand-in names for screenshots, so your own spaces don't show.
const PREVIEW_SEEN = new Map();
function shownTag(text) {
  if (!PREVIEW_TAGS?.length || !text) return text;
  if (!PREVIEW_SEEN.has(text)) PREVIEW_SEEN.set(text, PREVIEW_TAGS[PREVIEW_SEEN.size % PREVIEW_TAGS.length]);
  return PREVIEW_SEEN.get(text);
}

// What the Pokémon is doing: walks while working, strolls while idle, sleeps when idle long.
// How to restart an agent where it left off, by Herdr program key.
const RESUME = { claude: "claude --continue", codex: "codex resume --last", hermes: "hermes --resume latest" };

// Panes whose agent program has exited (only the shell is left): their Pokémon fainted.
const FAINTED = new Set();
const SHELLS = new Set(["zsh", "bash", "fish", "sh", "-zsh", "-bash", "login"]);

function moodOf(a, tabs, now) {
  if (a.pane && FAINTED.has(a.pane)) return "fainted";
  if (a.status === "blocked") return "blocked";
  if (a.status === "done") return "done";
  if (a.status === "working") return "working";
  // changed_at is null when nothing in the tab changed since the app started: idle all along.
  const changed = tabs[a.tab]?.changed_at;
  return changed == null || now - changed > SLEEP_AFTER ? "sleep" : "idle";
}

// Dex numbers whose name contains the search, or whose number starts with it ("25", "#025").
function matches(query) {
  const f = query.trim().toLowerCase().replace(/^#/, "");
  const out = [];
  for (let id = 1; id <= COUNT; id++) {
    const name = NAMES[id - 1].toLowerCase();
    if (!f || name.includes(f) || String(id) === f.replace(/^0+/, "") || String(id).padStart(3, "0").startsWith(f)) out.push(id);
  }
  return out;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const zoom = () => (Number(settings()?.zoom) > 0 ? Number(settings().zoom) : 1);


// ---- pixel-art kit: everything below draws on a 2px grid, like the 2x sprites --------

const P = 2;
const S = (v) => Math.round(v / P) * P;
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => "#" + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, "0")).join("") + (a.length > 7 ? a.slice(7) : "");

// One path made of axis-aligned pixel runs: [[x0, y0, x1, y1], ...]
function runsPath(runs) {
  if (REC.on) return { runs };
  const b = PathBuilder.fill();
  for (const [x0, y0, x1, y1] of runs) b.move_to(x0, y0).line_to(x1, y0).line_to(x1, y1).line_to(x0, y1).close();
  return b.build();
}

// A pixel ellipse filling a w x h box; rows limits it to a horizontal slice.
const RUNS_MEMO = new Map(); // geometry is pure: compute each shape once (rendering is on a time budget)
function memo(key, make) {
  let v = RUNS_MEMO.get(key);
  if (!v) { v = make(); if (RUNS_MEMO.size > 4000) RUNS_MEMO.clear(); RUNS_MEMO.set(key, v); }
  return v;
}
function ellipseRuns(w, h, rows = [0, h]) {
  return memo(`e${w},${h},${rows[0]},${rows[1]}`, () => ellipseRunsRaw(w, h, rows));
}
function ellipseRunsRaw(w, h, rows) {
  const runs = [];
  for (let y = 0; y < h; y += P) {
    if (y < rows[0] || y >= rows[1]) continue;
    const dy = (y + P / 2 - h / 2) / (h / 2);
    if (Math.abs(dy) > 1) continue;
    const half = (w / 2) * Math.sqrt(1 - dy * dy) + P * 0.25;
    const x0 = S(w / 2 - half), x1 = S(w / 2 + half);
    if (x1 > x0) runs.push([x0, y, x1, y + P]);
  }
  return runs;
}

// A pixel oval (anything round) at x, y sized w x h.
function O(x, y, w, h, color, rows) {
  w = Math.max(P, S(w)); h = Math.max(P, S(h));
  const el = div().absolute().left(S(x)).top(S(y)).w(w).h(h);
  if (w <= 4 && h <= 4) return el.bg(color);
  if (!globalThis.window) return el.bg(color);
  return el.child(paint(runsPath(ellipseRuns(w, h, rows)), BG.solid(color)));
}

// Scanline a polygon into pixel runs.
function polyRuns(pts) {
  return memo(`p${pts.map((q) => q.join(",")).join(";")}`, () => polyRunsRaw(pts));
}
function polyRunsRaw(pts) {
  const ys = pts.map((q) => q[1]);
  const runs = [];
  for (let y = S(Math.min(...ys)); y < Math.max(...ys); y += P) {
    const yc = y + P / 2, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
      if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) xs.push(x0 + ((yc - y0) / (y1 - y0)) * (x1 - x0));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) { const a = S(xs[i]), b = S(xs[i + 1]); if (b > a) runs.push([a, y, b, y + P]); }
  }
  return runs;
}

// ---- the scenery: a different Pokémon place every day ------------------------------

const FORCE_SCENE = null; // set to a scene name to pin it (e.g. "beach"); null = rotate daily
const SCENES = [
  { name: "night", sky: ["#141d33", "#2e4470"], stars: true, moon: true, hills: ["#223457", "#1c3a34"], ground: "#24452a", edge: "#4f8f45", tuft: "#5fa651", flowers: ["#f2c94c", "#e87a9a"] },
  { name: "meadow", sky: ["#4f9be0", "#bfe3f7"], sun: "#fff3b0", clouds: "#ffffffd9", hills: ["#8fcf7a", "#5fae52"], ground: "#3f7d36", edge: "#6cc35a", tuft: "#7fd46a", flowers: ["#ffffff", "#f2c94c", "#e86a8a"] },
  { name: "beach", sky: ["#62b6ea", "#d8f1fb"], sun: "#fff6c2", clouds: "#ffffffcc", sea: ["#2f8fc4", "#5cc0e6"], ground: "#e2c98c", edge: "#f3e2b0", shells: ["#f6a6b2", "#fff1dc"] },
  { name: "sunset", sky: ["#3d2f6e", "#f39a5b"], sunset: "#ffcf6b", stars: true, hills: ["#6a4a7a", "#3e3050"], ground: "#2f3a25", edge: "#5b6b34", tuft: "#6f7f3c", flowers: ["#ffb347"] },
  { name: "snow", sky: ["#8fa9c6", "#e3ecf4"], snow: true, hills: ["#dfe8f0", "#c3d3e3"], pines: "#2f5a4e", ground: "#eef4f9", edge: "#ffffff" },
  { name: "desert", sky: ["#e98d4b", "#fbe2a8"], sun: "#fff0c0", hills: ["#e2ab62", "#d0924a"], ground: "#c98a45", edge: "#e4ad68", cacti: "#4f8a4a" },
  { name: "cave", sky: ["#120e18", "#2a2032"], cave: true, crystals: ["#7fe0ff", "#c58bff", "#7dffb0"], ground: "#3a3038", edge: "#5a4a58" },
  { name: "underwater", sky: ["#0a3d66", "#1b8fb5"], rays: "#bfefff14", kelp: ["#2f8a5a", "#3fa86a"], bubbles: "#cdf3ff", ground: "#c9b27a", edge: "#e0cc94", shells: ["#f6a6b2", "#ffd27a"] },
  { name: "autumn", sky: ["#7fb3d9", "#f3dcb0"], hills: ["#d08a4a", "#a8592d"], trees: { trunk: "#5a3a22", leaves: ["#e0662c", "#f2a03a", "#c0392b"] }, leaves: ["#e0662c", "#f2a03a", "#c0392b"], ground: "#6b4a2a", edge: "#9a6a35", tuft: "#b5652d" },
  { name: "city", sky: ["#0d0e2c", "#3d2b60"], stars: true, moon: true, city: { walls: ["#1c1d3a", "#24264a", "#2b2350"], lit: ["#ffd86b", "#ffe9a8", "#8fd3ff"] }, ground: "#26262f", edge: "#4a4a5c", road: "#e6d36a" },
  { name: "blossom", sky: ["#8ccbf0", "#fde2ec"], sun: "#fffbe0", clouds: "#ffffffcc", hills: ["#a8d68f", "#7cbf6a"], trees: { trunk: "#6a4a3a", leaves: ["#f7b6cf", "#f9cde0", "#f29bbd"] }, leaves: ["#f9c4d8", "#ffffff"], ground: "#4f8a45", edge: "#7cc46a", tuft: "#8fd07a", flowers: ["#f9c4d8", "#ffffff"] },
  { name: "volcano", sky: ["#1e0b0e", "#7a2416"], volcano: true, embers: ["#ffb347", "#ff6a2a"], ground: "#2b2224", edge: "#ff6a2a", rocks: "#3c2f31" },
  { name: "forest", sky: ["#0f2a22", "#3b6448"], stars: true, trees: { trunk: "#1f1a14", leaves: ["#173d2a", "#1f4a33", "#12301f"] }, fireflies: "#e8ff7a", ground: "#1e3320", edge: "#3a6232", tuft: "#4c7a3c" },
  { name: "space", sky: ["#04030c", "#1b1040"], stars: true, dense: true, planet: true, ground: "#7c7c92", edge: "#a6a6bc", craters: "#5f5f75" },
];

function sceneToday() {
  if (FORCE_SCENE) return SCENES.find((s) => s.name === FORCE_SCENE) ?? SCENES[0];
  const d = new Date();
  const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); // local calendar day
  return SCENES[day % SCENES.length];
}

const rect = (x0, y0, x1, y1) => REC.on ? { runs: [[x0, y0, x1, y1]] } : PathBuilder.fill().move_to(x0, y0).line_to(x1, y0).line_to(x1, y1).line_to(x0, y1).close().build();
const paint = (path, bg) => REC.on ? recPaint(path, bg) : globalThis.window.paint_path(path, bg).absolute().top(0).left(0).size_full();
const rnd = (key) => { const r = hash(key); return [(r % 10000) / 10000, ((r >>> 12) % 1000) / 1000, r]; };

// A rolling hill line in chunky 4px columns with a lit rim, closed down to `bottom`.
function hills(w, base, amp, bottom, f1, f2, phase, color) {
  const body = [], rim = [];
  for (let x = 0; x < w; x += 2 * P) {
    const y = S(base - amp * (0.55 + 0.3 * Math.sin(x * f1 + phase) + 0.15 * Math.sin(x * f2 + phase * 2.3)));
    body.push([x, y, x + 2 * P, bottom]);
    rim.push([x, y, x + 2 * P, y + P]);
  }
  return div().absolute().inset_0()
    .child(paint(runsPath(body), BG.solid(color)))
    .child(paint(runsPath(rim), BG.solid(mix(color, "#ffffff", 0.16))));
}

function tri(x0, y0, x1, y1, x2, y2, color) {
  return paint(runsPath(polyRuns([[x0, y0], [x1, y1], [x2, y2]])), BG.solid(color));
}

function cloud(x, y, k, color) {
  return div().absolute().left(S(x)).top(S(y))
    .child(O(0, 6 * k, 34 * k, 9 * k, color))
    .child(O(7 * k, 1 * k, 13 * k, 13 * k, color))
    .child(O(16 * k, 0, 15 * k, 15 * k, color));
}

function scenery(sc, w, h, ground) {
  const layer = div().absolute().inset_0();
  // sky in flat bands with a dithered seam between each, like a GBA backdrop
  const BANDS = 6, skyH = ground + 4;
  for (let i = 0; i < BANDS; i++) {
    const y0 = S((i / BANDS) * skyH), y1 = S(((i + 1) / BANDS) * skyH);
    layer.child(div().absolute().left(0).right(0).top(y0).h(y1 - y0).bg(mix(sc.sky[0], sc.sky[1], i / (BANDS - 1))));
    if (i < BANDS - 1 && globalThis.window) layer.child(div().absolute().left(0).right(0).top(y1 - 2 * P).h(2 * P)
      .child(paint(rect(0, 0, w, 2 * P), BG.checker(mix(sc.sky[0], sc.sky[1], (i + 1) / (BANDS - 1)), P * zoom()))));
  }
  const sunX = Math.max(40, w - 90);
  if (sc.stars) for (let i = 0; i < Math.floor(w / (sc.sunset ? 60 : 28)); i++) {
    const [fx, fy, r] = rnd(`star${i}`);
    const big = (r >>> 24) % 7 === 0;
    const star = div().absolute().left(S(fx * w)).top(S(4 + fy * ground * (sc.sunset ? 0.3 : 0.55))).size(S(big ? 2 : 1)).bg(big ? "#fff7d6" : "#c9d4f0");
    layer.child((r >>> 20) % 3 === 0 ? star.loop("opacity", { from: 0.25, to: 1, period: 1400 + ((r >>> 8) % 2200) }) : star.opacity(0.7));
  }
  if (sc.moon) {
    layer.child(O(sunX - 8, 4, 32, 32, "#f3e9b51a"));
    layer.child(O(sunX, 12, 16, 16, "#efe6c2"));
    layer.child(O(sunX + 4, 16, 3, 3, "#d6cca4"));
  }
  if (sc.sun) {
    layer.child(O(sunX - 10, 0, 40, 40, `${sc.sun}40`).loop("opacity", { from: 0.6, to: 1, period: 3000 }));
    layer.child(O(sunX, 10, 20, 20, sc.sun));
  }
  if (sc.sunset) {
    layer.child(O(w * 0.3 - 30, ground - 34, 60, 60, `${sc.sunset}55`));
    layer.child(O(w * 0.3 - 18, ground - 22, 36, 36, sc.sunset));
  }
  if (sc.clouds) for (let i = 0; i < Math.max(2, Math.floor(w / 260)); i++) {
    const [fx, fy] = rnd(`cloud${i}`);
    const start = fx * w;
    const k = 0.8 + fy * 0.6;
    layer.child(cloud(start, 6 + fy * 18, k, sc.clouds).loop("left", { from: start - 40, to: start + 40, period: 40000 + fy * 30000 }));
  }
  if (sc.snow) for (let i = 0; i < Math.floor(w / 18); i++) {
    const [fx, fy, r] = rnd(`flake${i}`);
    layer.child(O(0, 4 + fy * ground, 2 + (r >>> 28) % 2, 2 + (r >>> 28) % 2, "#ffffff")
      .loop("left", { from: fx * w - 5, to: fx * w + 5, period: 3000 + ((r >>> 8) % 3000) }));
  }
  if (sc.cave) {
    // a rock ceiling with hanging stalactites, and glowing crystals in the back wall
    layer.child(div().absolute().left(0).right(0).top(0).h(S(8)).bg("#0a070d"));
    for (let i = 0; i < Math.floor(w / 46); i++) {
      const [fx, fy] = rnd(`stal${i}`);
      const x = fx * w, len = 10 + fy * 26, half = 4 + fy * 6;
      layer.child(tri(x - half, 7, x + half, 7, x, 7 + len, "#0a070d"));
    }
    for (let i = 0; i < Math.floor(w / 120); i++) {
      const [fx, fy, r] = rnd(`crys${i}`);
      const x = fx * w, top = ground - 10 - fy * 30, c = sc.crystals[r % sc.crystals.length];
      layer.child(O(x - 8, top - 6, 22, 22, `${c}22`).loop("opacity", { from: 0.4, to: 1, period: 2000 + fy * 2000 }));
      layer.child(tri(x - 3, top + 12, x + 3, top + 12, x, top, c));
      layer.child(tri(x + 2, top + 12, x + 7, top + 12, x + 5, top + 4, `${c}bb`));
    }
  }
  if (sc.hills) {
    layer.child(hills(w, ground - 6, 34, ground + 4, 0.011, 0.031, 1.3, sc.hills[0]));
    if (sc.pines) for (let i = 0; i < Math.floor(w / 70); i++) {
      const [fx, fy] = rnd(`pine${i}`);
      const x = fx * w, hgt = 18 + fy * 16, base = ground + 1;
      layer.child(tri(x - hgt * 0.35, base, x + hgt * 0.35, base, x, base - hgt, sc.pines));
      layer.child(tri(x - hgt * 0.2, base - hgt * 0.55, x + hgt * 0.2, base - hgt * 0.55, x, base - hgt * 1.05, "#ffffffcc"));
    }
    layer.child(hills(w, ground + 2, 18, ground + 4, 0.019, 0.047, 4.1, sc.hills[1]));
    if (sc.cacti) for (let i = 0; i < Math.floor(w / 150); i++) {
      const [fx, fy] = rnd(`cactus${i}`);
      const x = fx * w, hgt = 14 + fy * 12, top = ground + 3 - hgt;
      layer.child(div().absolute().left(S(x)).top(S(top)).w(S(5)).h(S(hgt)).bg(sc.cacti));
      layer.child(div().absolute().left(S(x - 5)).top(S(top + hgt * 0.35)).w(S(4)).h(S(hgt * 0.35)).bg(sc.cacti));
      layer.child(div().absolute().left(S(x + 6)).top(S(top + hgt * 0.2)).w(S(4)).h(S(hgt * 0.3)).bg(sc.cacti));
    }
  }
  if (sc.sea) {
    layer.child(div().absolute().left(0).right(0).top(S(ground - 18)).h(S(22)).bg(sc.sea[0]));
    for (let i = 0; i < Math.floor(w / 40); i++) {
      const [fx, fy] = rnd(`wave${i}`);
      const x = fx * w;
      layer.child(O(0, ground - 14 + fy * 12, 10 + fy * 10, 2, sc.sea[1])
        .loop("left", { from: x - 6, to: x + 6, period: 2500 + fy * 2000 }));
    }
    layer.child(div().absolute().left(0).right(0).top(S(ground)).h(S(3)).bg("#ffffffaa").loop("opacity", { from: 0.4, to: 1, period: 2600 }));
  }
  if (sc.planet) {
    const px = w * 0.7;
    layer.child(O(px - 30, 2, 60, 60, "#c58bff22"));
    layer.child(O(px - 18, 14, 36, 36, "#c58bff"));
    layer.child(O(px - 12, 17, 16, 16, "#e7c6ff"));
    layer.child(O(px - 34, 29, 68, 5, "#ffd27acc"));
    layer.child(O(w * 0.18, 10, 10, 10, "#7fd0ff"));
    const sx = w * 0.4;
    layer.child(div().absolute().top(S(18)).w(S(26)).h(S(1)).bg("#ffffffcc").loop("left", { from: sx, to: sx + 120, period: 9000 }).loop("opacity", { from: 0, to: 0.9, period: 4500 }));
  }
  if (sc.rays) for (let i = 0; i < Math.max(3, Math.floor(w / 180)); i++) {
    const [fx, fy] = rnd(`ray${i}`);
    const x = fx * w;
    layer.child(tri(x - 10, 0, x + 18, 0, x + 40 + fy * 40, ground + 4, sc.rays));
  }
  if (sc.volcano) {
    const vx = w * 0.62;
    layer.child(O(vx - 40, -10, 80, 80, "#ff6a2a22").loop("opacity", { from: 0.5, to: 1, period: 2200 }));
    layer.child(tri(vx - 120, ground + 4, vx + 120, ground + 4, vx, ground - 70, "#3a2428"));
    layer.child(tri(vx - 18, ground - 52, vx + 18, ground - 52, vx, ground - 70, "#3a2428"));
    layer.child(O(vx - 14, ground - 56, 28, 5, "#ff8a2a"));
    layer.child(tri(vx - 4, ground - 54, vx + 4, ground - 54, vx + 10, ground - 10, "#ff6a2acc"));
    layer.child(hills(w, ground + 2, 14, ground + 4, 0.02, 0.05, 2.2, "#2a1c1f"));
  }
  if (sc.embers) for (let i = 0; i < Math.floor(w / 30); i++) {
    const [fx, fy, r] = rnd(`ember${i}`);
    layer.child(O(fx * w, 0, 2, 2, sc.embers[r % sc.embers.length])
      .loop("top", { from: ground - fy * ground * 0.8, to: ground - fy * ground * 0.8 - 14, period: 2500 + fy * 2500 })
      .loop("opacity", { from: 0.2, to: 1, period: 1200 + fy * 1500 }));
  }
  if (sc.city) {
    let x = -10, i = 0;
    while (x < w + 10) {
      const [fa, fb, r] = rnd(`bld${i++}`);
      const bw = 26 + fa * 34, bh = 22 + fb * Math.max(20, ground - 30);
      const top = ground + 4 - bh;
      const b = div().absolute().left(S(x)).top(S(top)).w(S(bw)).h(S(bh)).bg(sc.city.walls[r % sc.city.walls.length]);
      layer.child(b);
      for (let wy = top + 5; wy < ground - 4; wy += 8) for (let wx = x + 4; wx < x + bw - 5; wx += 7) {
        const [q, , rr] = rnd(`win${i}-${wx}-${wy}`);
        if (q < 0.4) {
          const win = div().absolute().left(S(wx)).top(S(wy)).w(S(3)).h(S(4)).bg(sc.city.lit[rr % sc.city.lit.length]);
          layer.child(q < 0.06 ? win.loop("opacity", { from: 0.1, to: 1, period: 3000 + (rr % 4000) }) : win.opacity(0.85));
        }
      }
      x += bw + 2 + (r >>> 20) % 6;
    }
  }
  // Trees: Emerald's Hoenn tree (32x36, recoloured per scene by art.js), drawn on the 2 px grid.
  // Back row smaller and a touch hazier, front row full size, like a route seen from the side.
  if (sc.trees && treeReady(sc.name)) {
    const n = Math.floor(w / 110);
    for (let i = 0; i < n; i++) {
      const [fx, fy, r] = rnd(`tree${i}`);
      const art = treeArt(sc.name, r);
      const back = fy < 0.45;
      const k = back ? 1.5 : 2; // pixel scale
      const tw = 32 * k, th = 36 * k;
      const x = fx * w - tw / 2, base = ground + (back ? 0 : 6);
      layer.child(image(art).absolute().left(S(x)).top(S(base - th)).w(S(tw)).h(S(th)).when(back, (el) => el.opacity(0.85)));
    }
  } else if (sc.trees && !checking()) for (let i = 0; i < Math.floor(w / 110); i++) { // until the Emerald trees are made
    const [fx, fy, r] = rnd(`tree${i}`);
    const x = fx * w, size = 26 + fy * 18, base = ground + 4;
    const c = sc.trees.leaves;
    const puffs = [[-0.55, -1.5, 0.75, c[r % c.length]], [-0.15, -1.7, 0.8, c[(r >>> 3) % c.length]], [-0.4, -1.25, 0.9, c[(r >>> 6) % c.length]]];
    const line = mix(sc.trees.trunk, "#000000", 0.35);
    layer.child(div().absolute().left(S(x - 2) - P).top(S(base - size * 1.1)).w(S(5) + 2 * P).h(S(size * 1.1)).bg(line));
    for (const [dx, dy, k] of puffs) layer.child(O(x + size * dx - P, base + size * dy - P, size * k + 2 * P, size * k + 2 * P, line));
    layer.child(div().absolute().left(S(x - 2)).top(S(base - size * 1.1)).w(S(5)).h(S(size * 1.1)).bg(sc.trees.trunk));
    for (const [dx, dy, k, col] of puffs) {
      layer.child(O(x + size * dx, base + size * dy, size * k, size * k, col));
      layer.child(O(x + size * dx + size * k * 0.2, base + size * dy + size * k * 0.15, size * k * 0.35, size * k * 0.25, mix(col.slice(0, 7), "#ffffff", 0.25)));
    }
  }

  if (sc.leaves) for (let i = 0; i < Math.floor(w / 45); i++) {
    const [fx, fy, r] = rnd(`leaf${i}`);
    layer.child(div().absolute().top(S(6 + fy * (ground - 10))).w(S(4)).h(S(3)).bg(sc.leaves[r % sc.leaves.length])
      .loop("left", { from: fx * w - 10, to: fx * w + 10, period: 2600 + fy * 2600 })
      .loop("opacity", { from: 0.5, to: 1, period: 1900 + fy * 1000 }));
  }
  if (sc.kelp) for (let i = 0; i < Math.floor(w / 40); i++) {
    const [fx, fy, r] = rnd(`kelp${i}`);
    const x = fx * w, tall = 18 + fy * 40;
    layer.child(div().absolute().top(S(ground + 4 - tall)).w(S(4)).h(S(tall)).bg(sc.kelp[r % sc.kelp.length])
      .loop("left", { from: x - 2, to: x + 2, period: 2400 + fy * 2400 }));
  }
  if (sc.bubbles) for (let i = 0; i < Math.floor(w / 35); i++) {
    const [fx, fy, r] = rnd(`bub${i}`);
    const y = 10 + fy * (ground - 20);
    layer.child(div().absolute().left(S(fx * w)).w(6).h(6).child(O(0, 0, 6, 6, `${sc.bubbles}55`)).child(div().absolute().left(2).top(0).size(2).bg(sc.bubbles))
      .loop("top", { from: y, to: y - 16, period: 3000 + fy * 3000 }));
  }
  if (sc.fireflies) for (let i = 0; i < Math.floor(w / 40); i++) {
    const [fx, fy, r] = rnd(`fly${i}`);
    const x = fx * w, y = 12 + fy * (ground - 18);
    layer.child(O(0, y, 3, 3, sc.fireflies)
      .loop("left", { from: x - 12, to: x + 12, period: 4000 + (r % 4000) })
      .loop("opacity", { from: 0, to: 1, period: 1500 + (r >>> 8) % 2500 }));
  }
  if (sc.dense) for (let i = 0; i < Math.floor(w / 14); i++) {
    const [fx, fy] = rnd(`dense${i}`);
    layer.child(div().absolute().left(S(fx * w)).top(S(2 + fy * ground)).size(S(1)).bg("#ffffff").opacity(0.35 + fy * 0.4));
  }
  // the ground the Pokémon walk on
  layer.child(div().absolute().left(0).right(0).top(S(ground + 4)).bottom(0).bg(sc.ground));
  const edge = div().absolute().left(0).right(0).top(S(ground + 2)).h(S(3)).bg(sc.edge);
  layer.child(sc.volcano ? edge.loop("opacity", { from: 0.55, to: 1, period: 2000 }) : edge);
  layer.child(div().absolute().left(0).right(0).top(S(ground + 5)).h(P).bg(mix(sc.ground, "#000000", 0.22)));
  for (let i = 0; i < Math.floor(w / 12); i++) {
    const [fx, fy, r] = rnd(`speck${i}`);
    layer.child(div().absolute().left(S(fx * w)).top(S(ground + 9 + fy * Math.max(2, h - ground - 12))).w(r % 3 ? 2 * P : 3 * P).h(P)
      .bg(mix(sc.ground, r % 2 ? "#000000" : "#ffffff", r % 2 ? 0.16 : 0.12)));
  }
  if (sc.tuft) for (let i = 0; i < Math.floor(w / 22); i++) {
    const [fx, , r] = rnd(`tuft${i}`);
    const x = fx * w, tall = 3 + (r >>> 16) % 4;
    layer.child(div().absolute().left(S(x)).top(S(ground + 3 - tall)).w(S(2)).h(S(tall)).bg(sc.tuft));
    layer.child(div().absolute().left(S(x + 3)).top(S(ground + 5 - tall)).w(S(2)).h(S(tall - 1)).bg(sc.edge));
    if (sc.flowers && (r >>> 26) % 9 === 0) layer.child(O(x + 7, ground - 1, 3, 3, sc.flowers[(r >>> 4) % sc.flowers.length]));
  }
  if (sc.shells) for (let i = 0; i < Math.floor(w / 90); i++) {
    const [fx, fy, r] = rnd(`shell${i}`);
    layer.child(O(fx * w, ground + 8 + fy * Math.max(0, h - ground - 14), 5, 3, sc.shells[r % sc.shells.length]));
  }
  if (sc.road) for (let x = 8; x < w; x += 34) layer.child(div().absolute().left(S(x)).top(S(ground + 12)).w(S(16)).h(S(2)).bg(sc.road).opacity(0.7));
  if (sc.rocks) for (let i = 0; i < Math.floor(w / 70); i++) {
    const [fx, fy] = rnd(`vrock${i}`);
    layer.child(div().absolute().left(S(fx * w)).top(S(ground + 7 + fy * 6)).w(S(8 + fy * 8)).h(S(4 + fy * 3)).bg(sc.rocks));
  }
  if (sc.volcano) for (let i = 0; i < Math.floor(w / 140); i++) {
    const [fx, fy] = rnd(`crack${i}`);
    layer.child(O(fx * w, ground + 9 + fy * 5, 18 + fy * 20, 2, "#ff6a2a").loop("opacity", { from: 0.3, to: 1, period: 1800 + fy * 1500 }));
  }
  if (sc.craters) for (let i = 0; i < Math.floor(w / 60); i++) {
    const [fx, fy] = rnd(`crater${i}`);
    layer.child(O(fx * w, ground + 7 + fy * 6, 12 + fy * 14, 4 + fy * 2, sc.craters));
  }
  if (sc.cave) for (let i = 0; i < Math.floor(w / 80); i++) {
    const [fx, fy] = rnd(`rock${i}`);
    layer.child(div().absolute().left(S(fx * w)).top(S(ground + 6 + fy * 6)).w(S(8 + fy * 8)).h(S(4 + fy * 3)).bg("#4a3f4a"));
  }
  return layer;
}

// ---- holidays: little extras laid over the day's scene ---------------------------

const FORCE_EVENTS = null; // e.g. ["halloween"] to preview; null = by date
const LUNAR_NEW_YEAR = { 2027: [1, 6], 2028: [0, 26], 2029: [1, 13], 2030: [1, 3] }; // [month0, day]
const HANUKKAH = { 2026: [11, 4], 2027: [11, 24], 2028: [11, 12], 2029: [11, 1], 2030: [11, 20] }; // first night

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mo - 1, da);
}
const dayNo = (dt) => Math.floor(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()) / 86400000);

// Active extras for today, most special first: [{ name, banner }]
// Decorations go up LEAD days before a holiday and come down after it. At most two holidays
// show at once (the ones happening now or coming soonest), plus your birthday month.
const LEAD = 30;
function eventsToday() {
  if (FORCE_EVENTS) return FORCE_EVENTS.map((name) => ({ name, banner: name, night: name === "hanukkah" ? 6 : undefined, soon: 10 }));
  const d = new Date(), y = d.getFullYear(), m = d.getMonth(), n = dayNo(d);
  const list = []; // { name, start, end, banner(dayNo) }
  const at = (yy, mo, da) => dayNo(new Date(yy, mo, da));
  for (const yy of [y, y + 1]) {
    list.push({ name: "newyear", start: at(yy, 0, 1) - 1, end: at(yy, 0, 1), text: "Happy New Year!" });
    const lny = LUNAR_NEW_YEAR[yy];
    if (lny) list.push({ name: "lunar", start: at(yy, lny[0], lny[1]), end: at(yy, lny[0], lny[1]) + 2, text: "Happy Lunar New Year!" });
    list.push({ name: "valentine", start: at(yy, 1, 14), end: at(yy, 1, 14), text: "Happy Valentine's Day" });
    list.push({ name: "pokemonday", start: at(yy, 1, 27), end: at(yy, 1, 27), text: "Happy Pokémon Day!" });
    list.push({ name: "stpatrick", start: at(yy, 2, 17), end: at(yy, 2, 17), text: "Happy St. Patrick's Day" });
    list.push({ name: "easter", start: dayNo(easter(yy)), end: dayNo(easter(yy)), text: "Happy Easter" });
    list.push({ name: "july4", start: at(yy, 6, 4), end: at(yy, 6, 4), text: "Happy 4th of July!" });
    list.push({ name: "halloween", start: at(yy, 9, 31), end: at(yy, 9, 31), text: "Happy Halloween!" });
    const tg = at(yy, 10, 1 + ((4 - new Date(yy, 10, 1).getDay() + 7) % 7) + 21);
    list.push({ name: "thanksgiving", start: tg, end: tg, text: "Happy Thanksgiving" });
    const hk = HANUKKAH[yy];
    if (hk) list.push({ name: "hanukkah", start: at(yy, hk[0], hk[1]), end: at(yy, hk[0], hk[1]) + 7, text: "Happy Hanukkah", firstOnly: true });
    list.push({ name: "christmas", start: at(yy, 11, 24), end: at(yy, 11, 26), text: "Merry Christmas!", banner: [at(yy, 11, 24), at(yy, 11, 25)] });
  }
  // Hanukkah that started last year can still be running in early January.
  const hkPrev = HANUKKAH[y - 1];
  if (hkPrev) list.push({ name: "hanukkah", start: at(y - 1, hkPrev[0], hkPrev[1]), end: at(y - 1, hkPrev[0], hkPrev[1]) + 7, text: "Happy Hanukkah", firstOnly: true });
  const live = list
    .filter((e) => n >= e.start - LEAD && n <= e.end)
    .map((e) => ({ e, wait: Math.max(0, e.start - n) }))
    .sort((a, b) => a.wait - b.wait)
    .filter((x, i, arr) => arr.findIndex((y2) => y2.e.name === x.e.name) === i)
    .slice(0, 2);
  const out = live.map(({ e, wait }) => {
    const on = e.banner ? e.banner.includes(n) : e.firstOnly ? n === e.start : n >= e.start && n <= e.end;
    const ev = { name: e.name, banner: on ? e.text : null, soon: wait };
    if (e.name === "hanukkah") ev.night = n >= e.start ? n - e.start + 1 : 0;
    return ev;
  });
  // Birthday month: a tiered cake all month, confetti and a banner on the day.
  const bd = /^(\d{1,2})-(\d{1,2})$/.exec(String(CONFIG.birthday ?? ""));
  if (bd && Number(bd[1]) - 1 === m) {
    const today = Number(bd[2]) === d.getDate();
    out.push({ name: "birthday", banner: today ? `Happy Birthday${CONFIG.trainerName && CONFIG.trainerName !== "Trainer" ? `, ${CONFIG.trainerName}` : ""}!` : null, today });
  }
  return out;
}

function heart(x, y, k, color) {
  return div().absolute().left(S(x)).top(S(y)).w(S(10 * k)).h(S(9 * k))
    .child(O(0, 0, 5.4 * k, 5.4 * k, color))
    .child(O(4.6 * k, 0, 5.4 * k, 5.4 * k, color))
    .child(tri(0.2 * k, 3.4 * k, 9.8 * k, 3.4 * k, 5 * k, 9 * k, color));
}

// A string of lights sagging across the top.
function lights(layer, w, colors, key, y0 = 4) {
  const sag = (x) => y0 + 7 * Math.abs(Math.sin((x / 160) * Math.PI));
  for (let x = 0; x < w; x += 4) layer.child(div().absolute().left(S(x)).top(S(sag(x))).w(S(4)).h(S(1)).bg("#1a2a1f"));
  let i = 0;
  for (let x = 10; x < w; x += 20, i++) {
    const [, fy, r] = rnd(`${key}${i}`);
    layer.child(O(x - 2, sag(x) + 1, 4, 6, colors[i % colors.length])
      .loop("opacity", { from: 0.35, to: 1, period: 900 + fy * 1600 }));
  }
}

function fireworks(layer, w, ground, colors, key) {
  for (let i = 0; i < Math.max(3, Math.floor(w / 220)); i++) {
    const [fx, fy, r] = rnd(`${key}${i}`);
    const cx = 30 + fx * (w - 60), cy = 14 + fy * (ground * 0.35), c = colors[r % colors.length], period = 1800 + (r % 1800);
    const burst = div().absolute().inset_0().loop("opacity", { from: 0, to: 1, period });
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2;
      for (const d of [6, 11]) burst.child(O(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d, d === 6 ? 2 : 2.5, d === 6 ? 2 : 2.5, c));
    }
    burst.child(O(cx - 1, cy - 1, 3, 3, "#ffffff"));
    layer.child(burst);
  }
}

function pumpkin(x, top, k) {
  return div().absolute().left(S(x)).top(S(top))
    .child(O(-P, 2 * k - P, 14 * k + 2 * P, 10 * k + 2 * P, "#6a2e10"))
    .child(O(0, 2 * k, 14 * k, 10 * k, "#e8772e"))
    .child(O(4 * k, 2 * k, 6 * k, 10 * k, "#f39a4a"))
    .child(div().absolute().left(S(6 * k)).top(0).w(S(2 * k)).h(S(3 * k)).bg("#4a7a2a"));
}

function present(x, top, k, c) {
  return div().absolute().left(S(x)).top(S(top))
    .child(div().absolute().left(0).top(S(2 * k)).size(S(10 * k)).bg(c))
    .child(div().absolute().left(S(4 * k)).top(S(2 * k)).w(S(2 * k)).h(S(10 * k)).bg("#ffe27a"))
    .child(div().absolute().left(0).top(S(6 * k)).w(S(10 * k)).h(S(2 * k)).bg("#ffe27a"))
    .child(div().absolute().left(S(2 * k)).top(0).size(P).bg("#ffe27a"))
    .child(div().absolute().left(S(6 * k)).top(0).size(P).bg("#ffe27a"));
}

function pokeball(x, top, k) {
  const d = S(12 * k);
  return div().absolute().left(S(x)).top(S(top - 4)).size(d)
    .child(O(0, 0, d, d, "#222222"))
    .child(O(P, P, d - 2 * P, d - 2 * P, "#e3350d", [0, d / 2 - 2 * P]))
    .child(O(P, P, d - 2 * P, d - 2 * P, "#f4f4f4", [d / 2 - P, d]))
    .child(div().absolute().left(d / 2 - P).top(d / 2 - P).size(2 * P).bg("#222222"))
    .child(div().absolute().left(d / 2 - P / 2).top(d / 2 - P / 2).size(P).bg("#ffffff"));
}

// A pixel Christmas tree, base centred on x: three tiers, a star, blinking ornaments.
function xmasTree(x, floor) {
  const el = div().absolute().inset_0();
  const tiers = [[34, 22, floor - 10], [26, 18, floor - 24], [18, 16, floor - 37]]; // width, height, bottom y
  el.child(div().absolute().left(S(x - 3)).top(S(floor - 10)).w(S(6)).h(S(10)).bg("#6a4428"));
  for (const [tw, th, by] of tiers) {
    el.child(tri(x - tw / 2 - 2, by + 2, x + tw / 2 + 2, by + 2, x, by - th - 2, "#0f3a22")); // outline
    el.child(tri(x - tw / 2, by, x + tw / 2, by, x, by - th, "#1f7a3e"));
    el.child(tri(x - tw / 4, by - 2, x + tw / 8, by - 2, x - tw / 10, by - th + 4, "#2f9a50")); // lit side
  }
  const top = floor - 37 - 16;
  // star: a plus with a bright centre and four corner glints
  const sx = S(x) - 1, sy = S(top) - 6;
  const star = div().absolute().left(sx - 4).top(sy - 4).w(10).h(10).loop("opacity", { from: 0.75, to: 1, period: 900 });
  star.child(div().absolute().left(4).top(0).w(2).h(10).bg("#ffd84a"));
  star.child(div().absolute().left(0).top(4).w(10).h(2).bg("#ffd84a"));
  star.child(div().absolute().left(4).top(4).w(2).h(2).bg("#fff6c2"));
  for (const [gx, gy] of [[2, 2], [6, 2], [2, 6], [6, 6]]) star.child(div().absolute().left(gx).top(gy).w(2).h(2).bg("#ffd84a"));
  el.child(star);
  [[-10, -14, "#ff4a4a"], [8, -18, "#4ab0ff"], [-4, -28, "#ffd84a"], [10, -32, "#ff4a4a"], [-12, -6, "#c9a0ff"], [4, -42, "#4aff7a"], [-6, -38, "#4ab0ff"], [12, -8, "#ffd84a"]]
    .forEach(([dx, dy, c], i) => el.child(div().absolute().left(S(x + dx)).top(S(floor + dy)).size(S(3)).bg(c).loop("opacity", { from: 0.35, to: 1, period: 700 + i * 170 })));
  return el;
}

// A three-tier birthday cake with frosting drips and flickering candles, base centred on x.
function birthdayCake(x, floor) {
  const el = div().absolute().inset_0();
  const tiers = [[40, 12, "#f7a8c8", "#ffffff"], [30, 10, "#fff4e0", "#ff9ac0"], [20, 9, "#f7a8c8", "#ffffff"]];
  el.child(div().absolute().left(S(x - 26)).top(S(floor - 2)).w(S(52)).h(S(3)).bg("#c8d0e0")); // plate
  let y = floor - 2;
  tiers.forEach(([tw, th, body, icing], i) => {
    y -= th;
    el.child(div().absolute().left(S(x - tw / 2 - 1)).top(S(y - 1)).w(S(tw + 2)).h(S(th + 2)).bg("#8a4a62")); // outline
    el.child(div().absolute().left(S(x - tw / 2)).top(S(y)).w(S(tw)).h(S(th)).bg(body));
    el.child(div().absolute().left(S(x - tw / 2)).top(S(y)).w(S(tw)).h(S(3)).bg(icing));
    for (let k = 0; k < tw / 6; k++) el.child(div().absolute().left(S(x - tw / 2 + 2 + k * 6)).top(S(y + 3)).w(S(2)).h(S(2 + (k % 2) * 2)).bg(icing)); // drips
    for (let k = 0; k < tw / 8; k++) el.child(div().absolute().left(S(x - tw / 2 + 4 + k * 8)).top(S(y + th - 4)).size(S(2)).bg(["#7fd0ff", "#ffd84a", "#9dff8a", "#c9a0ff"][(k + i) % 4])); // sprinkles
  });
  [-6, 0, 6].forEach((dx, i) => {
    el.child(div().absolute().left(S(x + dx - 1)).top(S(y - 8)).w(S(2)).h(S(8)).bg(["#7fd0ff", "#ffd84a", "#ff7ab0"][i]));
    el.child(div().absolute().left(S(x + dx - 1)).top(S(y - 12)).w(S(2)).h(S(4)).bg("#ffb347").loop("opacity", { from: 0.5, to: 1, period: 500 + i * 130 }));
  });
  return el;
}

function festive(evs, w, h, ground) {
  const layer = div().absolute().inset_0();
  const floor = ground + 3; // where things sit on the ground line
  const spots = (key, every) => { const out = []; for (let i = 0; i < Math.max(2, Math.floor(w / every)); i++) out.push(rnd(`${key}${i}`)); return out; };
  for (const ev of evs) {
    switch (ev.name) {
      case "newyear":
        fireworks(layer, w, ground, ["#ffd86b", "#7fd0ff", "#ff7ab0", "#9dff8a"], "nyfw");
        for (const [fx, fy, r] of spots("conf", 18)) layer.child(div().absolute().top(S(4 + fy * (ground - 8))).w(S(3)).h(S(2)).bg(["#ffd86b", "#ff7ab0", "#7fd0ff", "#9dff8a"][r % 4])
          .loop("left", { from: fx * w - 8, to: fx * w + 8, period: 2000 + fy * 2000 }));
        break;
      case "july4":
        fireworks(layer, w, ground, ["#ff4a4a", "#ffffff", "#4a7dff"], "j4fw");
        break;
      case "lunar": {
        for (let x = 0; x < w; x += 4) layer.child(div().absolute().left(S(x)).top(S(3)).w(S(4)).h(S(1)).bg("#7a1a1a"));
        let i = 0;
        for (let x = 40; x < w; x += 110, i++) {
          const [, fy] = rnd(`lan${i}`);
          layer.child(div().absolute().left(S(x)).top(S(3)).w(S(1)).h(S(6)).bg("#7a1a1a"));
          layer.child(div().absolute().left(S(x - 9)).top(S(8)).w(S(19)).h(S(15)).bg("#d62a2a").loop("top", { from: 8, to: 10, period: 2500 + fy * 1500 })
            .child(div().absolute().left(0).top(S(7)).w(S(19)).h(S(1)).bg("#ffcf4a")));
          layer.child(div().absolute().left(S(x - 1)).top(S(23)).w(S(3)).h(S(5)).bg("#ffcf4a"));
        }
        break;
      }
      case "valentine":
        for (const [fx, fy, r] of spots("vh", 60)) {
          const y = 8 + fy * (ground - 24);
          layer.child(heart(fx * w, y, 1.3 + (r % 3) * 0.3, ["#ff5a8a", "#ff8fb0", "#e8335f"][r % 3]).loop("top", { from: y, to: y - 8, period: 2600 + fy * 2400 }));
        }
        break;
      case "pokemonday":
        for (const [fx, fy, r] of spots("pd", 90)) layer.child(pokeball(fx * w, floor - 7 - (r % 2), 1));
        for (const [fx, fy, r] of spots("pdconf", 24)) layer.child(div().absolute().top(S(4 + fy * (ground - 8))).w(S(3)).h(S(2)).bg(["#ffcb05", "#3d7dca", "#e3350d"][r % 3])
          .loop("left", { from: fx * w - 8, to: fx * w + 8, period: 2200 + fy * 2000 }));
        break;
      case "stpatrick":
        for (const [fx, fy, r] of spots("sp", 55)) {
          const x = fx * w, y = 8 + fy * (ground - 24);
          layer.child(div().absolute().left(S(x)).top(S(y)).loop("top", { from: y, to: y + 6, period: 2400 + fy * 2000 })
            .child(O(3, 0, 5, 5, "#3bb35a"))
            .child(O(0, 4, 5, 5, "#2f9c4c"))
            .child(O(6, 4, 5, 5, "#2f9c4c"))
            .child(div().absolute().left(S(5)).top(S(8)).w(S(1)).h(S(4)).bg("#2f7a3a")));
        }
        for (const [fx] of spots("gold", 200)) layer.child(O(fx * w, floor - 4, 9, 4, "#ffcf3a"));
        break;
      case "easter":
        for (const [fx, fy, r] of spots("egg", 70)) {
          const c = ["#f7b6cf", "#a8dcff", "#fff19a", "#c8f2b0", "#d9c2ff"][r % 5];
          layer.child(div().absolute().left(S(fx * w)).top(S(floor - 10)).w(8).h(10).child(O(0, 0, 8, 10, c)).child(O(0, 0, 8, 10, "#ffffffbb", [4, 6])));
        }
        break;
      case "halloween":
        for (const [fx, , r] of spots("pk", 120)) layer.child(pumpkin(fx * w, floor - 12 - (r % 2) * 2, 1 + (r % 3) * 0.15));
        for (const [fx, fy, r] of spots("bat", 140)) {
          const x = fx * w, y = 8 + fy * ground * 0.4;
          layer.child(div().absolute().top(S(y)).w(S(20)).h(S(9)).loop("left", { from: x - 30, to: x + 30, period: 5000 + (r % 4000) })
            .loop("top", { from: y, to: y + 5, period: 700 + (r % 400) })
            .child(tri(0, 1, 8, 3, 7, 8, "#5a3a7a"))
            .child(tri(20, 1, 12, 3, 13, 8, "#5a3a7a"))
            .child(O(7, 2, 6, 6, "#5a3a7a"))
            .child(div().absolute().left(S(8)).top(S(4)).size(S(1)).bg("#ffcf4a"))
            .child(div().absolute().left(S(11)).top(S(4)).size(S(1)).bg("#ffcf4a")));
        }
        break;
      case "thanksgiving":
        for (const [fx, , r] of spots("tgp", 160)) layer.child(pumpkin(fx * w, floor - 11, 0.9 + (r % 2) * 0.2));
        for (const [fx, fy, r] of spots("tgl", 45)) layer.child(div().absolute().top(S(6 + fy * (ground - 10))).w(S(4)).h(S(3)).bg(["#e0662c", "#f2a03a", "#c0392b"][r % 3])
          .loop("left", { from: fx * w - 10, to: fx * w + 10, period: 2600 + fy * 2600 }));
        break;
      case "christmas": {
        lights(layer, w, ["#ff4a4a", "#4aff7a", "#ffd84a", "#4ab0ff"], "xl");
        const tx = Math.round(w * 0.84);
        layer.child(xmasTree(tx, floor));
        // presents pile up under the tree in the last 10 days
        if ((ev.soon ?? 0) <= 10) [[-26, "#d62a2a"], [16, "#3a6ad6"], [30, "#2a8a4a"]].forEach(([dx, c]) => layer.child(present(tx + dx, floor - 12, 1, c)));
        for (const [fx, fy, r] of spots("xsnow", 30)) layer.child(O(0, 4 + fy * ground, 2, 2, "#ffffffcc")
          .loop("left", { from: fx * w - 5, to: fx * w + 5, period: 3000 + (r % 3000) }));
        break;
      }
      case "birthday": {
        layer.child(birthdayCake(Math.round(w * 0.16), floor));
        if (ev.today) {
          for (const [fx, fy, r] of spots("bdconf", 18)) layer.child(div().absolute().top(S(4 + fy * (ground - 8))).w(S(3)).h(S(2)).bg(["#ff7ab0", "#ffd86b", "#7fd0ff", "#9dff8a", "#c9a0ff"][r % 5])
            .loop("left", { from: fx * w - 8, to: fx * w + 8, period: 2000 + fy * 2000 }));
          for (const [dx, c] of [[-40, "#ff7ab0"], [40, "#7fd0ff"]]) {
            const bx = Math.round(w * 0.16) + dx;
            layer.child(div().absolute().left(S(bx)).w(S(12)).h(S(40)).loop("top", { from: ground - 64, to: ground - 70, period: 2400 })
              .child(O(0, 0, 12, 14, c))
              .child(div().absolute().left(S(6)).top(S(14)).w(S(1)).h(S(22)).bg("#e8eeff99")));
          }
        }
        break;
      }
      case "hanukkah": {
        lights(layer, w, ["#4a8aff", "#ffffff", "#9cc4ff"], "hl", 14);
        // a menorah on the right, lit to tonight's count (shamash in the middle)
        const mx = Math.round(w * 0.5), base = floor;
        const nights = ev.night ?? 8;
        layer.child(div().absolute().left(S(mx - 24)).top(S(base - 3)).w(S(48)).h(S(3)).bg("#d9b24a"));
        layer.child(div().absolute().left(S(mx - 1)).top(S(base - 24)).w(S(3)).h(S(22)).bg("#d9b24a"));
        for (let i = 0; i < 9; i++) {
          const x = mx - 24 + i * 6, tall = i === 4 ? 26 : 18;
          const lit = nights > 0 && (i === 4 || (i > 4 ? 9 - i : 8 - i) <= nights); // added right to left, one per night; unlit until the first night
          layer.child(div().absolute().left(S(x)).top(S(base - 3 - tall)).w(S(3)).h(S(tall - (i === 4 ? 0 : 0))).bg(i === 4 ? "#ffffff" : "#bcd4ff"));
          if (lit) layer.child(O(x, base - 3 - tall - 5, 3, 5, "#ffcf4a").loop("opacity", { from: 0.6, to: 1, period: 700 + i * 90 }));
        }
        break;
      }
    }
  }
  const banner = evs.find((e) => e.banner)?.banner;
  if (banner) layer.child(div().absolute().top(S(4)).left(S(10)).px(8).h(S(16)).rounded(2).bg("#101a3ee6").border_1().border_color("#8aa4e8").flex().items_center()
    .text_size(10.5).font_bold().text_color("#ffe9a8").child(banner));
  return layer;
}

// ---- the view -------------------------------------------------------------------

export default class PokemonAgents extends View {
  init(_p, cx) {
    this.picker = !!props()?.picker;
    if (this.picker) return this.initPicker(cx);
    this.dexView = !!props()?.dex;
    if (this.dexView) return;
    this.wrapView = !!props()?.wrap;
    if (this.wrapView) return;
    this.hofView = !!props()?.hof;
    if (this.hofView) return;
    this.startView = !!props()?.start;
    this.saveView = !!props()?.save;
    if (this.startView || this.saveView) {
      this.keys = cx.focus_handle();
      this.keys.focus();
      this.cursor = 0;
      if (this.saveView) this.initSave();
      return;
    }
    this.width = 900;
    this.height = 112;
    this.mons = {}; // address -> { x, from, target, dir, moving, start, dur, pauseUntil, mood }
    this.sprites = {}; // dex number -> meta | "loading" | { error }
    this.hover = null;
    this.lastStatus = {}; // address -> status, to hear the moment an agent finishes
    this.magick = null; // null: not checked yet
    cx.spawn(async (cx) => {
      this.magick = !!(await imageMagick());
      cx.notify();
    });
    cx.timer.every(250, (cx) => this.tick(cx));
    // Your settings (data/pokemon-agents/settings.json), then art and jingles fetched on first use.
    cx.spawn(async (cx) => {
      await loadSettings();
      cx.notify();
      if (checking()) return;
      const magick = await imageMagick();
      await ensureIcons(COUNT).catch(() => null);
      await ensureArt(magick).catch(() => null);
      await ensureTrees(magick, SCENES).catch(() => null);
      await ensureWideWeather(magick).catch(() => null);
      if (FEATURES.unown) await ensureUnown(magick).catch(() => null);
      // Other mods draw the sidebar art only once it exists (a missing image would stay blank).
      if (shared("pokemon-agents-art") !== 2) setShared("pokemon-agents-art", 2);
      cx.notify();
    });
    // Opening Herdr: a short 8-bit welcome (not again within 30 minutes, so reloads stay quiet).
    if (!checking() && FEATURES.sounds && Date.now() - (Number(shared("pokemon-agents-welcomed")) || 0) > 30 * 60 * 1000) {
      setShared("pokemon-agents-welcomed", Date.now());
      cx.timer.after(1500, () => playSfx("welcome", 0));
    }
    // Live weather, every 30 minutes.
    this.weather = shared("pokemon-agents-weather") ?? null;
    const getWeather = async (cx) => {
      try { this.weather = await fetchWeather(CONFIG.weatherPlace); setShared("pokemon-agents-weather", this.weather); cx.notify(); } catch {}
    };
    if (FEATURES.weather && !checking()) { cx.spawn(getWeather); cx.timer.every(30 * 60 * 1000, (cx) => cx.spawn(getWeather)); }
    // keys.json: "alt-shift-p": "pokemon-agents.pick" chooses the focused agent's Pokémon.
    cx.spawn(async () => {
      for (;;) {
        const c = await nextCommand();
        if (c === "wrap") { this.openWrap(); continue; }
        if (c === "start") { openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 300, height: 300, frame: "none", props: { start: true } }); continue; }
        if (c === "save") { this.openSave(); continue; }
        if (c === "healed") { this.healed(); continue; }
        if (c === "hof") { openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 600, height: 460, props: { hof: true } }); continue; }
        if (c === "dex" && FEATURES.dex) { openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 660, height: 560, props: { dex: true } }); continue; }
        if (c !== "pick") continue;
        const list = agents();
        const a = list.find((x) => x.focused) ?? list[0];
        if (a) this.openPicker(a, assign(list).ids[a.address], tagOf(a, tabsById()));
      }
    });
  }

  // Loads one Pokémon's sprites in the background; a failed one retries after a minute.
  want(id, cx, shiny = false) {
    const key = shiny ? `${id}s` : id;
    const cur = this.sprites[key];
    if (cur === "loading" || (cur && !cur.error)) return;
    if (cur?.error && Date.now() - cur.at < 60000) return;
    this.sprites[key] = "loading";
    cx.spawn(async (cx) => {
      try {
        this.sprites[key] = await loadSprite(id, shiny);
      } catch (e) {
        this.sprites[key] = { error: String(e?.message ?? e), at: Date.now() };
      }
      cx.notify();
    });
  }

  // Agents that closed hand their Pokémon (level, shiny and all) to the PC box.
  boxClosed(list, now) {
    this.started ??= now;
    this.missing ??= {};
    if (now - this.started < BOX_AFTER) return; // just launched: agents may still be appearing
    const live = new Set(list.map((a) => a.pane).filter(Boolean));
    const picks = savedPicks();
    const xp = obj(XP_KEY), shinies = obj(SHINY_KEY);
    const gone = [];
    for (const pane of Object.keys(xp)) {
      if (live.has(pane)) { delete this.missing[pane]; continue; }
      this.missing[pane] ??= now;
      if (now - this.missing[pane] >= BOX_AFTER) gone.push(pane);
    }
    if (!gone.length) return;
    const box = Array.isArray(shared(BOX_KEY)) ? [...shared(BOX_KEY)] : [];
    for (const pane of gone) {
      // xp 0 counts too: a freshly caught one stays caught
      if (picks[pane]) box.push({ id: picks[pane], xp: xp[pane], shiny: !!shinies[pane], tag: this.tags?.[pane] ?? null, at: now });
      delete xp[pane]; delete shinies[pane]; delete this.missing[pane];
    }
    const fin = obj(FINAL_KEY);
    if (gone.some((p) => fin[p])) { for (const p of gone) delete fin[p]; setShared(FINAL_KEY, { ...fin }); }
    const seen = obj(TURN_KEY);
    for (const pane of gone) delete seen[pane];
    setShared(TURN_KEY, { ...seen });
    setShared(BOX_KEY, box.slice(-BOX_MAX));
    setShared(XP_KEY, { ...xp });
    setShared(SHINY_KEY, { ...shinies });
  }

  // A new agent takes a Pokémon out of the box: the one from the same space first, else the highest level.
  unbox(list, fresh) {
    let box = Array.isArray(shared(BOX_KEY)) ? [...shared(BOX_KEY)] : [];
    if (!box.some((m) => !m.retired)) return;
    const xp = obj(XP_KEY), shinies = obj(SHINY_KEY);
    for (const pane of Object.keys(fresh)) {
      if (!box.some((m) => !m.retired)) break; // retired ones only come back if you swap them in yourself
      const a = list.find((x) => x.pane === pane);
      const tag = a?.space_name ?? null;
      // same space first, then the highest level
      const score = (m) => (m.retired ? -1e12 : 0) + (tag && m.tag === tag ? 1e9 : 0) + m.xp;
      const i = box.reduce((best, m, k) => (score(m) > score(box[best]) ? k : best), 0);
      const [m] = box.splice(i, 1);
      fresh[pane] = m.id;
      xp[pane] = m.xp;
      if (m.shiny) shinies[pane] = true;
      this.unboxed ??= new Set();
      this.unboxed.add(pane);
    }
    setShared(BOX_KEY, box);
    setShared(XP_KEY, { ...xp });
    setShared(SHINY_KEY, { ...shinies });
  }

  // A fully evolved Pokémon that has been on the team ROTATE_DAYS retires to the PC box, and its
  // agent starts over with a new base-form Pokémon at Lv 5, so the Pokédex keeps filling up.
  rotate(list, ids, tabs, now) {
    if (!FEATURES.rotate || !FEATURES.levels || checking()) return;
    const had = shared(FINAL_KEY);
    const first = !had || typeof had !== "object"; // first run: date the team from when each species joined the Pokédex
    const fin = first ? {} : { ...had };
    const dex = obj(DEX_KEY);
    let changed = first;
    for (const a of list) {
      if (!a.pane || !ids[a.address]) continue;
      const id = ids[a.address];
      if (!isFinal(id)) { if (fin[a.pane]) { delete fin[a.pane]; changed = true; } continue; }
      if (fin[a.pane]?.id !== id) { fin[a.pane] = { id, since: first ? Math.min(now, dex[id]?.first ?? now) : now }; changed = true; }
    }
    // One at a time, and never in the middle of a turn.
    const due = list.find((a) => a.pane && fin[a.pane] && a.status !== "working" && !FAINTED.has(a.pane) && now - fin[a.pane].since >= ROTATE_DAYS * 864e5);
    if (due) {
      const old = ids[due.address];
      const next = newcomer(`${due.pane}:rotate:${now}`, new Set(Object.values(ids)));
      if (next) {
        const xp = obj(XP_KEY), shinies = obj(SHINY_KEY);
        const oldXp = xp[due.pane] || 0, wasShiny = !!shinies[due.pane];
        const box = Array.isArray(shared(BOX_KEY)) ? [...shared(BOX_KEY)] : [];
        box.push({ id: old, xp: oldXp, shiny: wasShiny, tag: due.space_name ?? null, at: now, retired: true });
        xp[due.pane] = 0;
        const shiny = FEATURES.shiny && hash(`${due.pane}:${next}:shiny`) % shinyOdds() === 0;
        if (shiny) shinies[due.pane] = true; else delete shinies[due.pane];
        savePicks({ [due.pane]: next });
        setShared(BOX_KEY, box.slice(-BOX_MAX));
        setShared(XP_KEY, { ...xp });
        setShared(SHINY_KEY, { ...shinies });
        delete fin[due.pane];
        changed = true;
        ids[due.address] = next;
        this.meet(next, shiny);
        const tr = trainer();
        saveTrainer({ ...tr, retired: (tr.retired || 0) + 1 });
        notify({
          title: `${wasShiny ? "★ " : ""}${nameOf(old)} is taking a well-earned rest`,
          body: `After a week fully evolved, ${tagOf(due, tabs)}'s ${nameOf(old)} (Lv ${levelOf(oldXp)}) moved to the PC box. ${shiny ? "★ " : ""}${nameOf(next)} joined the team at Lv 5.`,
          level: "success",
          icon: sqIcon(next),
          timeout: 15000,
          action: { name: "pane.focus", args: { pane: due.pane } },
        });
        if (FEATURES.sounds) playSfx("caught", 0); else playCry(next).catch(() => null);
      }
    }
    if (changed) setShared(FINAL_KEY, fin);
  }

  meet(id, shiny) {
    if (!FEATURES.dex) return;
    const dex = obj(DEX_KEY);
    const cur = dex[id] ?? { n: 0, shiny: false, first: Date.now() };
    setShared(DEX_KEY, { ...dex, [id]: { ...cur, n: cur.n + 1, shiny: cur.shiny || shiny } });
  }

  gainXp(a, id, tabs) {
    const xp = obj(XP_KEY);
    const before = levelOf(xp[a.pane]);
    const n = (xp[a.pane] || 0) + XP_PER_TURN;
    setShared(XP_KEY, { ...xp, [a.pane]: n });
    const tr = trainer();
    tr.tasks += 1;
    tr.days = { ...tr.days, [dayKey()]: (tr.days?.[dayKey()] || 0) + 1 };
    if (FEATURES.legends && tr.tasks >= tr.nextLegendAt) { tr.legendPending = true; tr.nextLegendAt = nextLegendAfter(tr.tasks); }
    saveTrainer(tr);
    const level = levelOf(n);
    if (level === before) return id;
    if (FEATURES.sounds) playSfx("levelup");
    { const t3 = trainer(); const wk = this.week(t3); saveTrainer({ ...t3, week: { ...wk, levels: { ...wk.levels, [a.pane]: (wk.levels?.[a.pane] ?? 0) + 1 } } }); }
    const options = EVOLVES[id];
    if (!options?.length) return id;
    const [next, at] = options[hash(`${a.pane}:evo`) % options.length];
    if (level < at || !(next >= 1 && next <= COUNT)) return id;
    savePicks({ [a.pane]: next });
    this.meet(next, isShiny(a.pane));
    { const t2 = trainer(); t2.evolutions += 1; const wk = this.week(t2); t2.week = { ...wk, evolutions: [...wk.evolutions, `${nameOf(id)} → ${nameOf(next)}`] }; saveTrainer(t2); }
    notify({
      title: `What? ${nameOf(id)} is evolving!`,
      body: `${tagOf(a, tabs)}'s ${nameOf(id)} evolved into ${nameOf(next)}! (Lv ${level})`,
      level: "success",
      icon: sqIcon(next),
      timeout: 12000,
      action: a.pane ? { name: "pane.focus", args: { pane: a.pane } } : undefined,
    });
    if (FEATURES.sounds) playSfx("evolved", 0); else playCry(next).catch(() => null);
    return next;
  }

  // Each space wears its own theme (settings.json "spaceLooks").
  applySpaceLook() {
    if (!FEATURES.spaceLooks) return;
    const space = spaces().find((s) => s.active);
    if (!space) return;
    const looks = CONFIG.spaceLooks ?? {};
    const look = looks[space.name] ?? looks["*"];
    if (!look || look === this.look) return;
    this.look = look;
    run("app.theme", { name: look });
  }

  // XP from herdr-core's own turn counter, so turns finished while this strip wasn't
  // ticking (window closed, mod reloading, fast flips between ticks) still count.
  syncTurns(list, ids, tabs) {
    const turns = {};
    for (const t of terminals()) if (typeof t.turn === "number") turns[t.address] = t.turn;
    const seen = obj(TURN_KEY), xp = obj(XP_KEY);
    let changed = false;
    for (const a of list) {
      if (!a.pane || !ids[a.address] || turns[a.address] === undefined) continue;
      const finished = Math.max(0, turns[a.address] - (a.status === "working" ? 1 : 0));
      if (seen[a.pane] === undefined) {
        seen[a.pane] = this.unboxed?.has(a.pane) ? finished : Math.min(xp[a.pane] || 0, finished);
        changed = true;
      }
      let id = ids[a.address];
      while (seen[a.pane] < finished) {
        seen[a.pane] += 1;
        id = this.gainXp(a, id, tabs) ?? id;
        changed = true;
      }
      if (seen[a.pane] > finished) { seen[a.pane] = finished; changed = true; } // terminal restarted
    }
    if (changed) setShared(TURN_KEY, { ...seen });
    return turns;
  }

  // ---- today's wild Pokémon ----

  // Picks today's wild one (or a legendary when a milestone was hit) and walks it around. True when it moved.
  wildTick(now, lo, hi) {
    const day = dayKey();
    let w = shared(WILD_KEY);
    const tr = trainer();
    if (!w || w.day !== day || (tr.legendPending && (w.caught || !w.legend))) {
      let id, legend = false;
      if (FEATURES.legends && tr.legendPending) {
        const left = [...LEGENDS].filter((x) => !(tr.legends ?? []).includes(x));
        id = left.length ? left[hash(`${day}:${tr.tasks}`) % left.length] : [...LEGENDS][hash(day) % LEGENDS.size];
        legend = true;
        saveTrainer({ ...tr, legendPending: false });
      } else {
        id = (hash(`wild:${day}`) % COUNT) + 1;
        for (let i = 0; i < COUNT && LEGENDS.has(id); i++) id = (id % COUNT) + 1;
      }
      const start = new Date(); start.setHours(9, 0, 0, 0);
      const at = legend ? now : start.getTime() + (hash(`wildat:${day}`) % (7 * 3600)) * 1000; // sometime 9am-4pm
      w = { day, id, shiny: hash(`wildshiny:${day}:${id}`) % shinyOdds() === 0, at, legend, caught: false, announced: false };
      setShared(WILD_KEY, w);
      this.wm = null;
    }
    const visible = !w.caught && now >= w.at;
    if (!visible) return false;
    if (!w.announced) {
      setShared(WILD_KEY, { ...w, announced: true });
      notify({
        title: w.legend ? `A legendary ${nameOf(w.id)} appeared!` : `A wild ${w.shiny ? "★ " : ""}${nameOf(w.id)} appeared!`,
        body: "It's wandering along the bottom strip. Click it to catch it.",
        level: "info", icon: sqIcon(w.id), timeout: 15000,
      });
      if (FEATURES.sounds) playCry(w.id).catch(() => null);
    }
    if (this.magick) this.want(w.id, this.cxRef, w.shiny);
    let m = this.wm;
    if (!m) m = this.wm = { x: rand(lo, hi), from: 0, target: 0, dir: "l", moving: false, start: 0, dur: 0, pauseUntil: now + 1500 };
    if (this.catchAt) return false;
    if (m.moving) {
      if (now - m.start >= m.dur) { m.moving = false; m.x = m.target; m.pauseUntil = now + rand(2000, 6000); return true; }
      return false;
    }
    if (now < m.pauseUntil || hi <= lo) return false;
    let target = clamp(rand(lo, hi), lo, hi);
    if (Math.abs(target - m.x) < 60) target = clamp(m.x + (target >= m.x ? 80 : -80), lo, hi);
    m.from = m.x; m.target = target; m.dir = target > m.x ? "r" : "l"; m.start = now; m.dur = (Math.abs(target - m.x) / 45) * 1000; m.moving = true;
    return true;
  }

  // Click: throw a Poké Ball; after a couple of wobbles it's caught and goes to the PC box.
  catchWild(cx) {
    const w = shared(WILD_KEY);
    if (!w || w.caught || this.catchAt) return;
    this.catchAt = Date.now();
    if (this.wm) { this.wm.x = this.wm.moving ? this.wm.x : this.wm.x; this.wm.moving = false; }
    cx.notify();
    cx.timer.after(1800, (cx) => {
      this.catchAt = null;
      const box = Array.isArray(shared(BOX_KEY)) ? [...shared(BOX_KEY)] : [];
      box.push({ id: w.id, xp: 0, shiny: !!w.shiny, tag: null, at: Date.now() });
      setShared(BOX_KEY, box.slice(-BOX_MAX));
      setShared(WILD_KEY, { ...w, caught: true });
      this.meet(w.id, !!w.shiny);
      const tr = trainer();
      const wk = this.week(tr);
      saveTrainer({ ...tr, week: { ...wk, caught: [...wk.caught, `${w.shiny ? "★ " : ""}${nameOf(w.id)}`] }, caught: (tr.caught || 0) + 1, shinyOwned: tr.shinyOwned || !!w.shiny, legends: w.legend ? [...(tr.legends ?? []), w.id] : tr.legends ?? [] });
      notify({
        title: `Gotcha! ${w.shiny ? "★ " : ""}${nameOf(w.id)} was caught!`,
        body: "It's in your PC box. Swap it onto your team from the Pokédex (Cmd+Shift+X).",
        level: "success", icon: sqIcon(w.id), timeout: 12000,
      });
      if (FEATURES.sounds) playSfx("caught", 0);
      this.wm = null;
      cx.notify();
    });
  }

  // ---- fainted agents and the Pokémon Center ----

  // An agent whose program exited (its pane is back at a bare shell) has fainted.
  // While agents run, remember which Hermes session each pane holds (from Hermes' per-terminal
  // notes in ~/.hermes/terminal-sessions, if you use Hermes) so healing can resume that exact chat.
  watchFaint(list, now) {
    if (!FEATURES.fainted || checking()) return false;
    if (now - (this.faintAt ?? 0) < 2000) return false;
    this.faintAt = now;
    // remembered in shared state, so a reload or restart still knows who fainted
    this.ran ??= { ...obj("pokemon-agents-ran") };
    this.faintInfo ??= { ...obj("pokemon-agents-faint-info") };
    const ranKey = JSON.stringify(this.ran);
    const terms = Object.fromEntries(terminals().map((t) => [t.address, t]));
    const fgOf = (addr) => String(terms[addr]?.foreground?.name ?? "").replace(/^.*\//, "");
    for (const a of list) {
      if (!a.pane || a.fainted) continue;
      const fg = fgOf(a.address);
      if (!fg || SHELLS.has(fg)) continue;
      this.ran[a.pane] = a.program?.key || fg;
      this.faintInfo[a.pane] = { address: a.address, tab: a.tab, tab_name: a.tab_name, space_name: a.space_name };
      const t = terms[a.address];
      if ((a.program?.key === "hermes" || /python|hermes/i.test(fg)) && t?.foreground?.pid && now - (this.sessAt?.[a.pane] ?? 0) > 60000) this.noteSession(a.pane, t.foreground.pid);
    }
    // A pane that ran an agent and is now back at a bare shell: fainted. A closed pane is forgotten.
    const panesNow = new Map(panes().map((p) => [p.pane, p]));
    let changed = false;
    for (const pane of Object.keys(this.ran)) {
      const p = panesNow.get(pane);
      if (!p) { delete this.ran[pane]; if (FAINTED.delete(pane)) changed = true; continue; }
      const fg = fgOf(p.terminal);
      const down = terms[p.terminal]?.state === "live" && (!fg || SHELLS.has(fg));
      if (down && !FAINTED.has(pane)) { FAINTED.add(pane); changed = true; }
      if (!down && FAINTED.delete(pane)) changed = true;
      if (p.focused !== this.faintInfo[pane]?.focused && this.faintInfo[pane]) this.faintInfo[pane].focused = p.focused;
    }
    if (JSON.stringify(this.ran) !== ranKey) {
      for (const k of Object.keys(this.faintInfo)) if (!this.ran[k]) delete this.faintInfo[k];
      setShared("pokemon-agents-ran", { ...this.ran });
      setShared("pokemon-agents-faint-info", { ...this.faintInfo });
    }
    return changed;
  }

  // Agents plus fainted ones (whose program exited, so Herdr no longer lists them as agents).
  withFainted(list) {
    if (!FEATURES.fainted || !FAINTED.size) return list;
    const have = new Set(list.map((a) => a.pane));
    const extra = [];
    for (const pane of FAINTED) {
      if (have.has(pane)) continue;
      const info = this.faintInfo?.[pane];
      if (info) extra.push({ ...info, pane, status: "idle", fainted: true, focused: !!info.focused });
    }
    return extra.length ? [...list, ...extra] : list;
  }

  noteSession(pane, pid) {
    this.sessAt ??= {};
    this.sessAt[pane] = Date.now();
    exec("ps", ["-o", "tty=", "-p", String(pid)]).then(async (r) => {
      const tty = r.stdout.trim();
      if (!tty || tty === "??") return;
      const crumb = `${home()}/.hermes/terminal-sessions/tty-dev-${tty}`;
      const id = JSON.parse(await fsp.readFile(crumb, "utf8"))?.session_id;
      if (id && obj("pokemon-agents-sessions")[pane] !== id) setShared("pokemon-agents-sessions", { ...obj("pokemon-agents-sessions"), [pane]: id });
    }).catch(() => null);
  }

  // Click a fainted Pokémon: off to the Pokémon Center. Agents that can pick up where they left off
  // are restarted that way (Hermes resumes the exact session it had in this pane); others get a heal
  // and a focused pane, and you start them yourself.
  heal(a, id, cx) {
    const ran = this.ran?.[a.pane] ?? "";
    const session = obj("pokemon-agents-sessions")[a.pane];
    const cmd = session ? `hermes --resume ${session}` : RESUME[ran] ?? null;
    if (cmd) {
      const hc = `${home()}/.local/bin/hc`;
      exec(hc, ["send", a.address, cmd]).catch(() => exec("hc", ["send", a.address, cmd]).catch(() => null));
    }
    FAINTED.delete(a.pane);
    if (FEATURES.sounds) playSfx("heal", 0); // "Pokémon Healed" (Diamond & Pearl sound library)
    notify({ title: `${nameOf(id)} was healed at the Pokémon Center!`, body: cmd ? `Restarting ${tagOf(a, tabsById())}: ${cmd}` : `${tagOf(a, tabsById())} is ready: start your agent again.`, level: "success", icon: sqIcon(id), timeout: 8000 });
    run("pane.focus", { pane: a.pane });
    cx.notify();
  }


  // ---- the Hall of Fame (dialog, props { hof: true }) ----
  renderHof(cx) {
    const tr = trainer();
    const entry = (tr.hof ?? [])[(tr.hof ?? []).length - 1];
    return v_flex().id("hof").size_full().p(20).gap(14).items_center().bg("#1a1608").text_color("#fff6d8").border_2().border_color("#ffd24a")
      .child(div().text_size(11).font_semibold().text_color("#ffd24a").child("HALL OF FAME"))
      .child(div().text_size(18).font_bold().child("Welcome to the Hall of Fame!"))
      .child(div().text_size(11.5).text_color("#e8d8a0").child(entry ? `Champion ${CONFIG.trainerName} · ${entry.date}` : "Become Champion to enter."))
      .child(h_flex().flex_wrap().justify_center().gap(14).children((entry?.team ?? []).map((m) => v_flex().items_center().gap(2).w(90)
        .child(div().w(64).h(64).rounded(2).border_1().border_color("#ffd24a88").bg("#2a2410").flex().items_center().justify_center()
          .child(image(sqIcon(m.id)).w(56).h(56)))
        .child(div().text_size(11.5).font_semibold().child(`${m.shiny ? "★ " : ""}${nameOf(m.id)}`))
        .child(div().text_size(10).text_color("#e8d8a0").child(`Lv ${m.level}`)))))
      .child(div().text_size(10.5).text_color("#c8b880").child("New Game+ is on: Johto badges unlocked, shinies are now 1 in 50."));
  }

  // ---- the Friday wrap-up ----

  // Weekly counters live on the trainer record and reset each Monday.
  week(tr) {
    const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const start = dayKey(d);
    if (tr.week?.start === start) return tr.week;
    return { start, levels: {}, evolutions: [], caught: [], badges: [] };
  }

  // New badges get a toast; Friday from 3pm the wrap-up opens once.
  checkMilestones(now) {
    if (checking() || now - (this.mileAt ?? 0) < 5000) return;
    this.mileAt = now;
    const tr = trainer();
    const wk = this.week(tr);
    const had = tr.badgesEarned;
    const earned = { ...(had ?? {}) };
    const x = dexCounts();
    let dirty = !tr.week || tr.week.start !== wk.start;
    const best = Math.max(tr.bestStreak ?? 0, streakOf(tr.days));
    if (best !== (tr.bestStreak ?? 0)) { tr.bestStreak = best; dirty = true; }
    const award = (key, title, body, icon, sound) => {
      earned[key] = dayKey();
      dirty = true;
      if (!had) return; // first run just records what's already done
      wk.badges = [...wk.badges, key.replace(/^e4:/, "Elite Four ")];
      notify({ title, body, level: "success", icon, timeout: 15000 });
      if (FEATURES.sounds) playSfx(sound, 0);
    };
    for (const b of BADGES) if (b.has(tr, x) && !earned[b.name]) award(b.name, `You earned the ${b.name} Badge!`, b.what, badgeArt(b.img), "badge");
    const all8 = BADGES.every((b) => earned[b.name]);
    if (all8) for (const e of ELITE_FOUR) if (e.has(tr, x) && !earned[`e4:${e.name}`]) award(`e4:${e.name}`, `You defeated Elite Four ${e.name}!`, e.what, typeArt(e.type), "elite");
    let crowned = false;
    if (all8 && ELITE_FOUR.every((e) => earned[`e4:${e.name}`]) && !tr.champion) {
      tr.champion = dayKey();
      crowned = !!had;
      dirty = true;
      const list = agents();
      const { ids } = assign(list);
      const xp = obj(XP_KEY);
      tr.hof = [...(tr.hof ?? []), { date: dayKey(), team: list.filter((a) => a.pane && ids[a.address]).map((a) => ({ id: ids[a.address], level: levelOf(xp[a.pane]), shiny: isShiny(a.pane) })) }];
    }
    if (tr.champion) for (const b of JOHTO) if (b.has(tr, x) && !earned[b.name]) award(b.name, `You earned the ${b.name} Badge!`, `New Game+ · ${b.what}`, badgeArt(b.img), "badge");
    const d = new Date();
    const wrapDue = FEATURES.wrapup && d.getDay() === 5 && d.getHours() >= 15 && tr.wrapShown !== wk.start;
    if (dirty || wrapDue) saveTrainer({ ...tr, week: wk, badgesEarned: earned, wrapShown: wrapDue ? wk.start : tr.wrapShown });
    if (wrapDue) this.openWrap();
    if (crowned) {
      if (FEATURES.sounds) playSfx("halloffame", 0);
      openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 600, height: 460, props: { hof: true } });
    }
  }

  openWrap() {
    openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 560, height: 520, props: { wrap: true } });
  }

  // ---- Start menu (keys.json "cmd-shift-m": "pokemon-agents.start") ----
  startAction(item) {
    closeOverlay(props()?.overlay);
    if (item.id === "dex" || item.id === "card") openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 660, height: 560, props: { dex: true } });
    else if (item.id === "party") run("mod.open", { name: "picker" });
    else if (item.id === "bag") { run("layout.show", { id: "panel" }); run("layout.select", { stack: "panel-body", child: "files" }); }
    else if (item.id === "save") this.openSave();
    else if (item.id === "wrap") this.openWrap();
    else if (item.id === "option") run("app.settings");
  }

  renderStart(cx) {
    const name = (CONFIG.trainerName && CONFIG.trainerName !== "Trainer" ? CONFIG.trainerName : "Trainer").toUpperCase();
    const items = START_ITEMS.map((it) => (it.id === "card" ? { ...it, label: name } : it));
    const pick = (i) => { this.cursor = i; cx.notify(); };
    const row = (it, i) => h_flex().id(`start-${it.id}`).h(26).pl(22).relative().items_center().cursor_pointer()
      .on_hover((on) => { if (on && this.cursor !== i) pick(i); })
      .on_click(() => this.startAction(it))
      .when(this.cursor === i, (el) => el.child(div().absolute().left(8).font_family(PIXEL).text_size(10).text_color("#404040").child("▶")))
      .child(div().font_family(PIXEL).text_size(10).text_color("#404040").child(it.label));
    const help = items[this.cursor]?.help ?? "";
    return v_flex().id("start-menu").size_full().p(6).gap(6).track_focus(this.keys)
      .on_key_down((e, cx) => {
        if (e.key === "down") pick((this.cursor + 1) % items.length);
        else if (e.key === "up") pick((this.cursor + items.length - 1) % items.length);
        else if (e.key === "enter" || e.key === "space") this.startAction(items[this.cursor]);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else return;
        cx.stop_propagation();
      })
      .child(emeraldFrame(v_flex().py(6).children(items.map(row))).flex_1())
      .child(emeraldFrame(div().px(10).py(8).font_family(PIXEL).text_size(8).text_color("#404040").child(help)).h(48));
  }

  // ---- Save the game: the Friday close-out (closes the spaces you tick) ----
  openSave() {
    openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 520, height: 470, frame: "none", props: { save: true } });
  }

  initSave() {
    // Every space is ticked, except one where an agent is still working.
    const busy = new Set(agents().filter((a) => a.status === "working").map((a) => a.space));
    this.closing = Object.fromEntries(spaces().map((sp) => [sp.id, !busy.has(sp.id)]));
    this.stage = "ask"; // ask -> saving -> saved
  }

  async saveGame(cx) {
    const ids = Object.entries(this.closing).filter(([, on]) => on).map(([id]) => id);
    this.stage = "saving";
    cx.notify();
    await new Promise((res) => cx.timer.after(1400, res));
    for (const id of ids) run("space.close", { id, confirmed: true });
    const tr = trainer();
    saveTrainer({ ...tr, lastSave: Date.now(), saves: (tr.saves ?? 0) + 1 });
    if (FEATURES.sounds) playSfx("save", 0);
    this.stage = "saved";
    this.closedCount = ids.length;
    cx.notify();
    cx.timer.after(2600, () => closeOverlay(props()?.overlay));
  }

  renderSave(cx) {
    const tr = trainer();
    const wk = this.week(tr);
    const name = CONFIG.trainerName && CONFIG.trainerName !== "Trainer" ? CONFIG.trainerName : "Trainer";
    const got = Object.keys(tr.badgesEarned ?? {}).length;
    const seen = Object.keys(obj(DEX_KEY)).length;
    const d0 = new Date(`${wk.start}T12:00:00`);
    let week = 0;
    for (let i = 0; i < 5; i++) { const d = new Date(d0); d.setDate(d0.getDate() + i); week += tr.days?.[dayKey(d)] ?? 0; }
    const txt = (t, size = 9, color = "#404040") => div().font_family(PIXEL).text_size(size).text_color(color).child(t);
    const line = (k, v) => h_flex().justify_between().gap(16).child(txt(k, 9, "#4860a8")).child(txt(v));
    const sp = spaces();
    const working = new Set(agents().filter((a) => a.status === "working").map((a) => a.space));
    const count = (id) => agents().filter((a) => a.space === id).length;
    const picked = Object.values(this.closing ?? {}).filter(Boolean).length;
    const info = emeraldFrame(v_flex().px(12).py(9).gap(7)
      .child(line("PLAYER", name.toUpperCase()))
      .child(line("BADGES", String(got)))
      .child(line("POKéDEX", String(seen)))
      .child(line("THIS WEEK", `${week} TASKS`)));
    const list = emeraldFrame(v_flex().px(10).py(8).gap(5)
      .child(txt("CLOSE THESE SPACES:", 8, "#4860a8"))
      .children(sp.map((s) => h_flex().id(`save-${s.id}`).gap(8).items_center().cursor_pointer()
        .on_click(() => { if (this.stage === "ask") { this.closing[s.id] = !this.closing[s.id]; cx.notify(); } })
        .child(div().size(11).flex_none().rounded(2).border_2().border_color("#4a5868").bg(this.closing?.[s.id] ? "#4a5868" : "#f8f8f0"))
        .child(txt(s.name, 9))
        .child(txt(`${count(s.id)} POKéMON`, 7, "#888888"))
        .when(working.has(s.id), (el) => el.child(txt("STILL BATTLING", 7, "#e05038"))))));
    const message = this.stage === "saving" ? "SAVING...\nDON'T TURN OFF THE POWER."
      : this.stage === "saved" ? `${name.toUpperCase()} SAVED THE GAME.\n${this.closedCount} SPACE${this.closedCount === 1 ? "" : "S"} CLOSED. YOUR TEAM IS IN THE PC.`
      : picked ? `WOULD YOU LIKE TO SAVE THE GAME?\n${picked} SPACE${picked === 1 ? "" : "S"} WILL CLOSE.` : "WOULD YOU LIKE TO SAVE THE GAME?\nNO SPACES TICKED.";
    const choice = (id, label, i, act) => h_flex().id(`save-${id}`).h(24).pl(20).relative().items_center().cursor_pointer()
      .on_hover((on) => { if (on && this.cursor !== i) { this.cursor = i; cx.notify(); } })
      .on_click(act)
      .when(this.cursor === i, (el) => el.child(div().absolute().left(6).font_family(PIXEL).text_size(9).text_color("#404040").child("▶")))
      .child(txt(label));
    const yes = () => { if (picked) this.saveGame(cx); };
    const no = () => closeOverlay(props()?.overlay);
    return v_flex().id("save-screen").size_full().p(6).gap(6).rounded(8).bg("#0c1430").border_1().border_color("#8aa4e8aa").track_focus(this.keys)
      .on_key_down((e, cx) => {
        if (this.stage !== "ask") return;
        if (e.key === "up" || e.key === "down") { this.cursor = this.cursor ? 0 : 1; cx.notify(); }
        else if (e.key === "enter" || e.key === "space") (this.cursor ? no : yes)();
        else if (e.key === "escape") no();
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().gap(6).items_start()
        .child(info.w(250))
        .child(list.flex_1()))
      .child(div().flex_1())
      .child(h_flex().gap(6).items_end()
        .child(emeraldFrame(v_flex().px(12).py(10).gap(8).children(message.split("\n").map((l) => txt(l)))).flex_1().h(66))
        .when(this.stage === "ask", (el) => el.child(emeraldFrame(v_flex().py(5).w(86)
          .child(choice("yes", "YES", 0, yes))
          .child(choice("no", "NO", 1, no))))));
  }

  // The sidebar's Heal button sent an agent to the Pokémon Center (shared "pokemon-agents-healing").
  healed() {
    const h = shared("pokemon-agents-healing");
    if (!h?.address) return;
    const list = agents();
    const a = list.find((x) => x.address === h.address);
    const id = a ? assign(list).ids[a.address] : null;
    if (FEATURES.sounds) playSfx("heal", 0);
    notify({
      title: "Pokémon Center",
      body: `${id ? nameOf(id) : "Your Pokémon"} is healing: compacting its memory.`,
      level: "success",
      icon: id ? sqIcon(id) : undefined,
      timeout: 8000,
    });
  }

  renderWrap(cx) {
    const tr = trainer();
    const wk = this.week(tr);
    const days = [];
    const d0 = new Date(`${wk.start}T12:00:00`);
    for (let i = 0; i < 5; i++) { const d = new Date(d0); d.setDate(d0.getDate() + i); days.push([["Mon", "Tue", "Wed", "Thu", "Fri"][i], tr.days?.[dayKey(d)] ?? 0]); }
    const total = days.reduce((n, [, c]) => n + c, 0);
    const best = Math.max(1, ...days.map(([, c]) => c));
    const list = agents();
    const { ids } = assign(list);
    const team = list.filter((a) => a.pane && ids[a.address]);
    const xp = obj(XP_KEY);
    const box = (el) => el.rounded(2).border_1().border_color("#8aa4e8aa").bg("#101a3e");
    const line = (k, v) => h_flex().gap(8).child(div().w(110).text_size(11).text_color("#9fb0d8").child(k)).child(div().flex_1().text_size(11.5).child(v));
    return v_flex().id("wrapup").size_full().min_h(0).p(18).gap(12).bg("#0c1430").text_color("#e8eeff")
      .child(h_flex().justify_between().items_center()
        .child(v_flex().gap(2)
          .child(div().text_size(15).font_bold().child("Weekly wrap-up"))
          .child(div().text_size(11.5).text_color("#9fb0d8").child(`Week of ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d0.getMonth()]} ${d0.getDate()} · close your spaces, your team waits in the PC box`)))
        .child(div().text_size(11).text_color("#7f8fb8").child("Esc")))
      .child(box(v_flex().p(10).gap(6))
        .child(div().text_size(11).font_semibold().text_color("#9fb0d8").child(`${total} TASKS THIS WEEK`))
        .child(h_flex().gap(10).items_end().h(70).children(days.map(([label, c]) => v_flex().items_center().gap(2).w(44)
          .child(div().text_size(10).child(String(c)))
          .child(div().w(18).h(Math.max(2, Math.round((c / best) * 44 / 2) * 2)).bg("#7fb8ff"))
          .child(div().text_size(10).text_color("#9fb0d8").child(label))))))
      .child(box(v_flex().p(10).gap(5))
        .child(line("Evolutions", wk.evolutions.length ? wk.evolutions.join(" · ") : "none this week"))
        .child(line("Caught", wk.caught.length ? wk.caught.join(", ") : "nothing yet"))
        .child(line("New badges", wk.badges.length ? wk.badges.map((b) => `${b} Badge`).join(", ") : "none this week"))
        .child(line("Streak", `${streakOf(tr.days)} workday${streakOf(tr.days) === 1 ? "" : "s"}`)))
      .child(h_flex().id("wrap-save").justify_center().py(7).rounded(2).bg("#f8f8f0").border_2().border_color("#4a5868").cursor_pointer()
        .hover((st) => st.bg("#ffffff"))
        .on_click(() => { closeOverlay(props()?.overlay); this.openSave(); })
        .child(div().font_family(PIXEL).text_size(9).text_color("#404040").child("SAVE THE GAME AND CLOSE THE WEEK")))
      .child(box(v_flex().p(10).gap(6)).flex_1().min_h(0)
        .child(div().text_size(11).font_semibold().text_color("#9fb0d8").child("YOUR TEAM"))
        .child(div().overflow_y_scrollbar().child(h_flex().flex_wrap().gap(10).children(team.map((a) => {
          const id = ids[a.address];
          const up = wk.levels?.[a.pane] ?? 0;
          return h_flex().gap(6).items_center()
            .child(image(sqIcon(id)).w(28).h(28).flex_none())
            .child(v_flex()
              .child(div().text_size(11.5).font_semibold().child(monLabel(id, a.pane)))
              .child(div().text_size(10).text_color(up ? "#9fe08a" : "#9fb0d8").child(up ? `+${up} level${up === 1 ? "" : "s"} this week` : tagOf(a, tabsById()))));
        })))));
  }

  tick(cx) {
    this.cxRef = cx;
    const now = Date.now();
    const list = this.withFainted(agents());
    const tabs = tabsById();
    const { ids, fresh } = assign(list);
    if (FEATURES.levels) this.boxClosed(list, now);
    if (Object.keys(fresh).length && FEATURES.levels) {
      this.unbox(list, fresh);
      for (const a of list) if (a.pane && fresh[a.pane]) ids[a.address] = fresh[a.pane]; // so the Pokédex doesn't log the pick it replaced
    }
    if (Object.keys(fresh).length) {
      savePicks(fresh); // keeps new agents' Pokémon stable
      // A new agent: 1 in 100 is shiny; either way it goes in the Pokédex.
      const shinies = obj(SHINY_KEY);
      let rolled = false;
      for (const [pane, id] of Object.entries(fresh)) {
        if (this.unboxed?.has(pane)) continue; // an old friend back from the box
        if (FEATURES.shiny && hash(`${pane}:shiny`) % shinyOdds() === 0) { shinies[pane] = true; rolled = true; }
        this.meet(id, !!shinies[pane]);
      }
      if (rolled) setShared(SHINY_KEY, { ...shinies });
    }
    for (const id of new Set(Object.values(ids))) if (!obj(DEX_KEY)[id]) this.meet(id, false);
    this.applySpaceLook();
    if (FEATURES.townBackdrops && !checking()) imageMagick().then((m) => applyTownBackdrop(m, theme().background)).catch(() => null);
    // Tell other mods (the sidebar's agent list) who is which Pokémon.
    const idsKey = JSON.stringify([ids, FEATURES.levels ? obj(XP_KEY) : 0, obj(SHINY_KEY)]);
    if (idsKey !== this.idsKey) {
      this.idsKey = idsKey;
      setShared("pokemon-agents-ids", ids);
      // pane id -> its Pokémon's types, for the tab bar and pane headers (type badges)
      const byPane = {};
      for (const a of list) if (a.pane && ids[a.address]) byPane[a.pane] = TYPES[ids[a.address]] ?? [];
      setShared("pokemon-agents-types", byPane);
      // pane id -> { id, shiny, level }, for the notifications
      const xp = obj(XP_KEY);
      const panes = {};
      this.tags ??= {};
      for (const a of list) if (a.pane && a.space_name) this.tags[a.pane] = a.space_name;
      for (const a of list) if (a.pane && ids[a.address]) panes[a.pane] = { id: ids[a.address], name: nameOf(ids[a.address]), shiny: isShiny(a.pane), level: FEATURES.levels ? levelOf(xp[a.pane]) : null, tag: tagOf(a, tabs) };
      setShared("pokemon-agents-panes", panes);
    }
    if (this.magick) for (const a of list) if (ids[a.address]) this.want(ids[a.address], cx, isShiny(a.pane));
    const turns = FEATURES.levels ? this.syncTurns(list, ids, tabs) : {};
    this.rotate(list, ids, tabs, now);
    // An agent that just finished (and nobody is looking at it) calls out with its Pokémon's cry.
    for (const a of list) {
      const prev = this.lastStatus[a.address];
      if (prev !== undefined && prev !== "done" && a.status === "done") cx.spawn(async () => { await playCry(ids[a.address]).catch(() => null); });
      // Needs you: the cry, higher and twice (Herdr's own "blocked" sound is muted in settings.json).
      if (FEATURES.urgentCry && prev !== undefined && prev !== "blocked" && a.status === "blocked") cx.spawn(async () => { await playUrgent(ids[a.address]).catch(() => null); });
      // A turn finished (working -> anything else): XP, maybe a level-up and evolution.
      if (FEATURES.levels && prev === "working" && a.status !== "working" && a.pane && turns[a.address] === undefined) this.gainXp(a, ids[a.address], tabs);
      this.lastStatus[a.address] = a.status;
    }

    const lo = SLOT / 2;
    const hi = Math.max(lo, this.width - SLOT / 2);
    let changed = false;
    const live = new Set();
    list.forEach((a, i) => {
      live.add(a.address);
      let m = this.mons[a.address];
      if (!m) {
        const x = clamp(((i + 0.5) / list.length) * this.width + rand(-20, 20), lo, hi);
        m = this.mons[a.address] = { x, from: x, target: x, dir: Math.random() < 0.5 ? "l" : "r", moving: false, start: 0, dur: 0, pauseUntil: now + rand(300, 2500), mood: null };
        changed = true;
      }
      const mood = moodOf(a, tabs, now);
      if (mood !== m.mood) { m.mood = mood; changed = true; }
      if (m.moving) {
        const f = clamp((now - m.start) / m.dur, 0, 1);
        if (m.target < lo || m.target > hi) {
          // The strip got narrower mid-walk: stop inside it instead of walking off the edge.
          m.x = m.target = clamp(m.from + (m.target - m.from) * f, lo, hi);
          m.moving = false;
          m.dur = 150;
          m.pauseUntil = now + rand(1000, 3000);
          changed = true;
        } else if (f >= 1) {
          m.moving = false;
          m.x = m.target;
          m.pauseUntil = now + (mood === "working" ? rand(300, 1800) : rand(4000, 12000));
          changed = true;
        } else if (mood !== "working" && mood !== "idle") {
          // Stop where it is: something needs the person, or it fell asleep.
          m.x = m.target = m.from + (m.target - m.from) * f;
          m.moving = false;
          m.dur = 150;
          changed = true;
        }
      } else if ((mood === "working" || mood === "idle") && now >= m.pauseUntil && hi > lo) {
        let target = rand(lo, hi);
        if (Math.abs(target - m.x) < 60) target = m.x + (target >= m.x ? 60 : -60);
        target = clamp(target, lo, hi);
        if (Math.abs(target - m.x) >= 8) {
          m.from = m.x;
          m.target = target;
          m.dir = target > m.x ? "r" : "l";
          m.start = now;
          m.dur = (Math.abs(target - m.x) / SPEED[mood]) * 1000;
          m.moving = true;
          changed = true;
        } else {
          m.pauseUntil = now + rand(1000, 3000);
        }
      }
      if (!m.moving && (m.x < lo || m.x > hi)) { m.x = m.target = clamp(m.x, lo, hi); m.dur = 150; changed = true; }
    });
    for (const k of Object.keys(this.mons)) if (!live.has(k)) { delete this.mons[k]; changed = true; }
    // Friends: two awake, resting Pokémon from the same space close together turn to each other.
    const friends = [];
    if (FEATURES.friendship) {
      const resting = list.filter((a) => { const m = this.mons[a.address]; return m && !m.moving && (m.mood === "idle" || m.mood === "sleep"); }); // napping together counts
      const paired = new Set();
      for (const a of resting) for (const b of resting) {
        if (a === b || paired.has(a.address) || paired.has(b.address) || !a.space_name || a.space_name !== b.space_name) continue;
        const ma = this.mons[a.address], mb = this.mons[b.address];
        if (Math.abs(ma.x - mb.x) > 110) continue;
        paired.add(a.address); paired.add(b.address);
        const [l, r] = ma.x <= mb.x ? [ma, mb] : [mb, ma];
        if (l.dir !== "r" || r.dir !== "l") { l.dir = "r"; r.dir = "l"; changed = true; }
        friends.push((l.x + r.x) / 2);
      }
    }
    if (JSON.stringify(friends) !== JSON.stringify(this.friends ?? [])) { this.friends = friends; changed = true; }
    if (FEATURES.wild && this.wildTick(now, lo, hi)) changed = true;
    if (this.watchFaint(list, now)) changed = true;
    this.checkMilestones(now);
    if (changed) cx.notify();
  }

  openPicker(a, id, tag) {
    openOverlay({
      mod: "pokemon-agents",
      kind: "dialog",
      width: 640,
      height: 560,
      props: { picker: true, slot: slotOf(a), current: id, tag },
    });
  }

  render(cx) {
    if (this.startView) return this.renderStart(cx);
    if (this.saveView) return this.renderSave(cx);
    return this.picker ? this.renderPicker(cx) : this.dexView ? this.renderDex(cx) : this.wrapView ? this.renderWrap(cx) : this.hofView ? this.renderHof(cx) : this.renderStrip(cx);
  }

  renderWild(root, ground, scale) {
    const w = FEATURES.wild ? shared(WILD_KEY) : null;
    const m = this.wm;
    if (!w || w.caught || !m || Date.now() < w.at) return;
    const meta = this.sprites[w.shiny ? `${w.id}s` : w.id];
    const x = m.moving ? m.target : m.x;
    let body;
    if (this.catchAt) {
      body = div().absolute().top(ground - 14).w(14).h(14).loop("left", { from: SLOT / 2 - 10, to: SLOT / 2 - 4, period: 500 }).child(pokeball(0, 4, 1));
    } else if (meta && meta.walkR) {
      const s = m.moving ? (m.dir === "r" ? meta.walkR : meta.walkL) : (m.dir === "r" ? meta.idleR : meta.idleL);
      body = div().child(image(s.path).absolute().left(SLOT / 2 - (s.box.x + s.box.w / 2) * scale).top(ground - (s.box.y + s.box.h) * scale).w(s.w * scale).h(s.h * scale));
    } else return;
    const label = `${w.legend ? "Legendary" : "Wild"} ${w.shiny ? "★ " : ""}${nameOf(w.id)}`;
    root.child(div().id("wild-mon").absolute().top(0).h_full().w(SLOT).left(x - SLOT / 2)
      .transition("left", { duration: Math.max(1, Math.round(m.moving ? m.dur : 150)), easing: "linear" })
      .cursor_pointer()
      .on_click((_e, cx) => this.catchWild(cx))
      .child(body)
      .child(h_flex().absolute().left(4).w(SLOT - 8).top(ground + 6).h(LABEL_H).justify_center()
        .child(h_flex().px(6).h(LABEL_H - 2).rounded(2).bg(w.legend ? "#3a1a4ae6" : "#1a3a1ee6").border_1().border_color(w.legend ? "#e0b3ff" : "#9fe08a").items_center()
          .child(div().text_size(10.5).text_color("#ffffff").child(this.catchAt ? "..." : label)))));
  }

  // ---- Unown messages (unown.js) ----

  unownToday() {
    if (!FEATURES.unown || checking()) return null;
    const day = dayKey();
    if (this.unownDay !== day) { this.unownDay = day; this.unownWord = unownWordToday(eventsToday(), FORCE_UNOWN); }
    const st = obj(UNOWN_KEY);
    if (!this.unownWord || (st.day === day && st.found)) return null;
    return this.unownWord;
  }

  // The letters bob in the sky, each on its own beat, so the word ripples.
  renderUnown(root) {
    const word = this.unownToday();
    if (!word) return;
    const GAP = 3, SPACE = 12;
    const glyphs = [...word].map((ch) => (ch === " " ? null : unownArt(formOf(ch))));
    if (glyphs.some((g, i) => !g && word[i] !== " ")) return; // art not downloaded yet
    const total = glyphs.reduce((a, g) => a + (g ? g.w + GAP : SPACE), -GAP);
    const caption = `“${word}”`;
    const capW = caption.length * 6.5 + 14;
    let x = Math.round((this.width - total - capW - 8) / 2);
    const maxH = Math.max(...glyphs.filter(Boolean).map((g) => g.h));
    const TOP = 10; // below the holiday lights
    // Unown script is hard to read, so the word is written out beside it, like a Pokédex translation.
    root.child(h_flex().absolute().left(x + total + 8).top(TOP + maxH / 2 - 8).h(16).px(6).rounded(2).items_center()
      .bg("#1a1f3ae6").border_1().border_color("#b9c6f0").child(div().text_size(10.5).text_color("#ffffff").child(caption)));
    glyphs.forEach((g, i) => {
      if (!g) { x += SPACE; return; }
      const top = TOP + (maxH - g.h) / 2;
      root.child(div().id(`unown-${i}`).absolute().left(x).w(g.w).h(g.h).cursor_pointer()
        .loop("top", { from: top, to: top + 5, period: 1500 + ((i * 170) % 700) })
        .on_click((_e, cx) => this.findUnown(cx, word))
        .child(image(g.path).w(g.w).h(g.h)));
      x += g.w + GAP;
    });
  }

  findUnown(cx, word) {
    const st = obj(UNOWN_KEY);
    const day = dayKey();
    if (st.day === day && st.found) return;
    const letters = [...new Set([...word].map(formOf).filter(Boolean))];
    const forms = [...new Set([...(st.forms ?? []), ...letters])];
    const fresh = letters.filter((f) => !(st.forms ?? []).includes(f)).length;
    setShared(UNOWN_KEY, { day, found: true, forms, words: [...(st.words ?? []), word].slice(-60) });
    this.meet(201, false);
    notify({
      title: `The Unown spelled "${word}"`,
      body: `Unown is in your Pokédex. ${fresh ? `${fresh} new letter${fresh === 1 ? "" : "s"}: ` : ""}you've seen ${forms.length} of ${FORMS.length} Unown forms.`,
      level: "success", icon: sqIcon(201), timeout: 12000,
    });
    if (FEATURES.sounds) playCry(201).catch(() => null);
    cx.notify();
  }

  renderStrip(cx) {
    const t = theme();
    const configuredScale = props()?.scale;
    const scale = Number.isFinite(configuredScale) && configuredScale > 0 ? configuredScale : 1;
    const now = Date.now();
    const list = this.withFainted(agents());
    const tabs = tabsById();
    const { ids } = assign(list);
    const ground = this.height - FEET;
    const scene = sceneToday();

    const root = div()
      .id("pokemon-strip")
      .relative()
      .size_full()
      .overflow_hidden()
      .bg(scene.sky[0])
      .on_size_change((size, cx) => {
        // The size comes in zoomed px, but everything here is drawn in unzoomed units.
        const width = size.width / zoom();
        const height = size.height / zoom();
        if (Math.abs(width - this.width) > 1 || Math.abs(height - this.height) > 1) {
          this.width = width;
          this.height = height;
          cx.notify();
        }
      })
      // the scenery: sky, stars, moon, hills and the grass they stand on
      .child(baked(`scenery:${scene.name}:${scene.trees ? treeReady(scene.name) : 0}`, this.width, this.height, zoom(), () => scenery(scene, this.width, this.height, ground + 2), () => this.cxRef?.notify()))
      // `herdr-app check` time-boxes a render; the holiday layer is the heaviest part, so checks skip it.
      .when(!checking(), (el) => { const evs = eventsToday(); return el.child(baked(`festive:${JSON.stringify(evs)}`, this.width, this.height, zoom(), () => festive(evs, this.width, this.height, ground + 2), () => this.cxRef?.notify())); })
      .child((() => {
        const opts = { timeOfDay: FEATURES.timeOfDay, weather: FEATURES.weather };
        return baked(`sky:${skyKey(scene.name, this.weather, opts)}`, this.width, this.height, zoom(), () => skyFx(scene.name, this.width, this.height, ground + 2, this.weather, opts), () => this.cxRef?.notify());
      })());
    this.renderWild(root, ground, scale);
    this.renderUnown(root);
    // friends: a pixel heart floats between them
    for (const x of this.friends ?? []) root.child(div().absolute().left(x - 5).w(10).h(9)
      .loop("top", { from: ground - 58, to: ground - 64, period: 1600 })
      .child(heart(0, 0, 1, "#ff6a9a")));

    if (list.length === 0) {
      return root.child(
        div().absolute().inset_0().flex().items_center().justify_center()
          .text_size(12).text_color(t.dim)
          .child("No agents yet. Each agent you start shows up here as a Pokémon."),
      );
    }
    if (this.magick === false) {
      root.child(
        div().absolute().top(8).right(12).text_size(11).text_color(t.muted)
          .child("Install ImageMagick (magick) to see the Pokémon"),
      );
    }

    const order = [...list].sort((a, b) => (this.mons[a.address]?.x ?? 0) - (this.mons[b.address]?.x ?? 0));
    // Name tags never overlap: the ones that matter most (hovered, needs you, focused) win.
    const rank = (a) => (this.hover === a.address ? 0 : a.status === "blocked" ? 1 : a.status === "done" ? 2 : a.focused ? 3 : 4);
    const placed = [];
    const showTag = new Set();
    for (const a of [...list].sort((x, y) => rank(x) - rank(y))) {
      const m = this.mons[a.address];
      const f = m?.moving ? clamp((now - m.start) / m.dur, 0, 1) : 1;
      const cx0 = m ? m.from + ((m.moving ? m.target : m.x) - m.from) * f : this.width / 2;
      const text = this.hover === a.address ? `${monLabel(ids[a.address], a.pane)} · ${tagOf(a, tabs)}` : tagOf(a, tabs);
      const half = Math.min(SLOT - 8, text.length * 6 + 18) / 2;
      if (placed.every(([l, r]) => cx0 + half + 6 < l || cx0 - half - 6 > r)) {
        placed.push([cx0 - half, cx0 + half]);
        showTag.add(a.address);
      }
    }
    const champNow = FEATURES.trainer && isChampion();
    if (FEATURES.spotlight) order.sort((x, y) => (x.focused ? 1 : 0) - (y.focused ? 1 : 0)); // yours in front
    for (const a of order) {
      const id = ids[a.address];
      const m = this.mons[a.address] ?? { x: this.width / 2, target: this.width / 2, dir: "r", moving: false, dur: 0 };
      const mood = m.mood ?? moodOf(a, tabs, now);
      const shiny = isShiny(a.pane);
      const meta = this.sprites[shiny ? `${id}s` : id];
      const tag = tagOf(a, tabs);
      const hovered = this.hover === a.address;
      const x = m.moving ? m.target : m.x;

      let body;
      let headY = ground - 40 * scale;
      if (meta && meta.walkR) {
        const s = mood === "sleep" || mood === "fainted" ? meta.sleep
          : m.moving ? (m.dir === "r" ? meta.walkR : meta.walkL)
          : (m.dir === "r" ? meta.idleR : meta.idleL);
        // Stand the sprite's visible feet on the ground line, centered on its visible body.
        const left = SLOT / 2 - (s.box.x + s.box.w / 2) * scale;
        const top = ground - (s.box.y + s.box.h) * scale;
        headY = ground - s.box.h * scale;
        const shadowW = Math.max(14, Math.round(s.box.w * 0.7)) * scale;
        const spot = FEATURES.spotlight && a.focused && !m.moving && mood !== "sleep" && mood !== "fainted";
        body = div()
          .child(div().absolute().left(SLOT / 2 - shadowW / 2).top(ground - 2 * scale).w(shadowW).h(6 * scale).rounded_full().bg(spot ? "#ffe27a40" : "#00000030"))
          .child(image(s.path).absolute().left(left).top(top).w(s.w * scale).h(s.h * scale).when(mood === "fainted", (el) => el.opacity(0.45))
            // spotlight: the agent you're in hops in place
            .when(spot, (el) => el.loop("top", { from: top, to: top - 4, period: 700, easing: "ease-out" })));
      } else {
        // Loading (or no ImageMagick): a little Poké Ball waits in its place.
        const r = 9 * scale;
        headY = ground - 2 * r;
        body = div()
          .absolute().left(SLOT / 2 - r).top(ground - 2 * r).size(2 * r)
          .rounded_full().overflow_hidden().border_1().border_color(t.foreground)
          .when(meta === "loading" || meta === undefined, (el) => el.loop("opacity", { from: 0.35, to: 1, period: 1200 }))
          .child(div().absolute().left(0).top(0).w(2 * r).h(r).bg("#e3350d"))
          .child(div().absolute().left(0).top(r).w(2 * r).h(r).bg("#f4f4f4"))
          .child(div().absolute().left(r - 3 * scale).top(r - 3 * scale).size(6 * scale).rounded_full().bg("#f4f4f4").border_1().border_color(t.foreground));
      }

      const bubble =
        mood === "blocked" ? div().px(6).rounded(7).bg(t.blocked).text_color("#ffffff").font_bold().child("!")
            .loop("opacity", { from: 0.7, to: 1, period: 900 })
        : mood === "done" ? div().px(6).rounded(7).bg(t.done).text_color("#ffffff").font_bold().child("✓")
        : mood === "sleep" ? div().text_color(t.muted).frames(["z", "zZ", "zZz", "zZ"], 700)
        : mood === "fainted" ? div().px(6).rounded(2).bg("#3a3a4a").text_color("#d0d0e0").text_size(10.5).child("fainted · click to heal")
        : null;

      const name = hovered ? `${monLabel(id, a.pane)} · ${tag}` : tag;
      root.child(
        div()
          .id(`mon-${a.address}`)
          .absolute()
          .top(0)
          .h_full()
          .w(SLOT)
          .left(x - SLOT / 2)
          .transition("left", { duration: Math.max(1, Math.round(m.moving ? m.dur : m.dur || 150)), easing: "linear" })
          .cursor_pointer()
          .on_hover((h, cx) => {
            const next = h ? a.address : this.hover === a.address ? null : this.hover;
            if (next !== this.hover) { this.hover = next; cx.notify(); }
          })
          .on_click((_e, cx) => {
            if (mood === "fainted") return this.heal(a, id, cx);
            a.pane ? run("pane.focus", { pane: a.pane }) : run("agent.focus", { terminal: a.address });
          })
          .on_mouse_down("right", (_e, cx) => {
            cx.stop_propagation();
            this.openPicker(a, id, tag);
          })
          .child(body)
          // shiny: a few pixel sparkles twinkle around it
          .when(shiny, (el) => el.children([[-18, -6, 0], [16, -14, 500], [20, 8, 1000], [-14, 12, 1500]].map(([dx, dy, d]) =>
            div().absolute().left(SLOT / 2 + dx).top(Math.max(2, headY + 10 + dy)).w(6).h(6)
              .child(div().absolute().left(2).top(0).w(2).h(6).bg("#fff6a8"))
              .child(div().absolute().left(0).top(2).w(6).h(2).bg("#fff6a8"))
              .loop("opacity", { from: 0, to: 1, period: 1400 + d }))))
          .when(!!bubble, (el) =>
            el.child(h_flex().absolute().left(0).w(SLOT).top(Math.max(2, headY - 22)).justify_center().text_size(12.5).child(bubble)))
          .when(showTag.has(a.address), (el) => el.child(
            h_flex()
              .absolute().left(4).w(SLOT - 8).top(ground + 6).h(LABEL_H)
              .justify_center().items_center()
              .child(h_flex().max_w(SLOT - 8).px(6).h(LABEL_H - 2).rounded(2).bg("#101a3ed9").border_1().border_color("#8aa4e8aa").items_center().gap(4)
              .child(div().flex_none().size(4).bg(t[a.status] ?? t.idle))
              // Champion: a little pixel crown on every label
              .when(champNow, (el) => el.child(div().flex_none().relative().w(8).h(6)
                .child(div().absolute().left(0).top(2).w(8).h(4).bg("#ffd24a"))
                .child(div().absolute().left(0).top(0).size(2).bg("#ffd24a"))
                .child(div().absolute().left(3).top(0).size(2).bg("#ffd24a"))
                .child(div().absolute().left(6).top(0).size(2).bg("#ffd24a"))))
              .child(
                div().min_w(0).truncate().text_size(10.5)
                  .text_color(hovered || a.focused ? t.foreground : "#c3cbe0")
                  .child(name),
              )),
          )),
      );
    }
    return root;
  }

  // ---- the Pokédex (opened as a dialog with props { dex: true }) ----

  // Swap a team member (an agent's Pokémon) with one from the PC box; level and shiny travel with them.
  swap(a, boxIndex) {
    const box = Array.isArray(shared(BOX_KEY)) ? [...shared(BOX_KEY)] : [];
    const m = box[boxIndex];
    if (!m || !a?.pane) return;
    const list = agents();
    const cur = assign(list).ids[a.address];
    const xp = obj(XP_KEY), shinies = obj(SHINY_KEY);
    box[boxIndex] = { id: cur, xp: xp[a.pane] || 0, shiny: !!shinies[a.pane], tag: a.space_name ?? null, at: Date.now() };
    xp[a.pane] = m.xp || 0;
    if (m.shiny) shinies[a.pane] = true; else delete shinies[a.pane];
    savePicks({ [a.pane]: m.id });
    const fin = obj(FINAL_KEY);
    if (fin[a.pane]) { delete fin[a.pane]; setShared(FINAL_KEY, { ...fin }); } // a week starts again from the swap
    setShared(XP_KEY, { ...xp });
    setShared(SHINY_KEY, { ...shinies });
    setShared(BOX_KEY, box);
    this.sel = null;
  }

  renderDex(cx) {
    const dex = obj(DEX_KEY);
    const xp = obj(XP_KEY);
    const seen = Object.keys(dex).map(Number).filter((id) => id >= 1 && id <= COUNT).sort((a, b) => a - b);
    const shinies = seen.filter((id) => dex[id].shiny).length;
    const list = agents();
    const { ids } = assign(list);
    const tabs = tabsById();
    const pc = Array.isArray(shared(BOX_KEY)) ? shared(BOX_KEY) : [];
    const team = list.filter((a) => ids[a.address] && a.pane);
    if (this.sel && !team.some((a) => a.pane === this.sel)) this.sel = null;
    const box = (el) => el.rounded(2).border_1().border_color("#8aa4e8aa").bg("#101a3e");
    const card = (key, iconId, title, sub, on, click) => h_flex().id(key).gap(6).items_center().px(6).py(4).rounded(2)
      .border_1().border_color(on ? "#ffe27a" : "#00000000").bg(on ? "#24326e" : "#00000000")
      .cursor_pointer().hover((s) => s.bg("#1c2a62")).on_click(click)
      .child(image(sqIcon(iconId)).w(28).h(28).flex_none())
      .child(v_flex().child(div().text_size(11.5).font_semibold().child(title)).child(div().text_size(10).text_color("#9fb0d8").child(sub)));
    const hint = !pc.length ? "Closed agents' Pokémon wait in the PC box."
      : this.sel ? "Now click a Pokémon in the PC box to swap it in."
      : "Click a team member, then a PC box Pokémon, to swap them.";
    return v_flex().id("pokedex").size_full().min_h(0).p(18).gap(12).bg("#0c1430").text_color("#e8eeff")
      .child(h_flex().items_center().justify_between()
        .child(v_flex().gap(2)
          .child(div().text_size(15).font_bold().child("Pokédex"))
          .child(div().text_size(11.5).text_color("#9fb0d8").child(`Seen ${seen.length} of ${COUNT} · ${seen.filter(isFinal).length} fully evolved${shinies ? ` · ★ ${shinies} shiny` : ""}${obj(UNOWN_KEY).forms?.length ? ` · Unown ${obj(UNOWN_KEY).forms.length}/${FORMS.length}` : ""}`)))
        .child(div().text_size(11).text_color("#7f8fb8").child("Esc")))
      .when(FEATURES.trainer, (el) => {
        const tr = trainer();
        const x = dexCounts();
        const got = tr.badgesEarned ?? {};
        const streak = streakOf(tr.days);
        const champ = !!tr.champion;
        const earned = BADGES.filter((b) => got[b.name]).length;
        const all8 = earned === 8;
        const badgeRow = (set) => h_flex().flex_wrap().gap(6).children(set.map((b) => {
          const on = !!got[b.name];
          return v_flex().id(`badge-${b.name}`).w(42).items_center().gap(1).tooltip(`${b.name} Badge: ${b.what}`)
            .child(image(badgeArt(b.img)).w(26).h(26).flex_none().opacity(on ? 1 : 0.16))
            .child(div().text_size(9).text_color(on ? "#e8eeff" : "#5a6a98").child(b.name));
        }));
        const e4 = h_flex().flex_wrap().gap(6).children(ELITE_FOUR.map((e) => {
          const on = !!got[`e4:${e.name}`];
          return h_flex().id(`e4-${e.name}`).gap(4).items_center().px(5).py(2).rounded(2).border_1()
            .border_color(on ? "#ffd24a" : "#2a3460").tooltip(`Elite Four ${e.name}: ${e.what}${all8 ? "" : " (after all 8 badges)"}`)
            .child(image(typeArt(e.type)).w(36).h(12).flex_none().opacity(on ? 1 : 0.3))
            .child(div().text_size(10).text_color(on ? "#ffe9a8" : all8 ? "#b9c6ec" : "#5a6a98").child(e.name));
        }))
          .child(div().id("champ").px(6).py(2).rounded(2).border_1().border_color(champ ? "#ffd24a" : "#2a3460")
            .text_size(10).font_bold().text_color(champ ? "#ffd24a" : "#5a6a98").tooltip("Beat all four to become Champion")
            .when(champ, (c) => c.cursor_pointer().on_click(() => openOverlay({ mod: "pokemon-agents", kind: "dialog", width: 600, height: 460, props: { hof: true } })))
            .child(champ ? "CHAMPION · Hall of Fame" : "CHAMPION"));
        return el.child(v_flex().p(10).gap(8).rounded(2).border_2().border_color(champ ? "#ffd24a" : "#8aa4e8aa").bg(champ ? "#2a2410" : "#101a3e")
          .child(h_flex().gap(14).items_center()
            .child(v_flex().gap(2).min_w(160)
              .child(div().text_size(11).font_semibold().text_color(champ ? "#ffd24a" : "#9fb0d8").child(champ ? "CHAMPION · NEW GAME+" : "TRAINER CARD"))
              .child(div().text_size(14).font_bold().child(champ ? `Champion ${CONFIG.trainerName}` : `Trainer ${CONFIG.trainerName}`))
              .child(div().text_size(10.5).text_color("#b9c6ec").child(`${tr.tasks} tasks · ${tr.evolutions} evolutions · ${tr.caught} caught`))
              .child(div().text_size(10.5).text_color("#b9c6ec").child(`Streak ${streak} (best ${Math.max(streak, tr.bestStreak ?? 0)}) · Badges ${earned}/8${champ ? ` · Johto ${JOHTO.filter((b) => got[b.name]).length}/8` : ""}`)))
            .child(badgeRow(BADGES)))
          .child(h_flex().gap(8).items_center().child(div().text_size(10).font_semibold().text_color("#9fb0d8").w(70).child("ELITE FOUR")).child(e4))
          .when(champ, (c) => c.child(h_flex().gap(8).items_center().child(div().text_size(10).font_semibold().text_color("#ffd24a").w(70).child("JOHTO")).child(badgeRow(JOHTO)))));
      })
      .child(box(v_flex().p(10).gap(6))
        .child(h_flex().justify_between()
          .child(div().text_size(11).font_semibold().text_color("#9fb0d8").child("YOUR TEAM"))
          .child(div().text_size(10.5).text_color(this.sel ? "#ffe27a" : "#7f8fb8").child(hint)))
        .child(h_flex().flex_wrap().gap(6).children(team.map((a) => card(`team-${a.pane}`, ids[a.address], monLabel(ids[a.address], a.pane), tagOf(a, tabs),
          this.sel === a.pane, (_e, cx) => { this.sel = this.sel === a.pane ? null : a.pane; cx.notify(); })))))
      .when(pc.length > 0, (el) => el.child(box(v_flex().p(10).gap(6))
        .child(div().text_size(11).font_semibold().text_color("#9fb0d8").child(`PC BOX (${pc.length}) · new agents pick from here too, same space first`))
        .child(h_flex().flex_wrap().gap(6).children(pc.map((m, i) => card(`box-${i}`, m.id, `${m.shiny ? "★ " : ""}${nameOf(m.id)} Lv ${levelOf(m.xp)}`, m.retired ? "Retired" : shownTag(m.tag) ?? "",
          false, (_e, cx) => { const a = team.find((x) => x.pane === this.sel); if (a) this.swap(a, i); cx.notify(); }))))))
      .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(
        h_flex().flex_wrap().gap(6).children(seen.map((id) => box(v_flex()).w(92).h(102).flex_none().items_center().justify_center().gap(1)
          .child(image(iconPath(id)).w(80).h(60).flex_none())
          .child(div().text_size(9.5).text_color("#9fb0d8").child(`${dexNo(id)}${dex[id].n > 1 ? ` · ×${dex[id].n}` : ""}`))
          .child(div().w_full().px(2).text_center().truncate().text_size(11).child(`${dex[id].shiny ? "★ " : ""}${NAMES[id - 1]}`))))));
  }

  // ---- the picker (opened as a dialog with props { picker, slot, current, tag }) ----

  initPicker(cx) {
    this.filter = "";
    this.icons = "loading";
    this.input = InputState.new({ placeholder: "Search by name or number…" });
    this.input.on("change", (_e, cx) => { this.filter = this.input.value(); cx.notify(); });
    this.input.on("submit", () => {
      const shown = matches(this.input.value());
      if (shown.length === 1) this.choose(shown[0]);
    });
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
    cx.spawn(async (cx) => {
      try {
        await ensureIcons(COUNT);
        this.icons = "ready";
      } catch {
        this.icons = "failed";
      }
      cx.notify();
    });
  }

  choose(id) {
    const p = props();
    savePicks({ [p.slot]: id });
    closeOverlay(p.overlay);
  }

  renderPicker(cx) {
    const t = theme();
    const p = props() ?? {};
    const shown = matches(this.filter);
    return v_flex()
      .id("pokemon-picker")
      .size_full()
      .min_h(0)
      .p(18)
      .gap(12)
      .bg(t.popover)
      .child(
        h_flex().items_center().justify_between()
          .child(
            v_flex().min_w(0).gap(2)
              .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Choose a Pokémon"))
              .child(div().text_size(11.5).text_color(t.muted).truncate().child(`for ${p.tag ?? "this agent"} · now ${nameOf(p.current)}`)),
          )
          .child(div().text_size(11).text_color(t.dim).child("Esc")),
      )
      .child(
        Input.new(this.input).h(34).flex_none().px(10).rounded(8).border_1().border_color(t.accent)
          .bg(t.background).text_size(12.5).text_color(t.foreground),
      )
      .when(this.icons === "failed", (el) =>
        el.child(div().text_size(11).text_color(t.muted).child("Couldn't download the icons; names only.")))
      .child(
        div().flex_1().min_h(0).overflow_y_scrollbar().child(
          h_flex().flex_wrap().gap(6).children(
            shown.map((id) => {
              const current = id === p.current;
              return v_flex()
                .id(`pick-${id}`)
                .w(92).h(96).flex_none()
                .items_center().justify_center().gap(2)
                .rounded(8).border_1()
                .border_color(current ? t.accent : "#00000000")
                .bg(current ? t.selected : "#00000000")
                .hover((s) => s.bg(t.hover))
                .cursor_pointer()
                .on_click(() => this.choose(id))
                .child(
                  this.icons === "ready"
                    ? image(iconPath(id)).w(80).h(60).flex_none()
                    : div().w(80).h(60).flex_none(),
                )
                .child(div().text_size(9.5).text_color(t.dim).child(dexNo(id)))
                .child(div().w_full().px(2).text_center().truncate().text_size(11).text_color(t.foreground).child(NAMES[id - 1]));
            }),
          ),
        ),
      );
  }
}
