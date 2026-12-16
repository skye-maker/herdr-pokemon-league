// Art and game jingles that aren't shipped in this repo: downloaded once on first use into
// ~/.config/herdr-app/data/pokemon-agents/ (like the sprites and cries).
//   badges/<1-32>.png   gym badges (Kanto 1-8, Johto 9-16, Hoenn 17-24, Sinnoh 25-32) PokeAPI/sprites
//   types/<1-17>.png    HeartGold/SoulSilver type badges            PokeAPI/sprites
//   icons-sq/<id>.png   menu icons trimmed to squares (ImageMagick) from the picker icons
//   ui/<name>.png       trainer overworld sprite (Brendan/May, Emerald) and item icons   pret/pokeemerald, PokeAPI/sprites
//   trees/<scene>.png   the Hoenn tree from Emerald, recoloured per scene            pret/pokeemerald (tileset)
//   towns/<town>.png    town maps from Emerald and the other games (towns.js)  Serebii PokéEarth
//   sfx/<name>.mp3      Diamond & Pearl jingles, quieted (ffmpeg)   The Pokémon Company's
//                       free DP Sound Library, via archive.org
// The 8-bit sounds and weather loops made for this mod ship in mods/pokemon-agents/assets/.
import { exec, appHome } from "herdr";
import * as fs from "fs/promises";
import { CONFIG } from "./features.js";

const REL = "data/pokemon-agents";
const DATA = `${appHome()}/${REL}`;
const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";
const DP = "https://archive.org/download/pokemon-dp-sound-library-87200";
const BUNDLED = "mods/pokemon-agents/assets";

// Sidebar art (pokemon-chrome, pokemon-sidebar): the Emerald hero and a few Hoenn key items.
const UI_ART = [
  // Overworld walking sheets from the Emerald decomp (pret/pokeemerald): 9 frames of 16x32, front-facing first.
  ["trainer-ow", "https://raw.githubusercontent.com/pret/pokeemerald/master/graphics/object_events/pics/people/brendan/walking.png"],
  ["trainer-may-ow", "https://raw.githubusercontent.com/pret/pokeemerald/master/graphics/object_events/pics/people/may/walking.png"],
  ["options", `${SPRITES}/items/devon-scope.png`],
  ["add-pc", `${SPRITES}/items/town-map.png`],
  ["poke-ball", `${SPRITES}/items/poke-ball.png`],
];
export const sqIcon = (id) => `${REL}/icons-sq/${id}.png`;
export const badgeArt = (n) => `${REL}/badges/${n}.png`;
export const typeArt = (n) => `${REL}/types/${n}.png`;
export const weatherArt = (kind) => `${BUNDLED}/weather/${kind}.gif`;

// The 128 px weather loops tiled into one wide strip: Herdr redraws every animated image each
// frame, so one wide GIF costs a fraction of nine small ones. Same frames, same timing.
export const WIDE_W = 1152, WIDE_H = 128;
const wideMade = new Set();
export const wideWeatherArt = (kind) => (wideMade.has(kind) ? `${REL}/weather-wide/${kind}-${WIDE_W}.gif` : null);
export async function ensureWideWeather(magick) {
  if (!magick) return;
  const [cmd, ...pre] = magick.convert;
  await fs.mkdir(`${DATA}/weather-wide`, { recursive: true });
  for (const kind of ["rain", "snow"]) {
    const out = `${DATA}/weather-wide/${kind}-${WIDE_W}.gif`;
    if (!(await have(out))) await exec(cmd, [...pre, `${appHome()}/${BUNDLED}/weather/${kind}.gif`, "-coalesce", "-virtual-pixel", "tile",
      "-set", "option:distort:viewport", `${WIDE_W}x${WIDE_H}`, "-distort", "SRT", "0", "+repage", "-loop", "0", out]).catch(() => null);
    if (await have(out)) wideMade.add(kind);
  }
}

// Game jingles: [file name in the DP library, seconds to keep (0 = all), bundled 8-bit stand-in].
const JINGLES = {
  heal: ["Pokémon Healed.mp3", 0, "welcome"],
  badge: ["Obtained a Badge!.mp3", 0, "caught"],
  evolved: ["Congratulations! Your Pokémon Evolved!.mp3", 0, "levelup"],
  elite: ["Victory! (Elite Four).mp3", 10, "caught"],
  halloffame: ["Congratulations on Entering the Hall of Fame!.mp3", 24, "welcome"],
};
const ready = new Set(); // jingles downloaded and converted

