# Changelog

## 1.2.0 (2026-12-16)

- New switch `townPictures` (on by default): turn it off to drop the small town picture from pane headers.
- Space colours follow the gym badge's type (Water blue, Grass green, Poison purple...) instead of the town map. pokemon-spaces publishes shared `pokemon-spaces-badges` {space id: {badge, type}}; the badge tooltip names the type.
- Player's PC spaces get a random gym badge from all four regions (Kanto, Johto, Hoenn, Sinnoh; 32 badges, no repeats, kept per space). Other machines keep their town's gym badge. Sinnoh badges (25-32) are downloaded with the rest; badge names work in `spaceBadges` too, and the tooltip names the region.
- Unown messages: on holidays, your birthday, dates you pick (`unownWords`) and about one weekday in seven, Emerald's Unown spell a word across the sky, translated beside it. Click to find them; the Pokédex counts Unown forms seen. Switch: `unown`; preview with `FORCE_UNOWN`.
- Retiring: a fully evolved Pokémon that has been on your team for a week moves to the PC Box (marked Retired), and its agent starts over with a new first-stage Pokémon at Lv 5, preferring ones you haven't seen. Switch: `rotate`; days: `ROTATE_DAYS`.
- New agents no longer take retired Pokémon out of the box; swap them back in from the Pokédex.
- The Pokédex header counts fully evolved Pokémon seen. The PC Box holds up to 150.
- Fix: an agent that takes a Pokémon out of the PC Box no longer logs the random pick it replaced in the Pokédex.

## 1.1.0 (2026-12-10)

- Holiday decorations go up 30 days ahead (at most two holidays at once).
- Christmas tree with a star and blinking ornaments; presents in the last 10 days.
- Hanukkah menorah shows unlit until the first night.
- Birthday month: set `"birthday": "MM-DD"` in settings.json for a tiered cake all month, and balloons, confetti and a banner on the day.
- Big-framed Pokémon are sized to stand with the rest.
- New optional mod `pokemon-spaces`: Hoenn gym badge tiles, Hoenn town names, a Poké Ball "!" when an agent needs you, and PC names for computers.
- Town looks: chats take a tint of the space's Emerald town; pane headers can show a small framed picture of it.
- New optional mods `pokemon-chrome` (trainer header, Options / Add PC) and `pokemon-status` (Pokémon words in the status bar).
- `pokemon-sidebar`: HP bars from each agent's context left, battle words for states, a Party title.
- Emerald menu boxes and a ▶ cursor in the sidebar (Press Start 2P font).
- Start menu (cmd-shift-m), Save screen for the Friday close-out, and a Heal button for agents at red HP.
- Trees are Pokémon Emerald's own Hoenn tree, recoloured per scene. `herdr-app check` skips the holiday layer so it passes on busy holiday days.

## 1.0.0 (2026-12-10)

First release of herdr-pokemon-league, built on herdr-pokemon-agents 0.2.0 by mathieucroset.

- Pokémon #1 to #493 (Gens 1 to 4), cries when an agent finishes or needs you.
- Levels (1 per finished turn), evolutions, shinies, PC Box that keeps Pokémon across closed agents, team swapping.
- Pokédex with trainer card, Kanto badges, Elite Four, Champion and Hall of Fame, New Game+ with Johto badges.
- Daily wild Pokémon to catch, legendaries at turn milestones.
- 14 daily pixel-art scenes, time-of-day light, live weather, holiday decorations.
- Friendship hearts, spotlight on the focused agent, fainted agents you can heal.
- Friday wrap-up.
- Companion mods: pokemon-sidebar (Pokémon icons in the Agents list) and pokemon-toast (Pokémon notifications).
- Settings in data/pokemon-agents/settings.json.
