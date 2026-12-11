// Pokémon Emerald's menus: the Start menu's items and the cream window frame used by the
// Start menu and the Save screen. Lettering is Press Start 2P (ships in mods/pokemon-chrome/fonts).
import { div } from "gpui-kit";

export const PIXEL = "Press Start 2P";

// Emerald's Start menu, top to bottom. "card" shows the trainer's name, as in the game.
export const START_ITEMS = [
  { id: "dex", label: "POKéDEX", help: "Every Pokémon you've seen, your PC Box and your trainer card." },
  { id: "party", label: "POKéMON", help: "Jump to any agent or space." },
  { id: "bag", label: "BAG", help: "Open the files panel." },
  { id: "card", label: "TRAINER", help: "Your trainer card: badges, Elite Four and Hall of Fame." },
  { id: "wrap", label: "JOURNAL", help: "This week's wrap-up: tasks, evolutions and catches." },
  { id: "save", label: "SAVE", help: "Save the game: close this week's spaces. Your team waits in the PC." },
  { id: "option", label: "OPTION", help: "Herdr's settings." },
  { id: "exit", label: "EXIT", help: "Close this menu." },
];

// Emerald's window: cream inside, a dark slate outline and a light blue inner line.
export function emeraldFrame(content) {
  return div().rounded(5).bg("#4a5868").p(2)
    .child(div().size_full().rounded(3).bg("#a8c0e0").p(2)
      .child(div().size_full().rounded(2).bg("#f8f8f0").child(content)));
}
