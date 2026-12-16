// Unown messages: on rare days a row of Unown floats across the sky and spells a word.
// Holidays and your birthday have their own words, settings.json "unownWords" can pin a word
// to a date ({ "01-04": "SHIP IT" }), and about one weekday in seven gets a random one.
// Click any letter to find them: Unown goes in the Pokédex and the letters you've seen are kept.
// Letters are Pokémon Emerald's Unown sprites (PokeAPI/sprites), downloaded on first use and
// trimmed with ImageMagick into ~/.config/herdr-app/data/pokemon-agents/unown/.
import { exec, appHome } from "herdr";
import * as fs from "fs/promises";
import { CONFIG } from "./features.js";
import { dayKey } from "./extras.js";

const REL = "data/pokemon-agents/unown";
const DATA = `${appHome()}/${REL}`;
const SRC = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-iii/emerald";
export const FORMS = [..."abcdefghijklmnopqrstuvwxyz", "exclamation", "question"];
export const formOf = (ch) => (ch === "!" ? "exclamation" : ch === "?" ? "question" : /^[a-z]$/i.test(ch) ? ch.toLowerCase() : null);

const SIZES = new Map(); // form -> { w, h } of the trimmed sprite
// v2: a pale 1px outline so the dark letters read against a night sky (Herdr caches images by path).
const ART_V = 2;
export const unownArt = (form) => (SIZES.has(form) ? { path: `${REL}/${form}-v${ART_V}.png`, ...SIZES.get(form) } : null);

let started = null;
export function ensureUnown(magick) {
  if (!magick) return Promise.resolve();
  started ??= (async () => {
    await fs.mkdir(DATA, { recursive: true });
    const [cmd, ...pre] = magick.convert;
    for (const f of FORMS) {
      const out = `${DATA}/${f}-v${ART_V}.png`;
      if (!(await fs.exists(out).catch(() => false))) {
        const raw = `${DATA}/${f}.png`; // the sprite as downloaded, trimmed
        if (!(await fs.exists(raw).catch(() => false))) {
          const tmp = `${DATA}/_${f}.png`;
          const url = `${SRC}/${f === "a" ? "201" : `201-${f}`}.png`;
          const r = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-o", tmp, url]).catch(() => null);
          if (r?.code !== 0) continue;
          await exec(cmd, [...pre, tmp, "-trim", "+repage", raw]).catch(() => null);
          await exec("rm", ["-f", tmp]).catch(() => null);
        }
        await exec(cmd, [...pre, raw, "-bordercolor", "none", "-border", "1", "(", "+clone", "-channel", "RGB", "-fill", "#dfe8ff", "-colorize", "100", "+channel",
          "-morphology", "Dilate", "Diamond:1", "-channel", "A", "-evaluate", "multiply", "0.7", "+channel", ")", "+swap", "-compose", "over", "-composite", out]).catch(() => null);
      }
      const id = await exec(cmd, [...pre, out, "-format", "%w %h", "info:"]).catch(() => null);
      const [w, h] = String(id?.stdout ?? "").trim().split(/\s+/).map(Number);
      if (w > 0 && h > 0) SIZES.set(f, { w, h });
    }
  })();
  return started;
}

// Holiday words show only on the day itself (when the holiday banner is up).
const HOLIDAY_WORDS = {
  newyear: "HAPPY NEW YEAR", lunar: "GOOD LUCK", valentine: "LOVE", pokemonday: "POKEMON", stpatrick: "LUCKY",
  easter: "HOP HOP", july4: "USA", halloween: "BOO!", thanksgiving: "THANKS", hanukkah: "SHALOM", christmas: "MERRY XMAS",
  birthday: "HAPPY BDAY",
};
const RANDOM_WORDS = ["SHIP IT", "NICE", "GG", "FOCUS", "GO TEAM", "LGTM", "YOU GOT THIS", "HELLO", "WOW", "KEEP GOING", "ONE MORE", "COFFEE?", "BIG DAY", "ON A ROLL"];
export const RANDOM_ODDS = 7; // about one weekday in seven

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const clean = (w) => String(w ?? "").toUpperCase().replace(/[^A-Z!? ]/g, "").replace(/\s+/g, " ").trim().slice(0, 18);

// Today's word, or null. evs = the strip's eventsToday() (holidays and birthday, with banner text on the day).
export function unownWordToday(evs, force) {
  if (force) return clean(force) || null;
  const d = new Date();
  const mmdd = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const custom = CONFIG.unownWords?.[mmdd];
  if (custom) return clean(custom) || null;
  for (const ev of evs ?? []) if (ev.banner && HOLIDAY_WORDS[ev.name]) return HOLIDAY_WORDS[ev.name];
  const wd = d.getDay();
  if (wd === 0 || wd === 6) return null;
  const day = dayKey(d);
  if (hash(`unown:${day}`) % RANDOM_ODDS !== 0) return null;
  const name = CONFIG.trainerName && CONFIG.trainerName !== "Trainer" ? clean(`HI ${CONFIG.trainerName}`) : null;
  const pool = name ? [...RANDOM_WORDS, name] : RANDOM_WORDS;
  return pool[hash(`unownword:${day}`) % pool.length];
}
