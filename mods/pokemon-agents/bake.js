// Baking: the scenery and holiday layers are hundreds of little pixel-art boxes. Herdr redraws
// the whole window every animation frame, so each box costs CPU 60-120 times a second while
// anything twinkles. Here those layers are drawn once into an SVG (same pixels) and shown as a
// single image; only the parts that move (twinkling stars, falling snow, flickering candles,
// trees from art.js) stay live elements, layered in the same order as before.
//
// How: while REC.on, main.js's div()/image()/paint() return recorders instead of real elements,
// so the same drawing code (scenery(), festive()) describes itself. Static boxes become SVG
// rects; everything else is replayed as real elements.
import { div as gdiv, image as gimage, PathBuilder, Background } from "gpui-kit";
import { appHome, checking, exec } from "herdr";
import * as fs from "fs/promises";

export const REC = { on: false };
const DIR = "data/pokemon-agents/baked";
const STATIC = new Set(["absolute", "left", "top", "right", "bottom", "w", "h", "size", "inset_0", "size_full", "bg", "opacity", "id"]);

// ---- recorders ------------------------------------------------------------------
function node(kind, arg) {
  const n = { kind, arg, ops: [], kids: [] };
  const p = new Proxy(n, {
    get(_t, name) {
      if (name === "__rec") return n;
      if (name === "then") return undefined;
      if (name === "child") return (c) => { if (c != null && c !== false) n.kids.push(c.__rec ?? { kind: "text", arg: c, ops: [], kids: [] }); return p; };
      if (name === "children") return (cs) => { for (const c of cs ?? []) p.child(c); return p; };
      if (name === "when") return (cond, yes, no) => (cond ? yes(p) : no ? no(p) : p) ?? p;
      return (...args) => { n.ops.push([name, args]); return p; };
    },
  });
  return p;
}
export const recDiv = () => node("div");
export const recImage = (path) => node("image", path);
export const recPaint = (path, bg) => node("path", { path, bg }).absolute().top(0).left(0).size_full();

// ---- replay a recorded node as real elements ------------------------------------------
function realPath(desc) {
  const b = PathBuilder.fill();
  for (const [x0, y0, x1, y1] of desc.runs) b.move_to(x0, y0).line_to(x1, y0).line_to(x1, y1).line_to(x0, y1).close();
  return b.build();
}
const realBg = (bg) => (bg.checker ? Background.checkerboard(bg.checker, bg.size) : Background.solid(bg.solid));
function real(n) {
  let el = n.kind === "image" ? gimage(n.arg) : n.kind === "path" ? globalThis.window.paint_path(realPath(n.arg.path), realBg(n.arg.bg)) : gdiv();
  for (const [m, a] of n.ops) el = el[m](...a);
  for (const k of n.kids) el = el.child(k.kind === "text" ? k.arg : real(k));
  return el;
}

// ---- flatten into ordered static boxes and live pieces ------------------------------------
const isStatic = (n) => (n.kind === "div" || n.kind === "path") && n.ops.every(([m]) => STATIC.has(m)) && n.kids.every(isStatic);
const ownStatic = (n) => n.kind === "div" && n.ops.every(([m]) => STATIC.has(m)) && n.ops.some(([m]) => m === "absolute" || m === "inset_0");

function boxOf(n, pb) {
  const s = { l: null, t: null, r: null, b: null, w: null, h: null };
  for (const [m, a] of n.ops) {
    if (m === "left") s.l = a[0]; else if (m === "top") s.t = a[0]; else if (m === "right") s.r = a[0]; else if (m === "bottom") s.b = a[0];
    else if (m === "w") s.w = a[0]; else if (m === "h") s.h = a[0]; else if (m === "size") s.w = s.h = a[0];
    else if (m === "inset_0") s.l = s.t = s.r = s.b = 0; else if (m === "size_full") { s.w = pb.w; s.h = pb.h; }
  }
  const w = s.w ?? (s.l != null && s.r != null ? pb.w - s.l - s.r : 0);
  const h = s.h ?? (s.t != null && s.b != null ? pb.h - s.t - s.b : 0);
  const x = s.l != null ? pb.x + s.l : s.r != null ? pb.x + pb.w - s.r - w : pb.x;
  const y = s.t != null ? pb.y + s.t : s.b != null ? pb.y + pb.h - s.b - h : pb.y;
  return { x, y, w, h };
}
const alphaOf = (n) => n.ops.reduce((a, [m, v]) => (m === "opacity" ? a * v[0] : a), 1);
const bgOf = (n) => { let c = null; for (const [m, a] of n.ops) if (m === "bg") c = a[0]; return c; };

