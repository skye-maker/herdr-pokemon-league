# herdr-pokemon-league

A [Herdr](https://herdr.dev) mod set that turns your coding agents into a Pokémon team. Every agent is a pixel-art Pokémon (#1 to #493) roaming a strip at the bottom of the window. It earns a level for every turn it finishes, evolves, can be shiny, faints when its program exits, and keeps its level in a PC Box when you close the agent. There's a Pokédex with a trainer card, the 8 Kanto gym badges, the Elite Four, a Hall of Fame and a New Game+.

![Pokémon League](preview.png)

Built on [mathieucroset/herdr-pokemon-agents](https://github.com/mathieucroset/herdr-pokemon-agents) (MIT). Everything that mod does still works the same way.

## What's in it

| Folder | What it is | Needed? |
|---|---|---|
| `mods/pokemon-agents` | The strip, Pokédex, trainer card, wrap-up and every feature below | Yes |
| `mods/pokemon-sidebar` | Herdr's Agents list as your party: each agent's Pokémon as its icon, an HP bar for how much context it has left (with a Heal button at red HP that compacts it now), and Battling / Resting / Won! / Needs you! | Optional |
| `mods/pokemon-toast` | Notifications that show the agent's Pokémon and level | Optional |
| `mods/pokemon-chrome` | The sidebar's top and bottom: your trainer (Brendan or May as you see them walking around in Emerald) with your badge count, click for the Pokédex; Options and Add PC with Hoenn item icons | Optional |
| `mods/pokemon-status` | The bottom status bar: Player's PC, "6 Pokémon", a Poké Ball when one needs you | Optional |
| `mods/pokemon-spaces` | Herdr's Spaces list: its Emerald gym town's badge (the town in the tooltip; `"showTowns": true` puts it under the name), a blinking Poké Ball "!" when an agent there needs you, and computers named as PCs | Optional |

### Features

- **Your team:** one Pokémon per agent. Right-click one to choose which; click to jump to its agent. The agent you're in hops in front of the others.
- **Levels and evolution:** Lv 5 plus 1 level per finished turn. Pokémon evolve at their game level (stone, trade and friendship evolutions at Lv 20 or 36).
- **PC Box:** close an agent and its Pokémon waits in the box with its level. The next new agent takes it back out, from the same space first.
- **Unown messages:** on rare days (and on holidays) a row of Emerald's Unown spells a word in the sky. Click it to register Unown and collect the letters (28 forms). Pin words to dates with `"unownWords": { "01-04": "SHIP IT!" }` in settings.json.
- **Retiring:** a fully evolved Pokémon that has been on your team for a week retires to the PC Box, and its agent starts over with a new first-stage Pokémon at Lv 5 (one you haven't seen, when there is one), so you work through the whole Pokédex. Switch off with `"features": { "rotate": false }`.
- **Shinies:** 1 in 100 new agents, with sparkles and a ★.
- **Wild Pokémon:** one wanders by each day between 9am and 4pm. Click it to catch it.
- **Legendaries:** never handed out at random. One appears as the day's wild Pokémon at 250, 500 and 1,000 total turns, then every 500.
- **Pokédex:** trainer card, badges, your team, the PC Box (swap Pokémon in and out) and every Pokémon you've seen.
- **Badges, Elite Four, Champion:** 8 Kanto badges for milestones, then Lorelei, Bruno, Agatha and Lance. Beating them opens the Hall of Fame, turns your card gold and puts crowns on every label. New Game+ unlocks the 8 Johto badges and doubles the shiny odds.
- **Friday wrap-up and Save:** your week in one dialog, opened once on Friday from 3pm. Its Save button opens Emerald's save screen: tick the spaces to close (any still working are unticked), YES closes them with the save chime, and your team waits in the PC Box.
- **Start menu:** `cmd-shift-m` opens Emerald's Start menu: Pokédex, Pokémon (jump to an agent), Bag (files), your trainer card, Journal (the wrap-up), Save, Option. Arrow keys and Enter, or click.
- **Fainted agents:** when an agent's program exits, its Pokémon faints. Click it to heal it at the Pokémon Center: Claude Code, Codex and Hermes restart where they left off.
- **The world:** 14 pixel-art scenes that rotate daily (the tree scenes use Pokémon Emerald's own tree, recoloured: autumn orange, red and gold, cherry-blossom pink, dark forest green), the light follows the clock, live weather (rain, snow, fog, storms), and holiday decorations that go up a month ahead (New Year, Lunar New Year, Valentine's, Pokémon Day, St. Patrick's, Easter, July 4, Halloween, Thanksgiving, Hanukkah with a menorah, Christmas with a tree). Set your birthday and a tiered cake stands on the strip all that month.
- **Town looks:** with `pokemon-spaces`, each space's chats take a tint of its gym badge's type colour (Rain Badge Water blue, Heat Badge Fire orange...; the town map's colour when there's no badge), and a pane header can show a small framed picture of the town (see [RECIPE.md](RECIPE.md)).
- **Friendship:** two resting Pokémon from the same space turn to each other, and a heart floats between them.
- **Sounds:** cries when an agent finishes or needs you, plus jingles for level-ups, evolutions, catches, badges, the Elite Four, the Hall of Fame and healing.

## Install

Ask your agent: *"add the Herdr mods at github.com/skye-maker/herdr-pokemon-league"*. Or by hand:

```sh
git clone https://github.com/skye-maker/herdr-pokemon-league
cp -r herdr-pokemon-league/mods/* ~/.config/herdr-app/mods/
for m in pokemon-agents pokemon-sidebar pokemon-toast pokemon-spaces pokemon-chrome pokemon-status; do herdr-app check ~/.config/herdr-app/mods/$m; done
```

`pokemon-agents` places itself at the bottom of the window. If you replace an older `pokemon-agents` install, your Pokémon picks carry over.

The optional mods go in your own layout. Clone a shipped one first (`herdr-app do layout.clone`), then:

- **Sidebar icons:** change the `agents` block's `"mod": "agents"` to `"mod": "pokemon-sidebar"`.
- **Pokémon notifications:** add `"toast": "pokemon-toast"` to the layout's root node.
- **Pokémon spaces:** change the `spaces` block's `"mod": "spaces"` to `"mod": "pokemon-spaces"`.
- **Trainer header and Options / Add PC:** change both `"mod": "workspace-chrome"` blocks (`brand` and `sidebar-footer`) to `"mod": "pokemon-chrome"`.
- **Status bar:** change the `status` block's `"mod": "workspace-status"` to `"mod": "pokemon-status"`.

The Emerald menu boxes use the Press Start 2P font (OFL, in `mods/pokemon-chrome/fonts`); Herdr loads it at start, so restart Herdr once after installing.

Keys: merge [keys.json](keys.json) into `~/.config/herdr-app/keys.json`.

| Key | What it does |
|---|---|
| `alt-shift-p` | Pick the Pokémon for the agent you're in |
| `cmd-shift-m` | Start menu |
| `cmd-shift-x` | Pokédex |
| `cmd-shift-y` | Weekly wrap-up |

Needs `curl` and [ImageMagick](https://imagemagick.org) on PATH. Cries and game jingles also need [ffmpeg](https://ffmpeg.org); without it the mod uses its own 8-bit sounds and skips cries.

## Settings

Your choices go in `~/.config/herdr-app/data/pokemon-agents/settings.json`, so updating the mod never resets them. Every key is optional:

```json
{
  "trainerName": "Red",
  "features": { "weather": false, "sounds": true },
  "spaceLooks": { "Personal": "moss", "*": "graphite" },
  "weatherPlace": "Chicago",
  "ffmpeg": "/opt/homebrew/bin/ffmpeg",
  "birthday": "06-14",
  "spaceBadges": { "work": "Stone" },
  "spaceTowns": { "work": "Littleroot Town" },
  "townTint": 0.18,
  "trainerSprite": "brendan",
  "emeraldMenus": true,
  "hpCompactAt": 50,
  "pcNames": { "This computer": "Player's PC", "devbox": "Bill's PC" }
}
```

- `trainerName`: shown on the trainer card and in the Hall of Fame.
- `features`: turn any feature off. The names are in [features.js](mods/pokemon-agents/features.js).
- `spaceLooks`: give each space its own theme while it's shown; `"*"` covers the rest.
- `weatherPlace`: a city for the weather. If it's empty, wttr.in guesses from your connection.
- `ffmpeg`: where ffmpeg is, if Herdr can't find it on its own.
- `spaceBadges`, `spaceTowns`, `pcNames` (pokemon-spaces): by space or computer name. Without them, spaces get Hoenn's gym towns, picked so neighbouring spaces look different (Mauville, Dewford, Fortree...), spaces on this computer (Player's PC) get a random badge from Kanto, Johto, Hoenn or Sinnoh (no repeats, kept per space), and spaces on other machines show their town's gym badge (Dynamo, Knuckle, Feather...); a space whose town has no gym gets a Kanto or Johto badge; Kanto, Johto and Sinnoh towns and badges work by name too, this computer is Player's PC and others are Bill's PC, Lanette's PC and so on.
- `trainerSprite`: `brendan` or `may`, for the sidebar header.
- `emeraldMenus`: `false` drops the cream Emerald menu boxes and ▶ cursor for plain titles.
- `hpCompactAt`: for Hermes agents, the context % at which they compact (Hermes' `compression.threshold`, 50 by default); HP runs out there. Claude Code and Codex report their own.
- `townTint`: how much of the badge's type colour goes into the chat background (0.18 default, 0 for none; turn the town looks off with `"features": { "townBackdrops": false }`, or only the pane-header town picture with `"townPictures": false`).
- `birthday`: `MM-DD`. A tiered cake shows all that month, with balloons, confetti and a banner on the day.

The mod plays its own sounds for "needs you" and "finished". To avoid hearing Herdr's sound as well, point Herdr's at the bundled silent file in `~/.config/herdr-app/settings.json`:

```json
"sounds": { "enabled": true, "done": "mods/pokemon-agents/assets/sfx/silent.mp3", "blocked": "mods/pokemon-agents/assets/sfx/silent.mp3" }
```

Settings > Alerts mutes everything, including this mod.

## Type badges on your tabs and pane headers (optional)

The mod publishes each agent's Pokémon in shared state, so any tab bar or pane header mod can show it:

| Shared key | Value |
|---|---|
| `pokemon-agents-ids` | `{ <agent address>: <dex number> }` |
| `pokemon-agents-types` | `{ <pane id>: [type ids] }` (Gen 4 types, 1 to 17) |
| `pokemon-agents-panes` | `{ <pane id>: { id, name, shiny, level, tag } }` |

Type badge images are at `data/pokemon-agents/types/<type id>.png` (48 x 16). In a cloned tab or pane-header mod:

```js
const typeBadge = (pane) => {
  const types = (pane && shared("pokemon-agents-types")?.[pane]) || [];
  return types.length ? image(`data/pokemon-agents/types/${types[0]}.png`).w(48).h(16).flex_none() : null;
};
```

## What it reaches

- **Network:** sprites, icons, cries, badge and type art from raw.githubusercontent.com (PMD SpriteCollab, PokeAPI); the Diamond & Pearl jingles from archive.org; the weather from wttr.in every 30 minutes. Everything is downloaded once into `~/.config/herdr-app/data/pokemon-agents/`. Nothing is sent anywhere else.
- **Programs:** `curl`, ImageMagick and ffmpeg to fetch and convert art and sound. For fainted agents it reads each pane's foreground process. Healing one types the restart command into that pane with `hc send`. For Hermes users it runs `ps` to find the pane's terminal and reads Hermes' own `~/.hermes/terminal-sessions/` notes, so it can resume the exact chat.
- **Files:** its own folder, `data/pokemon-agents/`, and the Hermes notes above (only if they exist).

## Credits

- Original mod: [mathieucroset/herdr-pokemon-agents](https://github.com/mathieucroset/herdr-pokemon-agents), MIT.
- Sprites: [PMD SpriteCollab](https://github.com/PMDCollab/SpriteCollab) by the PMDCollab artists, CC BY-NC 4.0 (per-sprite credits in their repo). Downloaded at run time, not shipped here.
- Icons, badges, type badges and cries: [PokeAPI/sprites](https://github.com/PokeAPI/sprites) and [PokeAPI/cries](https://github.com/PokeAPI/cries). Downloaded at run time.
- Jingles: the Pokémon Diamond & Pearl Sound Library, released for free by The Pokémon Company, via [archive.org](https://archive.org/details/pokemon-dp-sound-library-87200). Downloaded at run time, not shipped here.
- The 8-bit welcome, level-up and catch sounds and the rain and snow loops in `assets/` were made for this mod (MIT).
- `pokemon-sidebar` is a modified copy of Herdr's shipped `agents` mod, and `pokemon-toast` started from the shipped `toast` mod. Herdr is Apache 2.0; see [NOTICE](NOTICE) and [LICENSE-APACHE](LICENSE-APACHE).
- Pokémon and all related names are trademarks of Nintendo, Creatures and GAME FREAK. This is an unofficial fan mod, not affiliated with them.

Code: MIT, except the two mods noted in [NOTICE](NOTICE). Built for Herdr 0.1.21.
