// Town backdrops: the chat panes show the active space's town, faded behind the text.
// Towns come from the pokemon-spaces mod (or settings.json "spaceTowns"). The maps are the
// games' own (Emerald for Hoenn; FireRed/LeafGreen, HeartGold/SoulSilver and Platinum for the rest),
// downloaded once from Serebii's PokéEarth into ~/.config/herdr-app/data/pokemon-agents/towns/.
import { exec, appHome, layout, run, spaces, shared, setShared } from "herdr";
import * as fs from "fs/promises";
import { CONFIG } from "./features.js";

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
const slug = (town) => town.toLowerCase().replace(/[^a-z]/g, "");

// The active space's town: settings.json "spaceTowns" by name, else what pokemon-spaces gave it.
export function townOf(space) {
  return CONFIG.spaceTowns?.[space.name] ?? shared("pokemon-spaces")?.towns?.[space.id] ?? null;
}

const pending = new Map();
// The town's backdrop file (relative to the Herdr folder), downloading it the first time.
async function backdrop(town, magick) {
  if (!MAPS[town]) return null;
  const rel = `${REL}/${slug(town)}.png`;
  const file = `${appHome()}/${rel}`;
  if (await fs.exists(file).catch(() => false)) return rel;
  if (!pending.has(town)) pending.set(town, (async () => {
    await fs.mkdir(DIR, { recursive: true });
    const tmp = `${file}.part`;
    const r = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-A", "Mozilla/5.0", "-o", tmp, `${SEREBII}/${MAPS[town]}`]).catch(() => null);
    if (r?.code !== 0) return null;
    // Pixels blown up 8x so they stay hard-edged when stretched to the pane.
    const [cmd, ...pre] = magick.convert;
    const m = await exec(cmd, [...pre, tmp, "-filter", "point", "-resize", "800%", file]).catch(() => null);
    await exec("rm", ["-f", tmp]).catch(() => null);
    return m?.code === 0 ? rel : null;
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

// Puts the active space's town behind its chat panes (only when it changes).
let busy = false;
export async function applyTownBackdrop(magick) {
  if (busy || !magick) return;
  const space = spaces().find((s) => s.active);
  if (!space) return;
  busy = true;
  try {
    const town = townOf(space);
    const rel = town ? await backdrop(town, magick) : null;
    const tree = layout();
    const root = tree?.root ?? tree;
    const block = chatBlock(root);
    if (!block?.content?.pane) return;
    const pane = block.content.pane;
    const now = pane.background?.image ?? null;
    const opacity = CONFIG.townOpacity ?? 0.72;
    if ((rel === now && (!rel || Math.abs((root.terminal_opacity ?? 1) - opacity) < 0.01)) || (!rel && !String(now ?? "").startsWith(REL))) return;
    const next = JSON.parse(JSON.stringify(tree));
    const nRoot = next.root ?? next;
    const nPane = chatBlock(nRoot).content.pane;
    if (rel) {
      if (!String(now ?? "").startsWith(REL)) setShared("pokemon-agents-pane-bg", { background: pane.background ?? "background", opacity: root.terminal_opacity ?? null });
      nPane.background = { image: rel, fit: "cover" };
      nRoot.terminal_opacity = opacity;
    } else {
      const was = shared("pokemon-agents-pane-bg") ?? {};
      nPane.background = was.background ?? "background";
      if (was.opacity == null) delete nRoot.terminal_opacity; else nRoot.terminal_opacity = was.opacity;
    }
    run("layout.set", { layout: next });
  } finally {
    busy = false;
  }
}