// A live piece's reach: its box, widened by how far its loops move it.
function reach(n, pb) {
  if (n.kind === "text" || !n.ops.some(([m]) => m === "absolute" || m === "inset_0")) return pb;
  const b = boxOf(n, pb);
  let { x, y, w, h } = b;
  let x1 = x + w, y1 = y + h;
  for (const [m, a] of n.ops) if (m === "loop" || m === "transition") {
    const o = a[1] ?? {};
    if (a[0] === "left" && o.from != null) { x = Math.min(x, pb.x + o.from, pb.x + o.to); x1 = Math.max(x1, pb.x + o.from + w, pb.x + o.to + w); }
    else if (a[0] === "top" && o.from != null) { y = Math.min(y, pb.y + o.from, pb.y + o.to); y1 = Math.max(y1, pb.y + o.from + h, pb.y + o.to + h); }
    else if (a[0] === "width" || a[0] === "height") return pb;
  }
  // children can poke outside an unsized box: be generous
  const pad = 64;
  return { x: x - pad, y: y - pad, w: x1 - x + 2 * pad, h: y1 - y + 2 * pad };
}

// A twinkling or drifting piece made only of plain boxes: baked too, then shown as one image
// that carries the same loop. Pieces with the same loop share one image.
const ANIM_PROPS = new Set(["opacity", "left", "top"]);
function animOf(n) {
  if (n.kind !== "div" && n.kind !== "path") return null;
  const loops = [];
  for (const [m, a] of n.ops) {
    if (m === "loop") { if (!ANIM_PROPS.has(a[0]) || !a[1] || a[1].from == null) return null; loops.push([a[0], a[1]]); }
    else if (!STATIC.has(m)) return null;
  }
  if (!loops.length || !n.kids.every(isStatic)) return null;
  if (!n.ops.some(([m]) => m === "absolute" || m === "inset_0")) return null;
  return loops;
}
const Q = { opacity: 300, left: 500, top: 500 }; // loop periods are rounded to these (ms) so pieces can share
function flattenAnim(n, loops, pb, alpha, out) {
  // Draw it where each loop starts; the image then moves by the loop's distance.
  const base = { ...n, ops: n.ops.filter(([m]) => m !== "loop" && !(m === "opacity" && loops.some(([p]) => p === "opacity"))) };
  const sig = [];
  for (const [prop, o] of loops) {
    if (prop === "left") base.ops = [...base.ops, ["left", [o.from]]];
    if (prop === "top") base.ops = [...base.ops, ["top", [o.from]]];
    const period = Math.max(Q[prop], Math.round(o.period / Q[prop]) * Q[prop]);
    sig.push(prop === "opacity" ? [prop, num(o.from), num(o.to), period, o.easing ?? null] : [prop, 0, num(o.to - o.from), period, o.easing ?? null]);
  }
  const boxes = [];
  statics(base, pb, alpha, boxes);
  if (!boxes.length) return;
  let rb = bboxOf(boxes.flatMap((b) => b.rects));
  for (const [prop, , d] of sig) {
    if (prop === "left") rb = union(rb, { ...rb, x: rb.x + d });
    if (prop === "top") rb = union(rb, { ...rb, y: rb.y + d });
  }
  out.push({ anim: JSON.stringify(sig), sig, boxes, bbox: rb });
}

function flatten(n, pb, alpha, out) {
  if (isStatic(n)) return statics(n, pb, alpha, out);
  const loops = animOf(n);
  if (loops) return flattenAnim(n, loops, pb, alpha, out);
  if (ownStatic(n)) {
    const b = boxOf(n, pb), a = alpha * alphaOf(n), c = bgOf(n);
    if (c && b.w > 0 && b.h > 0) out.push({ fill: c, alpha: a, rects: [[b.x, b.y, b.x + b.w, b.y + b.h]] });
    for (const k of n.kids) flatten(k, b, a, out);
    return;
  }
  out.push({ live: n, pb, alpha, bbox: reach(n, pb) });
}
function statics(n, pb, alpha, out) {
  const b = boxOf(n, pb), a = alpha * alphaOf(n);
  if (n.kind === "path") {
    const bg = n.arg.bg, rects = n.arg.path.runs.map(([x0, y0, x1, y1]) => [b.x + x0, b.y + y0, b.x + x1, b.y + y1]);
    if (rects.length) out.push(bg.checker ? { checker: bg.checker, size: bg.size, alpha: a, rects } : { fill: bg.solid, alpha: a, rects });
    return;
  }
  const c = bgOf(n);
  if (c && b.w > 0 && b.h > 0) out.push({ fill: c, alpha: a, rects: [[b.x, b.y, b.x + b.w, b.y + b.h]] });
  for (const k of n.kids) statics(k, b, a, out);
}

