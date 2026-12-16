// Town looks: the chat panes take a tint of the active space's town, and pane headers show a
// small framed picture of it.
// Towns come from the pokemon-spaces mod (or settings.json "spaceTowns"). The maps are the
// games' own (Emerald for Hoenn; FireRed/LeafGreen, HeartGold/SoulSilver and Platinum for the rest),
// downloaded once from Serebii's PokéEarth into ~/.config/herdr-app/data/pokemon-agents/towns/.
// The chat colour is the type of the space's gym badge (pokemon-spaces), mixed into your theme's
// background (settings.json "townTint"); without a badge, the town map's average colour.
import { exec, appHome, layout, run, spaces, shared, setShared } from "herdr";
import * as fs from "fs/promises";
import { CONFIG, FEATURES } from "./features.js";

const REL = "data/pokemon-agents/towns";
const DIR = `${appHome()}/${REL}`;
const SEREBII = "https://www.serebii.net/pokearth/maps";
const MAPS = {
  "Pallet Town": "kanto-frlg/29.png", "Viridian City": "kanto-frlg/30.png", "Pewter City": "kanto-frlg/31.png",
  "Cerulean City": "kanto-frlg/32.png", "Vermilion City": "kanto-frlg/33.png", "Lavender Town": "kanto-frlg/34.png",
  "Celadon City": "kanto-frlg/35.png", "Saffron City": "kanto-frlg/36.png", "Fuchsia City": "kanto-frlg/37.png",
  "Cinnabar Island": "kanto-frlg/38.png",
  "New Bark Town": "johto-hgss/19.png", "Cherrygrove City": "johto-hgss/20.png", "Violet City": "johto-hgss/21.png",
  "Azalea Town": "johto-hgss/22.png", "Goldenrod City": "johto-hgss/23.png", "Ecruteak City": "johto-hgss/24.png",
  "Olivine City": "johto-hgss/25.png", "Mahogany Town": "johto-hgss/49.png", "Blackthorn City": "johto-hgss/27.png",
  "Littleroot Town": "hoenn-th/35.png", "Oldale Town": "hoenn-th/36.png", "Petalburg City": "hoenn-th/37.png",
  "Rustboro City": "hoenn-th/38.png", "Dewford Town": "hoenn-th/39.png", "Slateport City": "hoenn-th/40.png",
  "Mauville City": "hoenn-th/41.png", "Verdanturf Town": "hoenn-th/42.png", "Fallarbor Town": "hoenn-th/43.png",
  "Lavaridge Town": "hoenn-th/44.png", "Fortree City": "hoenn-th/45.png", "Lilycove City": "hoenn-th/46.png",
  "Mossdeep City": "hoenn-th/47.png", "Pacifidlog Town": "hoenn-th/48.png", "Sootopolis City": "hoenn-th/49.png",
  "Ever Grande City": "hoenn-th/50.png",
  "Twinleaf Town": "sinnoh-pt/31.png", "Jubilife City": "sinnoh-pt/34.png", "Eterna City": "sinnoh-pt/44.png",
  "Hearthome City": "sinnoh-pt/47.png", "Canalave City": "sinnoh-pt/60.png", "Snowpoint City": "sinnoh-pt/64.png",
};
// The games' type colours.
export const TYPE_COLORS = { Normal: "#a8a878", Fire: "#f08030", Water: "#6890f0", Electric: "#f8d030", Grass: "#78c850",
  Ice: "#98d8d8", Fighting: "#c03028", Poison: "#a040a0", Ground: "#e0c068", Flying: "#a890f0", Psychic: "#f85888",
  Bug: "#a8b820", Rock: "#b8a038", Ghost: "#705898", Dragon: "#7038f8", Dark: "#705848", Steel: "#b8b8d0" };
const badgeColor = (space) => TYPE_COLORS[shared("pokemon-spaces-badges")?.[space.id]?.type] ?? null;
const slug = (town) => town.toLowerCase().replace(/[^a-z]/g, "");

// The active space's town: settings.json "spaceTowns" by name, else what pokemon-spaces gave it.
export function townOf(space) {
  return CONFIG.spaceTowns?.[space.name] ?? shared("pokemon-spaces")?.towns?.[space.id] ?? null;
}

