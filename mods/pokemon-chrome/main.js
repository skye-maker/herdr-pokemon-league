import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, props, window, shared, setShared, updates, layout } from "herdr";

// pokemon-chrome: the sidebar's top and bottom, Pokémon Emerald style. The top shows your trainer
// (Brendan from Emerald, or May with settings.json "trainerSprite": "may"), your name and badge count;
// click it for the Pokédex and trainer card. The bottom reads Options and Add PC, with Hoenn key items.
// Clone of the shipped workspace-chrome mod. Pairs with pokemon-agents (art, trainer data, settings).
const UI = "data/pokemon-agents/ui";
const sett = () => shared("pokemon-agents-settings") ?? {};

// ---- Emerald menu look (same helper in pokemon-chrome, pokemon-spaces, pokemon-sidebar) ----------
// A cream box with Emerald's two-tone border and pixel lettering; off with settings.json "emeraldMenus": false.
const PIXEL_FONT = "Press Start 2P"; // ships in mods/pokemon-chrome/fonts (OFL)
const emeraldOn = () => (shared("pokemon-agents-settings") ?? {}).emeraldMenus !== false;
function emeraldBox(text, extra) {
  if (!emeraldOn()) return null;
  return h_flex().flex_none().items_center().gap(6).px(7).h(20).rounded(3).bg("#f8f8f0")
    .border_2().border_color("#4a5868")
    .when(Boolean(text), (el) => el.child(div().font_family(PIXEL_FONT).text_size(8).text_color("#404040").child(text)))
    .when(Boolean(extra), (el) => el.child(extra));
}


function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

export default class WorkspaceChrome extends View {
  button(id, label, action) {
    const t = theme();
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }
  // You, as an Emerald trainer: sprite, name and badges. Click for the Pokédex and trainer card.
  trainer(t) {
    const s = sett();
    const tr = shared("pokemon-agents-trainer") ?? {};
    const badges = Object.keys(tr.badgesEarned ?? {}).length;
    const name = s.trainerName && s.trainerName !== "Trainer" ? s.trainerName : "Trainer";
    const sprite = s.trainerSprite === "may" ? "trainer-may-front" : "trainer-front";
    // Narrow sidebars (the window's buttons take the left): the name moves into the tooltip.
    const room = (find(layout(), "sidebar")?.size?.px ?? 268) - (window()?.platform === "macos" && !window()?.fullscreen ? 76 : 14) - 70;
    const showName = room >= 120;
    const count = h_flex().flex_none().gap(3).items_center()
      .child(image("data/pokemon-agents/badges/17.png").size(10))
      .child(div().font_family(PIXEL_FONT).text_size(8).text_color("#404040").child(String(badges)));
    return h_flex().id("trainer").flex_1().min_w(0).overflow_hidden().gap(2).items_center().cursor_pointer().rounded(6)
      .tooltip(`${name}: ${badges} ${badges === 1 ? "badge" : "badges"}. Click for the Pokédex and trainer card`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => run("pokemon-agents.dex"))
      .when(shared("pokemon-agents-art") === 2, (el) => el.child(image(`${UI}/${sprite}.png`).size(32).flex_none().ml(-4)))
      .child(emeraldOn()
        ? emeraldBox(showName ? name.toUpperCase() : "", count)
        : h_flex().gap(6).items_center().when(showName, (el) => el.child(div().font_semibold().text_color(t.foreground).child(name)))
            .child(div().text_size(11).text_color(t.dim).child(`${badges} ${badges === 1 ? "badge" : "badges"}`)));
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    if (props()?.footer) {
      const row = (id, icon, label, dim, action) => h_flex().id(id).h(28).px(8).gap(9).items_center().rounded(8)
        .when(collapsed, el => el.relative().w(32).px(0).justify_center().tooltip(label))
        .text_color(dim ? t.dim : t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(action).child(shared("pokemon-agents-art") === 2 ? image(`${UI}/${icon}.png`).size(20).mx(-3).flex_none() : svg(`mods/pokemon-chrome/${icon === "options" ? "settings" : "plus"}.svg`).size(14))
        .when(!collapsed, el => el.child(label));
      const { app, mode } = updates();
      const dot = div().size(6).rounded_full().bg(t.accent);
      return v_flex().size_full().bg(t.chrome).border_t(1).border_color(t.border).px(8).pt(4).pb(8).text_size(13)
        .when(collapsed, el => el.px(0).items_center())
        .child(row("settings", "options", "Options", false, () => run("app.settings"))
          .when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), el => el.child(collapsed ? dot.absolute().top(5).right(6) : dot)))
        .child(row("machine", "add-pc", "Add PC", true, () => run("mod.open", { name: "machine-add" })));
    }
    return h_flex().size_full().bg(t.chrome).pl(collapsed ? 6 : 14).pr(10).gap(4).items_center().text_size(13.5)
      .when(window()?.platform === "macos" && !window()?.fullscreen && !collapsed, el => el.pl(76))
      .when(!collapsed, el => el.child(this.trainer(t)))
      .when(!collapsed, el => el.child(this.button("search", svg("mods/pokemon-chrome/search.svg").size(15), () => run("mod.open", { name: "picker" }))))
      // On the macOS rail the traffic lights fill the row; the agents list's » unfolds it.
      .when(!(collapsed && window()?.platform === "macos"), el => el.child(this.button("sidebar-toggle", svg("mods/pokemon-chrome/sidebar.svg").size(15), toggleSidebar)));
  }
}
