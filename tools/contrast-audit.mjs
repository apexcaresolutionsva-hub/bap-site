// Text contrast audit (Dec 2026). No dependencies: run with plain node.
//
// Why: in dark mode the Today tour box showed near-white text on a white card. The card used
// background:var(--card,#fff), but --card was never defined, so it always fell back to white, while its text
// inherited the dark theme's near-white ink. This audit reads every style in a page (style tags, style=""
// attributes and the CSS that scripts build), works out the text and surface colors in light AND dark mode, and
// reports any pair below WCAG AA (4.5:1 normal text, 3:1 large text). It also fails on any var(--x) whose --x is
// not defined, because a fallback silently hides the missing color in one theme.
//
// The rule it enforces: a surface and its text always come as a pair. Set both from the theme tokens
// (--bg/--panel with --ink, --brand with --brand-ink ...) or set both to fixed colors; never a fixed surface with
// inherited theme text, or theme text on a fixed surface.

const NAMED = { white: "#ffffff", black: "#000000", transparent: "rgba(0,0,0,0)", red: "#ff0000", gray: "#808080", grey: "#808080" };

export function parseColor(s) {
  if (!s) return null;
  s = s.trim().toLowerCase().replace(/\s*!important$/, "");
  if (NAMED[s]) s = NAMED[s];
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  }
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) {
    let a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  return null;
}
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
export function over(top, under) {   // composite a see-through color over a solid one
  const a = top.a ?? 1;
  return { r: top.r * a + under.r * (1 - a), g: top.g * a + under.g * (1 - a), b: top.b * a + under.b * (1 - a), a: 1 };
}
export function ratio(fg, bg) {
  const a = lum(fg), b = lum(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

// ---------- pull CSS out of a page ----------
function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ""); }

// Parse a CSS text into flat rules: { media, selector, decls: Map }
export function parseCss(css) {
  css = stripComments(css);
  const rules = [];
  const stack = [];
  let buf = "", i = 0;
  for (; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") { stack.push(buf.trim()); buf = ""; }
    else if (ch === "}") {
      const prelude = stack.pop();
      if (prelude !== undefined && !prelude.startsWith("@")) {
        const sel = prelude.includes("<") ? prelude.slice(prelude.lastIndexOf(">") + 1).trim() : prelude;   // "...<style>body"
        rules.push({ media: stack.filter((p) => p.startsWith("@")).join(" "), selector: sel, decls: parseDecls(buf) });
      }
      buf = "";
    } else buf += ch;
  }
  return rules;
}
export function parseDecls(text) {
  const out = new Map();
  // split on ; that are not inside parentheses
  let depth = 0, cur = "";
  const parts = [];
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === ";" && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  parts.push(cur);
  for (const p of parts) {
    const k = p.indexOf(":");
    if (k < 0) continue;
    const prop = p.slice(0, k).trim().toLowerCase(), val = p.slice(k + 1).trim();
    if (/^(--[\w-]+|[a-z-]+)$/.test(prop) && val) out.set(prop, val);
  }
  return out;
}

