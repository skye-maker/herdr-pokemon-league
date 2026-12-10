// Each Pokémon's cry, played when its agent finishes. Cries come from PokeAPI's cries repo
// (OGG), converted once to MP3 with ffmpeg into ~/.config/herdr-app/data/pokemon-agents/cries/.
import { exec, appHome, playSound, settings } from "herdr";
import * as fs from "fs/promises";
import { findFfmpeg, sfxPath } from "./art.js";

const REL = "data/pokemon-agents/cries";
const DIR = `${appHome()}/${REL}`;
const SRC = "https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest";

const ffmpeg = findFfmpeg;

const pending = new Set();
async function ensureCry(id) {
  const mp3 = `${DIR}/${id}.mp3`;
  if (await fs.exists(mp3).catch(() => false)) return `${REL}/${id}.mp3`;
  const ff = await ffmpeg();
  if (!ff) return null;
  await fs.mkdir(DIR, { recursive: true });
  const ogg = `${DIR}/${id}.ogg`;
  const r = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-o", ogg, `${SRC}/${id}.ogg`]);
  if (r.code !== 0) return null;
  const c = await exec(ff, ["-v", "error", "-y", "-i", ogg, "-af", "loudnorm=I=-30:TP=-8:LRA=11", "-ar", "44100", "-ac", "1", "-b:a", "96k", mp3]); // quiet, like the others
  await exec("rm", ["-f", ogg]).catch(() => null);
  return c.code === 0 ? `${REL}/${id}.mp3` : null;
}

// Plays the cry (respects Settings > Alerts being off).
export async function playCry(id) {
  if (settings()?.sounds?.enabled === false) return;
  if (pending.has(id)) return;
  pending.add(id);
  try {
    const path = await ensureCry(id);
    if (path) playSound(path);
  } finally {
    pending.delete(id);
  }
}

// "Needs you": the cry pitched up and played twice, built once per Pokémon.
export async function playUrgent(id) {
  if (settings()?.sounds?.enabled === false) return;
  const key = `u${id}`;
  if (pending.has(key)) return;
  pending.add(key);
  try {
    const out = `${DIR}/${id}-urgent.mp3`;
    if (!(await fs.exists(out).catch(() => false))) {
      const src = await ensureCry(id);
      const ff = await ffmpeg();
      if (!src || !ff) return;
      const r = await exec(ff, ["-v", "error", "-y", "-i", `${appHome()}/${src}`, "-filter_complex",
        "[0]asetrate=44100*1.25,aresample=44100,asplit[a][b];[b]adelay=180[c];[a][c]concat=n=2:v=0:a=1", "-b:a", "96k", out]);
      if (r.code !== 0) return;
    }
    playSound(`${REL}/${id}-urgent.mp3`);
  } finally {
    pending.delete(key);
  }
}

// Jingles: the 8-bit ones shipped in assets/sfx, or the game's (see art.js) once downloaded.
let lastSfx = 0;
export function playSfx(name, gap = 2500) {
  if (settings()?.sounds?.enabled === false) return;
  const now = Date.now();
  if (now - lastSfx < gap) return; // a burst of level-ups chimes once
  lastSfx = now;
  playSound(sfxPath(name));
}
