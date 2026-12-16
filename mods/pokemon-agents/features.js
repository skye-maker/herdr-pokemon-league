// Switches and settings. Defaults live here; your own choices go in
// ~/.config/herdr-app/data/pokemon-agents/settings.json (so updating the mod never resets them):
//
//   {
//     "trainerName": "Ash",
//     "features": { "weather": false },
//     "spaceLooks": { "Personal": "moss", "*": "graphite" },
//     "weatherPlace": "Chicago",
//     "ffmpeg": "/opt/homebrew/bin/ffmpeg",
//     "birthday": "06-14"
//   }
import { appHome, shared, setShared } from "herdr";
import * as fs from "fs/promises";

export const FEATURES = {
  levels: true, // agents earn a level per finished turn and evolve
  shiny: true, // 1 in 100 new agents is shiny (1 in 50 after you become Champion)
  dex: true, // Pokédex dialog (pokemon-agents.dex)
  spaceLooks: true, // each space can wear its own theme (see spaceLooks)
  wild: true, // a wild Pokémon wanders by once a day; click to catch it
  timeOfDay: true, // the scene's light follows the clock
  weather: true, // live rain/snow/fog/storms from wttr.in
  trainer: true, // trainer card, badges, Elite Four, Champion
  legends: true, // legendaries only appear as wild encounters at task milestones
  friendship: true, // resting Pokémon from the same space face each other with a heart
  sounds: true, // jingles for level-ups, evolutions, catches, badges, healing
  urgentCry: true, // "needs you" plays the Pokémon's cry, higher and twice
  wrapup: true, // Friday from 3pm the weekly wrap-up opens once (pokemon-agents.wrap)
  fainted: true, // an agent whose program exited faints; click it to restart it
  spotlight: true, // the agent you're in hops in front of the others
  unown: true, // on rare days (and holidays) a row of Unown spells a word in the sky; click to find them
  rotate: true, // a fully evolved Pokémon that has been on your team a week retires to the PC box; a new one joins at Lv 5
  townPictures: true, // pane headers show a small framed picture of the space's town (needs townBackdrops)
  townBackdrops: true, // chats take a tint of the space's town, pane headers show its picture (needs pokemon-spaces or spaceTowns)
};

export const CONFIG = {
  trainerName: "Trainer", // shown on the trainer card and in the Hall of Fame
  spaceLooks: {}, // space name -> theme (graphite, ink, moss, paper, or a themes/ file); "*" = every other space
  weatherPlace: "", // "" = guess from your internet connection
  ffmpeg: "", // path to ffmpeg if it isn't on Herdr's PATH (needed for cries and game jingles)
  birthday: "", // "MM-DD": a tiered cake all that month, confetti and a banner on the day
  spaceTowns: {}, // space name -> town (e.g. "Pallet Town"); pokemon-spaces shows it and the chat panes show its map
  unownWords: {}, // "MM-DD" -> word the Unown spell that day (letters, spaces, ! and ?)
  townTint: 0.18, // how much of the town's colour goes into the chat background (0 = none)
};

// Read settings.json once; fills FEATURES and CONFIG in place (every copy of the mod shares them).
let loaded = null;
export function loadSettings() {
  loaded ??= (async () => {
    try {
      const s = JSON.parse(await fs.readFile(`${appHome()}/data/pokemon-agents/settings.json`, "utf8"));
      if (s && typeof s === "object") {
        for (const [k, v] of Object.entries(s.features ?? {})) if (k in FEATURES) FEATURES[k] = !!v;
        for (const k of Object.keys(CONFIG)) if (s[k] !== undefined) CONFIG[k] = s[k];
        // pokemon-spaces, pokemon-chrome, pokemon-sidebar and pokemon-status read their part of the file from here
        const forSpaces = { spaceBadges: s.spaceBadges, spaceTowns: s.spaceTowns, pcNames: s.pcNames, trainerName: s.trainerName, showTowns: s.showTowns, trainerSprite: s.trainerSprite, emeraldMenus: s.emeraldMenus };
        if (JSON.stringify(shared("pokemon-agents-settings") ?? {}) !== JSON.stringify(forSpaces)) setShared("pokemon-agents-settings", forSpaces);
      }
    } catch {}
    return CONFIG;
  })();
  return loaded;
}

// Test aids (leave as they are): shiny panes, XP per finished turn, stand-in labels for screenshots.
export const FORCE_SHINY = [];
export const XP_PER_TURN = 1;
export const FORCE_UNOWN = null; // e.g. "SHIP IT" to show the Unown today
export const ROTATE_DAYS = 7; // days a fully evolved Pokémon stays on the team before it retires
export const PREVIEW_TAGS = null; // e.g. ["api", "docs", "web"]