const bboxOf = (rects) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) { x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[2]); y1 = Math.max(y1, r[3]); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Static boxes slide down to the earliest layer that keeps every overlap in the same order,
// so the many small runs between twinkling stars end up in one or two images.
function plan(items) {
  const lives = [], groups = [[]], placed = [];
  const blocked = (idx, bbox) => lives.some((l, i) => i > idx && hit(l.bbox, bbox)) || placed.some((p) => p.g > idx && hit(p.bbox, bbox));
  for (const it of items) {
    if (it.anim) {
      // join the newest piece with the same loop, unless something drawn since then covers it
      let j = -1;
      for (let i = lives.length - 1; i >= 0; i--) if (lives[i].anim === it.anim) { j = i; break; }
      if (j >= 0 && !blocked(j, it.bbox)) { const l = lives[j]; l.boxes.push(...it.boxes); l.bbox = union(l.bbox, it.bbox); continue; }
      lives.push({ anim: it.anim, sig: it.sig, boxes: [...it.boxes], bbox: it.bbox });
      groups.push([]);
      continue;
    }
    if (it.live) { lives.push(it); groups.push([]); continue; }
    it.bbox = bboxOf(it.rects);
    let g = 0;
    for (let i = lives.length - 1; i >= 0; i--) if (hit(lives[i].bbox, it.bbox)) { g = i + 1; break; }
    for (let i = placed.length - 1; i >= 0; i--) if (placed[i].g > g && hit(placed[i].bbox, it.bbox)) g = placed[i].g;
    it.g = g;
    placed.push(it);
    groups[g].push(it);
  }
  return { lives, groups };
}

