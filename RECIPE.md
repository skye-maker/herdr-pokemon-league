# Pokémon League

A strip along the bottom of the Herdr window where every agent is a pixel-art Pokémon (#1 to #493) walking through a pixel-art scene. Agents earn levels for finished turns and evolve. They can be shiny, faint when their program exits, and wait in a PC Box when their agent closes. A Pokédex dialog holds a trainer card with gym badges, the Elite Four and a Hall of Fame. Two companion mods put each agent's Pokémon in the Agents sidebar and on notifications.

![Pokémon League](preview.png)

## What you see

- **The strip** (`pokemon-agents`, `mod.json` `{ "place": "bottom", "size": 112 }`), full width, 112 px tall by default.
  - **The scene** is pixel art on a 2 px grid, chosen by the local calendar day from 14 scenes in a fixed order: night, meadow, beach, sunset, snow, desert, cave, underwater, autumn, city, blossom, volcano, forest, space.
  - **The sky** is 6 flat color bands, with 4 px checkerboard dither seams between them.
  - **Hills** are 4 px columns with a lighter 2 px rim.
  - **The ground** starts 22 px above the bottom: a 3 px lighter edge line, then the ground color with darker and lighter 2 px specks.
  - **Each scene's extras:** stars and a moon, a sun and drifting clouds, sea waves, snowy pines, cacti, stalactites with glowing crystals, kelp and bubbles, round-canopy trees with dark outlines, lit city windows, a volcano with lava cracks, fireflies, and a ringed planet.
- **Light:** a translucent color wash by the clock.
  - 5 to 8: `#ffb07a` at 16 %
  - 8 to 16: none
  - 16 to 18: `#ff9a3a` at 14 %
  - 18 to 20: `#5a3a98` at 28 %
  - 20 to 5: `#0a1030` at 45 %, plus twinkling stars
  - Scenes that are already dark get 12 to 15 %.
- **Weather:** tiled 128 px animated GIFs for rain and snow, a white flash for storms, and drifting translucent bands for fog. Cave, space and underwater scenes get no weather.
- **Trees (`ensureTrees` in art.js):** Emerald's Hoenn tree, built at run time from pret/pokeemerald's primary general `tiles.png` (greys = palette indices: 255, 238, 222, 205, 189, 172, 156, 139, 115, 98, 82, 65, 49, 32, 16, 0): 18 8x8 tiles from metatiles 454/455 (top layer) and 468/471/484/487, composited with ImageMagick, grass indices 12-15 made clear, trimmed to 32x36. Each leaf colour of a scene becomes one tree: index 1 = leaf mixed 40% white, 2 = 12% white, 3 = 18% black, 4 (outline and shadow) = 60% black, 6/8 = trunk and trunk 40% black. File names carry a hash of the colours (Herdr caches images by path). Front-row trees at 2x, back-row at 1.5x and 85% opacity.
- **Holidays:** decorations go up 30 days before each holiday and come down after it. At most two show at once (ongoing or soonest first), plus the birthday month. A "Happy ___" pill shows at the top left on the day itself.
  - New Year (fireworks and confetti), Lunar New Year (lanterns), Valentine's (hearts), Feb 27 Pokémon Day (Poké Balls).
  - St. Patrick's (shamrocks and gold), Easter (eggs, date computed), July 4 (fireworks), Halloween (pumpkins and bats).
  - Thanksgiving (pumpkins and leaves), Hanukkah (blue lights; a menorah, unlit until the first night, then lit to the night), Christmas (light string, snow, a pixel tree with a star and blinking ornaments, presents in the last 10 days).
  - Birthday (`settings.json` `"birthday": "MM-DD"`): a three-tier pink and cream cake with sprinkles and three flickering candles all month; balloons, confetti and "Happy Birthday, <trainer>!" on the day.
- **One Pokémon per agent:**
  - **Sprite:** from PMD SpriteCollab sheets, pixel-doubled (taller than 64 px: 1x), feet on the ground line, in a 128 px column.
  - **Name tag:** 18 px under the feet, in a square-cornered navy box (`#101a3ed9`) with a light blue border (`#8aa4e8aa`). It holds a 4 px status square and the tab or space name.
  - **Hover:** the tag shows `★ Name Lv N · tag`.
  - **Shiny:** 4 pixel sparkles (`#fff6a8`) blink around the sprite.
  - **Champion:** a pixel crown sits in every tag.
- **Wild Pokémon:** walks around with a green tag, "Wild Pidgey" (legendaries: purple, "Legendary Mewtwo").
- **The Pokédex** (dialog, 660 x 560, navy `#0c1430`), from top to bottom:
  - the trainer card: name, tasks, evolutions, catches, streak, 8 badge images (faded until earned), and the Elite Four row of type badges plus CHAMPION. It's gold when you're Champion, with the Johto row added.
  - Your Team (icon, `Name Lv N`, tag)
  - the PC Box
  - a grid of every Pokémon seen, with count and ★
- **Weekly wrap-up** (dialog, 560 x 520): a Mon to Fri bar chart of finished turns; evolutions, catches, new badges and streak; the team with levels gained this week.
- **Hall of Fame** (dialog, 600 x 460, gold `#ffd24a` border): the team when you became Champion.
- **`pokemon-sidebar`:** Herdr's Agents list, with a 20 px square icon of each agent's Pokémon in place of the program icon.
- **`pokemon-spaces`:** a clone of the shipped `spaces` mod. Each space's letter tile becomes a badge. Spaces on this computer draw a random one of PokeAPI badges 1-32 (Kanto, Johto, Hoenn, Sinnoh; unused first, saved in shared `pokemon-spaces.random`); spaces on other machines show the gym badge of their town (Rustboro Stone 17, Dewford Knuckle 18, Mauville Dynamo 19, Lavaridge Heat 20, Petalburg Balance 21, Fortree Feather 22, Mossdeep Mind 23, Sootopolis Rain 24; PokeAPI badge art from pokemon-agents' data folder; towns without a gym get Kanto/Johto badges; overridable by name), the row grows to 38 px for a town subtitle (the 8 gym towns first, ordered for contrasting colours: Mauville, Dewford, Fortree, Sootopolis, Rustboro, Lavaridge, Petalburg, Mossdeep; then the rest), a 12x12 pixel Poké Ball with a yellow "!" blinks at the row's right while the space's status is `blocked`, and machine headers read Player's PC / Bill's PC / Lanette's PC... Settings come through shared `pokemon-agents-settings`, which pokemon-agents publishes (a mod can't read another mod's data folder).
- **Sidebar, Emerald style:** `pokemon-chrome` (clone of workspace-chrome) shows Brendan (or May) as the Emerald overworld sprite: the front-facing frame of pret/pokeemerald's `object_events/pics/people/<who>/walking.png` (16x32 frames), background colour cleared, stood in a 32x32 square and drawn 1:1, then a cream box (#f8f8f0, 2 px #4a5868 border, Press Start 2P 8 px #404040) with the name and the earned-badge count; the name drops into the tooltip when the sidebar leaves under 120 px. Click runs `pokemon-agents.dex`. Footer rows: Options (Devon Scope icon) and Add PC (Town Map icon). The same box titles SPACES and PARTY, and a ▶ marks the active space and focused agent.
- **HP bars (`pokemon-sidebar`):** every 20 s, `hc read <agent> --lines 8` and parse Claude Code's "Context left until auto-compact: N%", Codex's "N% context left", or Hermes' "[███░] N%" used (HP = 1 - N / 50, Hermes compacting at 50%). A 70 px bar under the name: green over 50%, yellow over 20%, red below. States read Battling, Resting, Won!, Needs you! (with a Poké Ball).
- **Heal (Pokémon Center):** at HP <= 20% on an idle or done agent, a pink HEAL pill sits beside the bar. Click: `hc send --if idle <agent> /compress` (Hermes) or `/compact` (Claude Code, Codex), given up after 15 s (hc waits while you have a draft); then shared `pokemon-agents-healing` and `pokemon-agents.healed`, which plays the DP "Pokémon Healed" jingle and posts "<Pokémon> is healing: compacting its memory." The pill reads HEALING until HP climbs back over 20%.
- **Start menu (`menus.js`, `pokemon-agents.start`, cmd-shift-m):** a 300x300 frameless dialog: Emerald window (cream #f8f8f0, slate #4a5868 outline, light blue #a8c0e0 inner line), Press Start 2P 10 px, ▶ cursor, up/down/enter/esc, a help line underneath. POKéDEX and <NAME> open the Pokédex, POKéMON opens Herdr's picker, BAG shows the files panel, JOURNAL the wrap-up, SAVE the save screen, OPTION Herdr's settings.
- **Save screen (`pokemon-agents.save`, and the wrap-up's button):** PLAYER / BADGES / POKéDEX / THIS WEEK box, a "CLOSE THESE SPACES" checklist (spaces with a working agent start unticked and say STILL BATTLING), "WOULD YOU LIKE TO SAVE THE GAME?" with YES / NO. YES: "SAVING... DON'T TURN OFF THE POWER." for 1.4 s, `space.close {id, confirmed: true}` for each ticked space, an 8-bit save chime (`assets/sfx/save.mp3`, made for this mod), "<NAME> SAVED THE GAME.", then it closes itself.
- **`pokemon-status`:** Player's PC / Bill's PC..., "N Pokémon", "· [Poké Ball] N needs you!".
- **`pokemon-toast`:** notifications in the same navy box with a 2 px light blue border. Toasts about an agent show its Pokémon at 36 px and title `★ Name (Lv N): <Herdr's title>`.

## How it behaves

- **Statuses:**
  - Working: walks at 70 px/s.
  - Idle: strolls at 32 px/s, pausing 4 to 12 s.
  - Idle 3 or more minutes (tab unchanged): sleeps, with a "zZ" bubble.
  - Blocked: stops, with a pulsing red "!".
  - Done (finished unseen): green check, and its cry plays.
  - Blocked also plays the cry 1.25x faster and twice.
- **Clicks:**
  - Click a Pokémon: `pane.focus`.
  - Right-click: the picker dialog, which searches by name or number.
  - Click the wild one: a Poké Ball wobbles for 1.8 s, then a "Gotcha!" toast; it goes to the PC Box.
  - Click a fainted one: heal it.
  - Click a toast: run its action.
- **Spotlight:** the focused agent's Pokémon hops 4 px (700 ms), gets a yellow shadow and is drawn last.
- **Friendship:** two resting (idle or asleep) Pokémon from the same space, within 110 px, turn to face each other, and a pixel heart bobs between them.
- **Levels:** level = 5 + finished turns (max 100). A turn counts when a status goes from working to idle or done, and from herdr-core's own turn counter, so turns missed while the strip wasn't running still count.
- **Evolution:** on a level-up, if the Pokémon has an evolution at or below its new level, it becomes it. Branches are picked by a hash of the pane. You get a toast and the evolution jingle.
- **PC Box:** a pane that's been gone for 2 minutes, at least 2 minutes after the strip started, moves its `{id, xp, shiny, space}` into the box. A new agent takes the box Pokémon from its own space first, else the highest XP. In the Pokédex, click a team member then a box Pokémon to swap them.
- **Unown (`unown`, unown.js):** word = settings `unownWords["MM-DD"]`, else the holiday/birthday word when its banner is up, else on weekdays where hash(`unown:<day>`) % 7 == 0 a random word. Letters are PokeAPI Emerald sprites `generation-iii/emerald/201[-x].png` (a-z, exclamation, question), downloaded, trimmed and given a pale 1px outline (`<form>-v2.png`). Drawn live (clickable) at top 10, each letter bobbing on its own period, with a caption. Click: shared `pokemon-agents-unown` {day, found, forms, words}, Unown (#201) to the Pokédex, cry.
- **Retiring (`rotate`):** shared `pokemon-agents-final` records when each pane's Pokémon reached a final form (no entry in `EVOLVES`). After `ROTATE_DAYS` (7), and only while the agent isn't working, it goes to the box with `retired: true` and the pane gets a new base form (nothing evolves into it, no legendaries) at xp 0: an unseen one first, then one whose line has unseen members, then any; never one already on screen. New agents never unbox retired Pokémon; a Pokédex swap restarts the week. On first run, current finals are dated from when the species entered the Pokédex.
- **Shiny:** 1 in 100 new agents (by pane hash), 1 in 50 after Champion.
- **Wild Pokémon:** once a day it appears at a hashed time between 9:00 and 16:00, with a toast and its cry, and stays until it's caught or the day ends. Legendaries never come from assignment. Crossing 250, 500 or 1,000 total turns (then every +500) makes the next wild one a legendary not yet caught.
- **Badges:**
  - Kanto: Boulder (first turn), Cascade (100), Thunder (first evolution), Rainbow (first catch), Soul (own a shiny), Marsh (10-workday streak), Volcano (500), Earth (1,000).
  - Elite Four, after all 8: Lorelei (20-workday streak), Bruno (2,000), Agatha (10 evolutions), Lance (3 legendaries).
  - Then Champion: the Hall of Fame opens with its music.
  - New Game+ Johto: Zephyr 1,250, Hive 25 evolutions, Plain 10 catches, Fog 3 shinies, Storm 30-workday streak, Mineral 2,500, Glacier 100 seen, Rising 3,000.
  - Streaks count weekdays only.
- **Fainted:** a pane whose agent ran a non-shell program and now has only the shell in front shows its Pokémon asleep at 45 % opacity, with "fainted · click to heal". Healing plays the Pokémon Center jingle and sends the restart command: `hermes --resume <session>`, `claude --continue` or `codex resume --last`.
- **Wrap-up:** opens on Friday at or after 15:00, once per week. The weekly counters reset on Monday.
- **Space looks:** while a space is shown, `app.theme` is set from `settings.json` `spaceLooks`.

## Built from

- **`pokemon-agents`:**
  - `main.js`: the view, with props `{ picker | dex | wrap | hof }` for the dialogs. A 250 ms tick handles movement, XP, the box, wild Pokémon, fainting and milestones.
  - `sprites.js`: PMD sheets into GIFs, via ImageMagick.
  - `cries.js`: PokeAPI cries, from OGG to MP3 with ffmpeg `loudnorm=I=-30`.
  - `art.js`: badges, type art, square icons and the Diamond & Pearl jingles, downloaded on first use.
  - `extras.js`: legendaries, time of day, weather from wttr.in `?format=j1`, and the badge tables.
  - `features.js`: switches, plus `settings.json` overrides.
  - `names.js`, `types.js` and `evolutions.js`: built from PokeAPI's CSVs.
  - Scenery is drawn with `window.paint_path` and `PathBuilder` pixel runs, which are memoized.
- **`herdr` calls:** `agents`, `terminals`, `panes`, `spaces`, `shared`/`setShared`, `notify`, `openOverlay`, `run("pane.focus" | "app.theme")`, `playSound`, `exec` (`curl`, `magick`, `ffmpeg`, `ps`, `hc send`), `nextCommand` (`pick`, `dex`, `wrap`, `hof`).
- **Shared state:**
  - `pokemon-agents` (picks), `-xp`, `-shiny`, `-box`, `-dex`, `-trainer`, `-wild`, `-turns`, `-weather`
  - read by the other mods: `-ids`, `-types`, `-panes`
- **`pokemon-sidebar`:** a clone of shipped `agents`; `icon()` prefers `data/pokemon-agents/icons-sq/<id>.png`.
- **Town looks (`towns.js`):** the active space's town map (Serebii PokéEarth, Emerald screenshots `hoenn-th/<n>.png`, 240x160) is downloaded once into `data/pokemon-agents/towns/`. Its colour is the map's average with saturation pushed up (`-modulate 100,220`, 1x1, `-modulate 100,180`), mixed 18% into the theme's `background`, and set as the chat block's pane frame `background` with root `terminal_opacity: 0`, so the terminal is see-through over it and the theme itself is untouched. The frame's old background is kept in shared `pokemon-agents-pane-bg`. A 120x80 thumbnail is published as shared `pokemon-agents-town` `{ town, thumb }`; a pane header mod can show it:
  ```js
  const town = shared("pokemon-agents-town");
  if (town?.thumb) header.child(div().p(1).rounded(3).bg("#f8f8f0").border_1().border_color("#4a5868").tooltip(town.town)
    .child(image(town.thumb).w(36).h(24).rounded(2)));
  ```
- **`pokemon-spaces`:** the layout's `spaces` block.
- **`pokemon-chrome`:** the `brand` and `sidebar-footer` blocks. **`pokemon-status`:** the `status` block.
- **`pokemon-toast`:** the layout root's `"toast"`; it looks the agent up by `action.args.pane`.

## Watch out

- Renders are time-boxed. Memoize scenery geometry, or a cold `herdr-app check` can report `interrupted`. Guard network calls and timers in `init` with `checking()`.
- `.loop()` motion is there-and-back only. Falling rain and snow are therefore GIFs, not loops.
- Herdr drops an agent from `agents()` when its program exits. Fainted Pokémon are pseudo-agents built from `panes()` plus remembered tab and space info.
- Mods can't import across mod folders. The companion mods read shared state and the data folder.
- `toLocaleDateString` options are ignored, so format dates by hand.
- Very short sounds get louder under `loudnorm`; use a plain `volume` filter for them.
- Gen 4 types only (no Fairy). Pokémon #1 to #493 only.

## Done when

- `herdr-app check` passes for all three mods.
- A strip shows one walking Pokémon per agent over a scene that changes with the date.
- An agent that finishes a turn gains a level (hover shows `Lv 6`). With `XP_PER_TURN` raised, a Pokémon evolves, with a toast.
- Closing an agent and opening a new one in the same space brings its Pokémon back from the PC Box at the same level.
- `pokemon-agents.dex` opens the Pokédex with the trainer card and badge images. `pokemon-agents.wrap` opens the wrap-up. `pokemon-agents.hof` opens the Hall of Fame.
- Exiting an agent's program shows it fainted; clicking it restarts the agent.
- With the companion mods in the layout, the sidebar shows Pokémon icons, and a finished agent's toast shows its Pokémon and level.
