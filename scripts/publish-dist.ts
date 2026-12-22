// Copies the built site into the public-pages repo next to this one: empties
// ../public-pages/docs/army-rush, then copies everything inside ./dist there.
// It also writes the game icon under the names the all-projects landing page uses for
// this game's card (army-rush/icon.svg, icon-32.png, apple-touch-icon.png): emptying the
// folder would otherwise delete them and leave the card without its icon.
// Run `npm run build-standalone` first. Works the same on macOS, Linux and Windows.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(root, "dist");
const TARGET = resolve(root, "..", "public-pages", "docs", "army-rush");
// Landing page name <- built file (public/icons/ is copied into dist/icons/ by Vite).
const CARD_ICONS: [string, string][] = [
  ["icon.svg", "icons/favicon.svg"],
  ["icon-32.png", "icons/favicon-32.png"],
  ["apple-touch-icon.png", "icons/apple-touch-icon.png"],
];

function fail(message: string): never {
  console.error("publish-dist: " + message);
  process.exit(1);
}

if (!existsSync(join(DIST, "index.html"))) {
  fail(`${DIST} has no index.html. Run "npm run build-standalone" first.`);
}
for (const [, from] of CARD_ICONS) {
  if (!existsSync(join(DIST, from))) fail(`${join(DIST, from)} is missing: the landing page card needs it.`);
}
// The public-pages repo must already be checked out beside this one; never create it by mistake.
if (!existsSync(dirname(TARGET)) || !statSync(dirname(TARGET)).isDirectory()) {
  fail(`${dirname(TARGET)} does not exist. Clone public-pages next to army-rush-city first.`);
}

mkdirSync(TARGET, { recursive: true });
const old = readdirSync(TARGET);
for (const name of old) rmSync(join(TARGET, name), { recursive: true, force: true });
for (const name of readdirSync(DIST)) cpSync(join(DIST, name), join(TARGET, name), { recursive: true });
for (const [name, from] of CARD_ICONS) cpSync(join(DIST, from), join(TARGET, name));

const count = (dir: string): number => readdirSync(dir).reduce((n, name) => {
  const path = join(dir, name);
  return n + (statSync(path).isDirectory() ? count(path) : 1);
}, 0);
console.log(`Emptied ${TARGET} (${old.length} entries) and copied ${count(TARGET)} files from ./dist, with the landing page icons`);