// Every place a page sets styles, with where it came from.
export function extractBlocks(src, file) {
  const blocks = [];
  const lineOf = (idx) => src.slice(0, idx).split("\n").length;
  // <style> tags
  const scriptSpans = [...src.matchAll(/<script\b[\s\S]*?<\/script>/g)].map((m) => [m.index, m.index + m[0].length]);
  const inScript = (i) => scriptSpans.some(([a, b]) => i > a && i < b);
  for (const m of src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
    if (inScript(m.index) || file.endsWith(".py")) continue;   // a page that a script writes (print window): read with the script strings below
    const base = m.index + m[0].indexOf(">") + 1;
    for (const r of parseCss(m[1])) blocks.push({ ...r, where: file + ":" + lineOf(base + Math.max(0, m[1].indexOf(r.selector))), kind: "css" });
  }
  // style="" attributes in markup
  // (tracks open elements so a child's text is checked against a parent's inline surface, e.g. a white mock-up box)
  const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
  const open = [];
  for (const m of src.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g)) {
    const [, close, tag, attrs] = m;
    const t = tag.toLowerCase();
    if (close) { const k = open.map((o) => o.t).lastIndexOf(t); if (k >= 0) open.length = k; continue; }
    const st = attrs.match(/\sstyle="([^"]*)"/);
    const decls = st ? parseDecls(st[1]) : new Map();
    const bg = decls.get("background") || decls.get("background-color");
    if (st && /(^|;)\s*(background|color|opacity)/.test(st[1])) {
      const parent = [...open].reverse().find((o) => o.bg);
      blocks.push({ media: "", selector: "(inline <" + t + ">)", decls, where: file + ":" + lineOf(m.index), kind: "inline", parentBg: parent?.bg, parentFg: parent?.fg });
    }
    if (!VOID.test(t) && !attrs.trim().endsWith("/")) open.push({ t, bg, fg: decls.get("color") || (bg ? undefined : [...open].reverse().find((o) => o.bg)?.fg) });
  }
  // Python build scripts keep whole style sheets in triple-quoted strings
  if (file.endsWith(".py")) for (const m of src.matchAll(/"""([\s\S]*?)"""/g)) {
    if (!m[1].includes("{") || !/(background|color)\s*:/.test(m[1])) continue;
    for (const r of parseCss(m[1])) blocks.push({ ...r, where: file + ":" + lineOf(m.index + Math.max(0, m[1].indexOf(r.selector))), kind: "py-css" });
  }
  // string literals inside scripts (and Python sources): CSS rules or cssText
  const scripts = file.endsWith(".py") ? [{ body: src, at: 0 }] :
    [...src.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => ({ body: m[1], at: m.index + m[0].indexOf(">") + 1 }));
  for (const { body, at } of scripts) {
    const lits = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
    let skipTo = 0;
    for (const m of body.matchAll(lits)) {
      if (m.index < skipTo) continue;
      let s = m[1] ?? m[2] ?? m[3];
      // "a{...}" +\n "b{...}": join string pieces glued with + so a CSS sheet built in pieces is read as one
      let endAt = m.index + m[0].length;
      for (;;) {
        const nx = body.slice(endAt).match(/^\s*\+\s*"((?:[^"\\\n]|\\.)*)"/);
        if (!nx || m[1] === undefined) break;
        s += nx[1]; endAt += nx[0].length;
      }
      skipTo = endAt;
      if (!s || !/(background|color|opacity)\s*:/.test(s)) continue;
      if (m[3] !== undefined) s = s.replace(/\$\{[^}]*\}/g, "__dyn__");
      const where = file + ":" + lineOf(at + m.index);
      if (s.includes("{")) {
        const rules = parseCss(s);
        // CSS for a separate document (a print window, a letter in an iframe) sets its own body colors and
        // never sees the app's dark theme
        const bodyRule = rules.find((r) => /^(body|html)\b/.test(r.selector) && (r.decls.has("color") || r.decls.has("background")));
        const doc = bodyRule ? { ink: bodyRule.decls.get("color") || "#000000", bg: bodyRule.decls.get("background") || bodyRule.decls.get("background-color") || "#ffffff" } : null;
        for (const r of rules) blocks.push({ ...r, where, kind: "script-css", doc });
      } else if (/^[\s;]*[a-z-]+\s*:/.test(s)) {
        blocks.push({ media: "", selector: "(script style)", decls: parseDecls(s), where, kind: "script-style", textless: noText(body, m.index, endAt, s) });
      }
    }
  }
  return blocks;
}

// Does a style literal belong to an element that can't hold text? Looks at the el("tag", { ... }) call around it:
// an image/canvas/iframe, or an element with no text: option and no children (a bar, a dot, a swatch).
function noText(body, start, end, style) {
  const before = body.slice(Math.max(0, start - 300), start);
  const k = before.lastIndexOf("el(\"");
  if (k < 0 || /[;\n]\s*$/.test(before.slice(k).split("{")[0]) ) return false;
  const tag = before.slice(k + 4).match(/^([a-z0-9]+)"/)?.[1];
  if (!tag) return false;
  if (/^(img|canvas|iframe|video|hr|br)$/.test(tag)) return true;
  const objStart = before.slice(k);
  if (/\b(text|textContent|html)\s*:/.test(objStart)) return false;
  // find the end of the options object after the literal
  let depth = 1, i = end;
  for (; i < body.length && depth > 0; i++) { if (body[i] === "{") depth++; else if (body[i] === "}") depth--; }
  const rest = body.slice(end, i);
  if (/\b(text|textContent|html)\s*:/.test(rest)) return false;
  // el("i" | positioned div, { style }) with no children: a swatch, bar or marker. (A fixed card gets its
  // children later with append(), so it is still checked.)
  return /^\s*\)/.test(body.slice(i)) && (tag === "i" || /position:\s*absolute/.test(style));
}