// ---- SVG -----------------------------------------------------------------------
function paintOf(c) {
  const s = String(c);
  if (/^#[0-9a-f]{8}$/i.test(s)) return [s.slice(0, 7), parseInt(s.slice(7), 16) / 255];
  if (/^#[0-9a-f]{4}$/i.test(s)) return ["#" + s.slice(1, 4), parseInt(s[4] + s[4], 16) / 255];
  return [s, 1];
}
const num = (v) => Math.round(v * 100) / 100;
function svgOf(group, box, px) {
  const { x, y, w, h } = box;
  const defs = [], body = [];
  const pats = new Map();
  for (const it of group) {
    const d = it.rects.map(([x0, y0, x1, y1]) => `M${num(x0)} ${num(y0)}H${num(x1)}V${num(y1)}H${num(x0)}Z`).join("");
    if (it.checker) {
      const [c, a] = paintOf(it.checker);
      const k = `${c}|${a}|${it.size}`;
      if (!pats.has(k)) {
        // Background.checkerboard(color, size): squares of `size` device px; device px = logical px / zoom.
        const cell = it.size / px.zoom;
        const id = `c${pats.size}`;
        pats.set(k, id);
        defs.push(`<pattern id="${id}" width="${num(cell * 2)}" height="${num(cell * 2)}" patternUnits="userSpaceOnUse"><rect width="${num(cell)}" height="${num(cell)}" fill="${c}" fill-opacity="${num(a)}"/><rect x="${num(cell)}" y="${num(cell)}" width="${num(cell)}" height="${num(cell)}" fill="${c}" fill-opacity="${num(a)}"/></pattern>`);
      }
      body.push(`<path d="${d}" fill="url(#${pats.get(k)})"${it.alpha < 1 ? ` opacity="${num(it.alpha)}"` : ""}/>`);
    } else {
      const [c, a] = paintOf(it.fill);
      const op = a * it.alpha;
      if (op <= 0) continue;
      body.push(`<path d="${d}" fill="${c}"${op < 1 ? ` fill-opacity="${num(op)}"` : ""}/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * px.scale)}" height="${Math.round(h * px.scale)}" viewBox="${num(x)} ${num(y)} ${num(w)} ${num(h)}" shape-rendering="crispEdges">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${body.join("")}</svg>`;
}

function djb(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + s.length.toString(36); }

// ---- the cache -----------------------------------------------------------------
const CACHE = new Map(); // key -> { ready, lives, layers: [path|null], w, h }
let swept = false;

// One baked layer: build() draws it with div/image/paint as usual. Until its SVGs are on disk
// it is drawn live, exactly as before; onReady() asks for a redraw once they are.
export function baked(key, w, h, zoom, build, onReady) {
  if (checking() || !(w > 0 && h > 0)) return build();
  const full = `${key}|${Math.round(w)}x${Math.round(h)}|${zoom}`;
  let entry = CACHE.get(full);
  if (!entry) {
    entry = { ready: false };
    if (CACHE.size > 24) CACHE.clear();
    CACHE.set(full, entry);
    try {
      REC.on = true;
      let rec;
      try { rec = build().__rec; } finally { REC.on = false; }
      const root = { x: 0, y: 0, w, h };
      const items = [];
      flatten(rec, root, 1, items);
      const { lives, groups } = plan(items);
      const px = { scale: 2 * zoom, zoom };
      // Each image covers only its own pixels (whole-strip images would cost memory and fill).
      const tight = (its, clip) => {
        const b = bboxOf(its.flatMap((it) => it.rects));
        let x0 = Math.floor(b.x), y0 = Math.floor(b.y), x1 = Math.ceil(b.x + b.w), y1 = Math.ceil(b.y + b.h);
        if (clip) { x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(Math.ceil(w), x1); y1 = Math.min(Math.ceil(h), y1); }
        return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
      };
      const files = [];
      const layers = groups.map((g) => {
        const box = g.length ? tight(g, true) : null;
        if (!box) return null;
        const svg = svgOf(g, box, px);
        files.push(svg);
        return { path: `${DIR}/${djb(svg)}.svg`, box };
      });
      for (const l of lives) if (l.anim) {
        l.box = tight(l.boxes, false);
        if (!l.box) continue;
        const svg = svgOf(l.boxes, l.box, px);
        files.push(svg);
        l.path = `${DIR}/${djb(svg)}.svg`;
      }
      entry.lives = lives;
      entry.layers = layers;
      entry.files = files;
      entry.w = w; entry.h = h;
      entry.stats = { live: lives.filter((l) => !l.anim).length, anim: lives.filter((l) => l.anim).length, items: items.length, images: files.filter(Boolean).length };
      (async () => {
        await fs.mkdir(`${appHome()}/${DIR}`, { recursive: true }).catch(() => null);
        if (!swept) { swept = true; exec("find", [`${appHome()}/${DIR}`, "-name", "*.svg", "-mtime", "+3", "-delete"]).catch(() => null); }
        for (const svg of entry.files) {
          const path = `${appHome()}/${DIR}/${djb(svg)}.svg`;
          if (!(await fs.exists(path).catch(() => false))) await fs.writeFile(path, svg);
        }
        entry.ready = true;
        onReady?.();
      })().catch(() => { entry.failed = true; });
    } catch (e) {
      entry.failed = true;
    }
  }
  if (!entry.ready || entry.failed) return build();
  const layer = gdiv().absolute().inset_0();
  entry.layers.forEach((ly, i) => {
    if (ly) layer.child(gimage(ly.path).absolute().left(ly.box.x).top(ly.box.y).w(ly.box.w).h(ly.box.h));
    const lv = entry.lives[i];
    if (lv?.anim) {
      if (!lv.box) return;
      const b = lv.box;
      let el = gimage(lv.path).absolute().left(b.x).top(b.y).w(b.w).h(b.h);
      for (const [prop, from, to, period, easing] of lv.sig) {
        const at = prop === "left" ? b.x : prop === "top" ? b.y : 0; // left/top loops move the image from where it sits
        const o = { from: from + at, to: to + at, period };
        el = el.loop(prop, easing ? { ...o, easing } : o);
      }
      layer.child(el);
    } else if (lv) {
      let wrap = gdiv().absolute().left(lv.pb.x).top(lv.pb.y).w(lv.pb.w).h(lv.pb.h);
      if (lv.alpha < 1) wrap = wrap.opacity(lv.alpha);
      layer.child(wrap.child(lv.live.kind === "text" ? lv.live.arg : real(lv.live)));
    }
  });
  return layer;
}
export function bakeStats() { return [...CACHE.entries()].map(([k, v]) => ({ k, ready: v.ready, failed: !!v.failed, ...(v.stats ?? {}) })); }