// The file to play for a sound name: a downloaded jingle, else the bundled 8-bit one.
export function sfxPath(name) {
  if (JINGLES[name]) return ready.has(name) ? `${REL}/sfx/${name}.mp3` : `${BUNDLED}/sfx/${JINGLES[name][2]}.mp3`;
  return `${BUNDLED}/sfx/${name}.mp3`;
}

export async function findFfmpeg() {
  const tries = [CONFIG.ffmpeg, "ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"].filter(Boolean);
  for (const t of tries) if ((await exec(t, ["-version"]).catch(() => null))?.code === 0) return t;
  return null;
}

const have = (p) => fs.exists(p).catch(() => false);
async function curlAll(pairs) {
  if (!pairs.length) return;
  const args = ["-sfL", "--retry", "2", "--connect-timeout", "10", "--parallel", "--parallel-max", "8"];
  for (const [file, url] of pairs) args.push("-o", file, url);
  await exec("curl", args).catch(() => null);
}

let started = null;
// Fetch everything missing (safe to call often: runs once per session).
export function ensureArt(magick) {
  started ??= (async () => {
    for (const d of ["badges", "types", "icons-sq", "sfx"]) await fs.mkdir(`${DATA}/${d}`, { recursive: true });
    const pairs = [];
    for (let n = 1; n <= 32; n++) if (!(await have(`${DATA}/badges/${n}.png`))) pairs.push([`${DATA}/badges/${n}.png`, `${SPRITES}/badges/${n}.png`]);
    await fs.mkdir(`${DATA}/ui`, { recursive: true });
    for (const [name, url] of UI_ART) if (!(await have(`${DATA}/ui/${name}.png`))) pairs.push([`${DATA}/ui/${name}.png`, url]);
    for (let n = 1; n <= 17; n++) if (!(await have(`${DATA}/types/${n}.png`))) pairs.push([`${DATA}/types/${n}.png`, `${SPRITES}/types/generation-iv/heartgold-soulsilver/${n}.png`]);
    await curlAll(pairs);
    // The trainer as you see him walking around in Emerald: the front-facing frame, its
    // background colour (the sheet's top-left pixel) made clear, trimmed and stood in a 32x32 square (shown 1:1, so its pixels stay sharp).
    if (magick) for (const who of ["trainer", "trainer-may"]) {
      if (await have(`${DATA}/ui/${who}-front.png`) || !(await have(`${DATA}/ui/${who}-ow.png`))) continue;
      const [cmd, ...pre] = magick.convert;
      await exec(cmd, [...pre, `${DATA}/ui/${who}-ow.png`, "-crop", "16x32+0+0", "+repage", "-fill", "none", "-draw", "color 0,0 replace",
        "-trim", "+repage", "-background", "none", "-gravity", "south", "-extent", "32x32", `${DATA}/ui/${who}-front.png`]).catch(() => null);
    }
    // Square sidebar/notification icons from the picker icons (those come from ensureIcons).
    if (magick && (await have(`${DATA}/icons/ready-493`)) && !(await have(`${DATA}/icons-sq/ready`))) {
      const [cmd, ...pre] = magick.convert;
      for (let id = 1; id <= 493; id++) {
        await exec(cmd, [...pre, `${DATA}/icons/${id}.png`, "-trim", "+repage", "-background", "none", "-gravity", "center",
          "-extent", "%[fx:max(w,h)]x%[fx:max(w,h)]", `${DATA}/icons-sq/${id}.png`]).catch(() => null);
      }
      await fs.writeFile(`${DATA}/icons-sq/ready`, String(Date.now()));
    }
    // Game jingles, quieted to the same level as the cries.
    const ff = await findFfmpeg();
    for (const [name, [file, secs]] of Object.entries(JINGLES)) {
      const out = `${DATA}/sfx/${name}.mp3`;
      if (await have(out)) { ready.add(name); continue; }
      if (!ff) continue;
      const tmp = `${DATA}/sfx/_${name}.mp3`;
      const r = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-o", tmp, `${DP}/${encodeURIComponent(file)}`]).catch(() => null);
      if (r?.code !== 0) continue;
      const trim = secs ? ["-t", String(secs)] : [];
      const fade = secs ? `,afade=t=out:st=${secs - 2}:d=2` : "";
      const c = await exec(ff, ["-v", "error", "-y", "-i", tmp, ...trim, "-af", `loudnorm=I=-30:TP=-8:LRA=11${fade}`, "-ar", "44100", "-ac", "1", "-b:a", "96k", out]).catch(() => null);
      await exec("rm", ["-f", tmp]).catch(() => null);
      if (c?.code === 0) ready.add(name);
    }
  })();
  return started;
}


