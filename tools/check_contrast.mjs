// Fails the deploy when any page has text that is hard to read in light or dark mode (below WCAG AA:
// 4.5:1, or 3:1 for large text), or uses a color token that is never defined. Added Dec 2026 after the app's
// tour box showed near-white text on a white card in dark mode. Run: node tools/check_contrast.mjs dist
// When it fails: pair each surface with its text from the theme tokens (--bg/--soft with --fg or --muted,
// --accent with --accent-fg), and use color: var(--muted) rather than opacity to make text quieter.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { audit } from "./contrast-audit.mjs";

const files = [];
const walk = (p) => { for (const n of readdirSync(p)) { const f = join(p, n); if (statSync(f).isDirectory()) walk(f); else if (f.endsWith(".html")) files.push(f); } };
for (const arg of process.argv.slice(2)) statSync(arg).isDirectory() ? walk(arg) : files.push(arg);
const found = files.flatMap((f) => audit(readFileSync(f, "utf8"), f));
for (const x of found) console.log(`${x.where} ${x.selector || ""}: ${x.text}`);
console.log(`Contrast check: ${files.length} pages, ${found.length} problems`);
process.exit(found.length ? 1 : 0);
