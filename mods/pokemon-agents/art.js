// Art and game jingles that aren't shipped in this repo: downloaded once on first use into
// ~/.config/herdr-app/data/pokemon-agents/ (like the sprites and cries).
//   badges/<1-24>.png   gym badges (Kanto 1-8, Johto 9-16, Hoenn 17-24) PokeAPI/sprites
//   types/<1-17>.png    HeartGold/SoulSilver type badges            PokeAPI/sprites
//   icons-sq/<id>.png   menu icons trimmed to squares (ImageMagick) from the picker icons
//   ui/<name>.png       trainer overworld sprite (Brendan/May, Emerald) and item icons   pret/pokeemerald, PokeAPI/sprites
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
    for (let n = 1; n <= 24; n++) if (!(await have(`${DATA}/badges/${n}.png`))) pairs.push([`${DATA}/badges/${n}.png`, `${SPRITES}/badges/${n}.png`]);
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