const pending = new Map();
// The town's map, downloaded once: a small framed picture for the pane header, and its colour.
// Returns { thumb, tint } (tint: the map's average colour) or null.
async function townArt(town, magick) {
  if (!MAPS[town]) return null;
  const base = `${REL}/${slug(town)}`;
  const info = `${appHome()}/${base}.json`;
  if (await fs.exists(info).catch(() => false)) {
    try { const a = JSON.parse(await fs.readFile(info, "utf8")); if (a.v === 2) return a; } catch {}
  }
  if (!pending.has(town)) pending.set(town, (async () => {
    await fs.mkdir(DIR, { recursive: true });
    const raw = `${appHome()}/${base}.map.png`;
    const r = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-A", "Mozilla/5.0", "-o", raw, `${SEREBII}/${MAPS[town]}`]).catch(() => null);
    if (r?.code !== 0) return null;
    const [cmd, ...pre] = magick.convert;
    // 240x160 map -> 120x80, shown at 48x32 in the header (sharp on high-density screens).
    const m = await exec(cmd, [...pre, raw, "-resize", "120x80", `${appHome()}/${base}-thumb.png`]).catch(() => null);
    // Its colour: the average, with saturation pushed up so towns read differently (sea blue, autumn orange).
    const c = await exec(cmd, [...pre, raw, "-modulate", "100,220", "-resize", "1x1!", "-modulate", "100,180", "-format", "%[hex:p{0,0}]", "info:"]).catch(() => null);
    if (m?.code !== 0 || c?.code !== 0) return null;
    const art = { v: 2, thumb: `${base}-thumb.png`, tint: `#${String(c.stdout).trim().slice(0, 6)}` };
    await fs.writeFile(info, JSON.stringify(art));
    return art;
  })().finally(() => pending.delete(town)));
  return pending.get(town);
}

function chatBlock(node) {
  if (node?.content?.tab) return node;
  for (const child of node?.children ?? []) {
    const found = chatBlock(child);
    if (found) return found;
  }
  return null;
}

// a over b by f (0..1), as #rrggbb.
function mix(a, b, f) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  if ([...x, ...y].some(Number.isNaN)) return b;
  return "#" + x.map((v, i) => Math.round(v * f + y[i] * (1 - f)).toString(16).padStart(2, "0")).join("");
}

// Each space's chats take a tint of its town's colour, and the pane header shows a small
// framed picture of the town (pane-dnd reads shared "pokemon-agents-town"). The tint is the
// chat frame's own colour with the terminal drawn see-through over it, so your theme (and any
// spaceLooks theme) stays untouched and is what the tint is mixed into.
let busy = false;
const PANE_BG = "pokemon-agents-pane-bg"; // the chat frame's background and terminal_opacity before tinting
export async function applyTownBackdrop(magick, themeBg) {
  if (busy || !magick) return;
  const space = spaces().find((s) => s.active);
  if (!space) return;
  busy = true;
  try {
    const town = townOf(space);
    const art = town ? await townArt(town, magick) : null;
    const want = art && FEATURES.townPictures ? { town, thumb: art.thumb } : null;
    if (JSON.stringify(shared("pokemon-agents-town") ?? null) !== JSON.stringify(want)) setShared("pokemon-agents-town", want);
    const tree = layout();
    const root = tree?.root ?? tree;
    const block = chatBlock(root);
    if (!block?.content?.pane) return;
    const next = JSON.parse(JSON.stringify(tree));
    const nRoot = next.root ?? next;
    const nPane = chatBlock(nRoot).content.pane;
    let changed = false;
    // Undo the earlier versions' looks: the whole map behind the chat, and a theme-wide colour.
    const legacy = shared("pokemon-agents-tint");
    if (legacy && nRoot.colors) {
      if (legacy.background) nRoot.colors.background = legacy.background; else delete nRoot.colors.background;
      if (!Object.keys(nRoot.colors).length && !legacy.had) delete nRoot.colors;
      setShared("pokemon-agents-tint", null);
      changed = true;
    }
    const mine = (bg) => (typeof bg === "string" && bg.startsWith("#") && shared(PANE_BG)) || String(bg?.image ?? "").startsWith(REL);
    const color = badgeColor(space) ?? art?.tint;
    const tint = color && themeBg && !legacy ? mix(color, themeBg, CONFIG.townTint ?? 0.18) : null;
    if (tint) {
      if (!mine(nPane.background)) setShared(PANE_BG, { background: nPane.background ?? "background", opacity: nRoot.terminal_opacity ?? null });
      if (nPane.background !== tint || nRoot.terminal_opacity !== 0) {
        nPane.background = tint;
        nRoot.terminal_opacity = 0;
        changed = true;
      }
    } else if (mine(nPane.background)) {
      const was = shared(PANE_BG) ?? {};
      nPane.background = was.background ?? "background";
      if (was.opacity == null) delete nRoot.terminal_opacity; else nRoot.terminal_opacity = was.opacity;
      setShared(PANE_BG, null);
      changed = true;
    }
    if (changed) run("layout.set", { layout: next });
  } finally {
    busy = false;
  }
}