// ---------- theme tokens ----------
const isDark = (b) => /prefers-color-scheme:\s*dark/.test(b.media) || /data-theme="?dark/.test(b.selector);
const isLight = (b) => /prefers-color-scheme:\s*light/.test(b.media) || /data-theme="?light"?\]\s*$/.test(b.selector) && !/:not\(/.test(b.selector);
export function themes(blocks) {
  const light = {}, dark = {};
  // tokens defined on :root / html / body count as page-wide
  for (const b of blocks) {
    if (!/^(:root|html|body)\b/.test(b.selector.split(",")[0].trim()) && !/^:root/.test(b.selector)) continue;
    for (const [k, v] of b.decls) {
      if (!k.startsWith("--")) continue;
      if (isDark(b)) dark[k] = v;
      else if (isLight(b)) light[k] = v;
      else { if (!(k in light)) light[k] = v; if (!(k in dark) ) dark[k] = v; }
    }
  }
  // a later base definition must not overwrite a dark one: redo with dark taking priority
  for (const b of blocks) if (isDark(b) && /^:root|html|body/.test(b.selector)) for (const [k, v] of b.decls) if (k.startsWith("--")) dark[k] = v;
  return { light, dark };
}

// resolve var() against a token set; returns { value, undefinedVars }
export function resolve(value, tokens, depth = 0) {
  const missing = [];
  let out = value, guard = 0;
  while (/var\(--/.test(out) && guard++ < 20) {
    out = out.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/, (_, name, fb) => {
      if (name in tokens) return tokens[name];
      missing.push(name);
      return fb !== undefined ? fb.trim() : "";
    });
  }
  return { value: out.trim(), missing };
}

// first plain color in a background value (or null if it's an image/gradient we can't judge)
function bgColor(v) {
  if (!v) return null;
  v = v.replace(/\s*!important$/, "").trim();
  if (/gradient|url\(/.test(v)) return null;
  const c = parseColor(v);
  if (c) return c;
  const m = v.match(/(#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b|\btransparent\b)/i);
  return m ? parseColor(m[1]) : null;
}

const TEXT_PROPS = ["color"];
const BG_PROPS = ["background", "background-color"];

// ---------- the audit ----------
// opts.allow: array of strings; a finding whose `where` or `selector` contains one is skipped (keep this list tiny
// and explain each entry in the test).
export function audit(src, file, opts = {}) {
  const blocks = extractBlocks(src, file);
  const { light, dark } = themes(blocks);
  const findings = [];
  const seenMissing = new Set();
  const allow = opts.allow || [];
  const allowed = (f) => allow.some((a) => f.where.includes(a) || (f.selector || "").includes(a) || (f.text || "").includes(a));
  const push = (f) => { if (!allowed(f)) findings.push(f); };

  // undefined custom properties anywhere in the page
  const defined = new Set([...Object.keys(light), ...Object.keys(dark)]);
  for (const b of blocks) for (const [k] of b.decls) if (k.startsWith("--")) defined.add(k);   // locally scoped tokens
  for (const m of src.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (defined.has(m[1]) || seenMissing.has(m[1])) continue;
    seenMissing.add(m[1]);
    push({ rule: "undefined-token", where: file + ":" + src.slice(0, m.index).split("\n").length, text: m[1] + " is used but never defined, so its fallback is used in every theme" });
  }

  for (const b of blocks) {
    const bgRaw = BG_PROPS.map((p) => b.decls.get(p)).find(Boolean);
    const fgRaw = TEXT_PROPS.map((p) => b.decls.get(p)).find(Boolean);
    const faded = parseFloat(b.decls.get("opacity") ?? "1") < 1;
    if (!bgRaw && !fgRaw && !faded) continue;
    if (faded && /:disabled|\[disabled\]|aria-disabled/.test(b.selector)) continue;           // disabled controls are exempt
    if ((bgRaw || "").includes("__dyn__") || (fgRaw || "").includes("__dyn__")) continue;   // colors picked at run time
    if (/::?(placeholder|selection)|::-webkit|:-ms-/.test(b.selector) && !fgRaw) continue;
    if (/@media[^{]*\bprint\b/.test(b.media)) continue;                                   // paper is always white
    if (b.textless) continue;
    if (/^["']{2}$/.test((b.decls.get("content") || "").trim())) continue;                // an empty ::before/::after (a dot, a line)
    const last = b.selector.split(",").map((x) => x.trim().split(/[\s>+~]+/).pop());
    if (last.every((x) => /^(img|canvas|iframe|video|svg|hr)\b/.test(x))) continue;
    if (last.every((x) => /^i\b/.test(x)) && (b.decls.has("height") || b.decls.has("width"))) continue;   // <i> used as a bar
    const dim = (p) => { const v = b.decls.get(p); return v && /^\d+(\.\d+)?px$/.test(v) ? parseFloat(v) : Infinity; };
    if (dim("width") <= 4 || dim("height") <= 4) continue;                                   // a rule line or tick mark
    const opacity = parseFloat(b.decls.get("opacity") ?? "1");
    const size = b.decls.get("font-size") || "";
    const px = /px/.test(size) ? parseFloat(size) : /rem|em/.test(size) ? parseFloat(size) * 16 : 15;
    const bold = /^(6|7|8|9)00|bold/.test(b.decls.get("font-weight") || "");
    const large = px >= 24 || (px >= 18.66 && bold);
    const need = opts.need ?? (large ? 3 : 4.5);

    const scopes = b.doc ? ["light"] : isDark(b) ? ["dark"] : isLight(b) && /prefers/.test(b.media) ? ["light"] : ["light", "dark"];
    for (const theme of scopes) {
      const tok = b.doc ? { "--bg": b.doc.bg, "--ink": b.doc.ink } : theme === "dark" ? dark : light;
      const pageBg = parseColor(resolve(tok["--bg"] || "#ffffff", tok).value) || parseColor(theme === "dark" ? "#000" : "#fff");
      const surfaces = ["--bg", "--panel", "--soft", "--card"].filter((k) => k in tok).map((k) => ({ name: k, c: parseColor(resolve(tok[k], tok).value) })).filter((s) => s.c);
      const inkTok = ["--ink", "--fg", "--text"].find((k) => k in tok);
      const ink = inkTok ? parseColor(resolve(tok[inkTok], tok).value) : parseColor(theme === "dark" ? "#f5f5f7" : "#1d1d1f");

      let bg = bgRaw ? bgColor(resolve(bgRaw, tok).value) : b.parentBg ? bgColor(resolve(b.parentBg, tok).value) : null;
      let fg = fgRaw ? parseColor(resolve(fgRaw, tok).value) : null;
      const fgInherit = !fgRaw || /^(inherit|currentcolor|unset|initial)$/i.test(fgRaw.trim());
      if (!bgRaw && b.parentBg && !fgRaw) continue;   // takes both colors from the parent box, checked there
      if (bgRaw && !bg) continue;               // gradient or image: can't judge
      if (bg && bg.a === 0) bg = null;          // transparent: text sits on whatever is behind it
      if (bg && bg.a < 1) bg = over(bg, pageBg);

      if (bg && fgInherit) {
        // a surface with no text color of its own: its text inherits the theme ink.
        // Only a problem when the surface is NOT a theme surface (a fixed color, or a token that doesn't flip).
        if (/var\(--(bg|panel|soft|card|bar|tint|code-bg|sale-bg|tax-bg|line)\b/.test(bgRaw) && !resolve(bgRaw, tok).missing.length) continue;
        if (!ink) continue;
        const r = ratio(opacity < 1 ? over({ ...ink, a: opacity }, bg) : ink, bg);
        if (r < need) push({ rule: "fixed-surface-inherited-text", theme, where: b.where, selector: b.selector, ratio: +r.toFixed(2), need, text: `${theme}: inherited text ${hex(ink)} on ${hex(bg)} (${bgRaw}) = ${r.toFixed(2)}:1` });
        continue;
      }
      if (bg && fg) {
        const f = fg.a < 1 ? over(fg, bg) : fg;
        const r = ratio(opacity < 1 ? over({ ...f, a: opacity }, bg) : f, bg);
        if (r < need) push({ rule: "pair", theme, where: b.where, selector: b.selector, ratio: +r.toFixed(2), need, text: `${theme}: ${hex(f)} (${fgRaw}) on ${hex(bg)} (${bgRaw}) = ${r.toFixed(2)}:1` });
        continue;
      }
      if (!fg && !bg && faded && ink) {
        // faded text with no color of its own: theme ink at partial opacity, on the theme surfaces
        for (const s of surfaces) {
          const r = ratio(over({ ...ink, a: opacity }, s.c), s.c);
          if (r < need) { push({ rule: "faded-text", theme, where: b.where, selector: b.selector, ratio: +r.toFixed(2), need, text: `${theme}: text at opacity ${opacity} on ${s.name} ${hex(s.c)} = ${r.toFixed(2)}:1 (use color: var(--muted) instead of opacity)` }); break; }
        }
        continue;
      }
      if (fg && !bg) {
        // text color with no surface of its own: it sits on the page's theme surfaces
        for (const s of surfaces) {
          const f = fg.a < 1 ? over(fg, s.c) : fg;
          const r = ratio(opacity < 1 ? over({ ...f, a: opacity }, s.c) : f, s.c);
          if (r < need) { push({ rule: "text-on-theme-surface", theme, where: b.where, selector: b.selector, ratio: +r.toFixed(2), need, text: `${theme}: ${hex(f)} (${fgRaw}) on ${s.name} ${hex(s.c)} = ${r.toFixed(2)}:1` }); break; }
        }
      }
    }
  }
  return findings;
}