// ---- Trees: Emerald's Hoenn tree, built from the decomp's general tileset and recoloured per scene ----
// The tileset PNG stores palette indices as greys (GREYS[i]: the GBA's 5-bit levels). These are the 8x8 tiles
// (index, h-flip, v-flip, x, y) that make one tree, from metatiles 454/455 (top layer) and 468/471/484/487.
const TREE_TILES = [[204, 0, 0, 8, 8], [205, 0, 0, 16, 8], [384, 0, 0, 0, 16], [9, 0, 0, 8, 16], [400, 0, 0, 0, 24], [25, 0, 0, 8, 24], [10, 0, 0, 16, 16], [11, 0, 0, 24, 16], [25, 1, 0, 16, 24], [27, 0, 0, 24, 24], [416, 0, 0, 0, 32], [41, 0, 0, 8, 32], [418, 0, 0, 0, 40], [419, 0, 0, 8, 40], [41, 1, 0, 16, 32], [43, 0, 0, 24, 32], [57, 1, 0, 16, 40], [59, 0, 0, 24, 40]];
const TREE_VERSION = 3;
const TILESET = "https://raw.githubusercontent.com/pret/pokeemerald/master/data/tilesets/primary/general/tiles.png";
const GREYS = [255, 238, 222, 205, 189, 172, 156, 139, 115, 98, 82, 65, 49, 32, 16, 0];
const g = (i) => { const v = GREYS[i].toString(16).padStart(2, "0"); return `#${v}${v}${v}`; };
const shade = (hex, to, f) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [p(hex), p(to)];
  return "#" + a.map((v, i) => Math.round(v * (1 - f) + b[i] * f).toString(16).padStart(2, "0")).join("");
};
// File names carry a hash of the colours: Herdr caches images by path, so a recolour needs a new name.
const treesMade = new Map(); // scene -> [relative path per leaf colour]
export const treeArt = (scene, n = 0) => { const list = treesMade.get(scene) ?? []; return list[n % list.length]; };
export const treeReady = (scene) => treesMade.has(scene);
const hashOf = (s) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h.toString(36); };

// One recoloured tree per scene: { name, trees: { trunk, leaves: [3 colours] } }.
export async function ensureTrees(magick, scenes) {
  if (!magick) return;
  const dir = `${DATA}/trees`;
  await fs.mkdir(dir, { recursive: true });
  const raw = `${dir}/tileset.png`;
  if (!(await have(raw))) await curlAll([[raw, TILESET]]);
  if (!(await have(raw))) return;
  const [cmd, ...pre] = magick.convert;
  // One tree per leaf colour, so a scene keeps its mix (autumn's orange, red and gold).
  for (const sc of scenes) {
    if (!sc.trees) continue;
    const made = [];
    for (const leaf of sc.trees.leaves) {
      const name = `${sc.name}-${hashOf(leaf + sc.trees.trunk + TREE_VERSION)}.png`;
      const out = `${dir}/${name}`;
      if (!(await have(out))) {
        const tiles = [];
        for (const [ti, hf, vf, x, y] of TREE_TILES) {
          tiles.push("(", raw, "-crop", `8x8+${(ti % 16) * 8}+${Math.floor(ti / 16) * 8}`, "+repage", ...(hf ? ["-flop"] : []), ...(vf ? ["-flip"] : []),
            "-transparent", g(0), ")", "-geometry", `+${x}+${y}`, "-composite");
        }
        // The game's four greens, light to dark, become shades of this leaf colour.
        const colours = [
          [1, shade(leaf, "#ffffff", 0.4)], [2, shade(leaf, "#ffffff", 0.12)], [3, shade(leaf, "#000000", 0.18)],
          [4, shade(leaf, "#000000", 0.6)], [6, sc.trees.trunk], [8, shade(sc.trees.trunk, "#000000", 0.4)],
        ];
        const recolour = [];
        for (const [i, c] of colours) recolour.push("-fill", c, "-opaque", g(i));
        for (const i of [12, 13, 14, 15]) recolour.push("-transparent", g(i)); // the grass around it
        const r = await exec(cmd, [...pre, "-size", "32x48", "xc:none", ...tiles, ...recolour, "-trim", "+repage", out]).catch(() => null);
        if (r?.code !== 0) continue;
      }
      made.push(`${REL}/trees/${name}`);
    }
    if (made.length) treesMade.set(sc.name, made);
  }
}
const lum = (h) => { const [r, gg, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.3 * r + 0.59 * gg + 0.11 * b; };
