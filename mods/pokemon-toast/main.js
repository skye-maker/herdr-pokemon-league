// pokemon-toast: notifications, Pokémon style: when a toast is about an agent (Herdr's "finished" and
// "needs you" ones go to its pane), it shows that agent's Pokémon and says its name.
// Everything else gets the same pixel box with a plain dot. Clone of the shipped `toast`.

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme, shared, agents } from "herdr";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };

// The Pokémon a toast is about: { id, shiny, level, tag } or null.
function monOf(p) {
  const map = shared("pokemon-agents-panes") ?? {};
  const args = p.action?.args ?? {};
  if (args.pane && map[args.pane]) return map[args.pane];
  const term = args.terminal ?? args.address;
  if (term) {
    const a = agents().find((x) => x.address === term || x.terminal === term);
    if (a?.pane && map[a.pane]) return map[a.pane];
  }
  return null;
}

export default class PokeToast extends View {
  render(cx) {
    const t = theme();
    const p = props() ?? {};
    const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
    const command = login ? `hc machine login ${login[1]}` : null;
    const mon = login || p.icon ? null : monOf(p); // a toast with its own picture already says who
    const name = mon ? `${mon.shiny ? "★ " : ""}${mon.name ?? "Pokémon"}` : null;
    // "api finished" -> "Gengar (Lv 12): api finished" when it's about an agent
    const title = mon ? `${name}${mon.level ? ` (Lv ${mon.level})` : ""}: ${p.title ?? ""}` : p.title ?? "";
    const text = (value) => p.fitHeight
      ? div().child(value)
      : div().truncate().child(typeof value === "string" ? value.split("\n", 1)[0] : value);
    const pic = mon
      ? image(`data/pokemon-agents/icons-sq/${mon.id}.png`).w(36).h(36).flex_none()
      : p.icon
        ? image(p.icon).w(String(p.icon).includes("icons-sq") ? 36 : 18).h(String(p.icon).includes("icons-sq") ? 36 : 18).flex_none()
        : div().size(8).flex_none().bg(t[DOT[p.level] ?? "accent"]);
    return h_flex()
      .id("toast")
      .when(p.fitHeight, (el) => el.w_full().min_h(70).flex_none().py(12))
      .when(!p.fitHeight, (el) => el.size_full())
      .px(14)
      .gap(12)
      .items_center()
      // a Mystery Dungeon message box: deep navy, light blue frame
      .bg("#101a3e")
      .border_2()
      .border_color("#8aa4e8")
      .cursor_pointer()
      .hover((s) => s.bg("#18245a"))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(pic)
      .child(
        v_flex()
          .flex_1()
          .overflow_hidden()
          .child(text(login ? `${login[1]} needs a login: run` : title).font_semibold().text_size(13).text_color("#ffffff"))
          .when(!login && Boolean(p.body), (el) => el.child(text(p.body).text_size(12).text_color("#b9c6ec")))
          .when(Boolean(login), (el) => el.child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().tooltip(command).text_size(12).text_color("#b9c6ec").child(command))
            .child(div().id("toast-login-copy").flex_none().px(6).py(3).rounded(2).bg("#24326e")
              .text_size(12).text_color("#ffffff").cursor_pointer().hover(s => s.bg("#2f3f86"))
              .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(command); this.copied = true; cx.notify(); })
              .child(this.copied ? "Copied" : "Copy")))),
      );
  }
}
