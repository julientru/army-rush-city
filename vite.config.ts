// Vite builds the three pages of the site into ./dist. Every script and stylesheet gets a hash of its
// content in its name, so after a new version a browser downloads exactly the files that changed.
// base "./" keeps every link relative: the site works from any folder (public-pages serves it from
// docs/army-rush). The icons and .nojekyll are in public/ and are copied as they are, unhashed,
// because the all-projects landing page links to icons/favicon.svg.
// sw.js, the service worker that makes the game work offline, is built from src/sw/sw.ts with no
// hash in its name (the browser looks for it by name), then finished by the offline plugin.
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { offline } from "./scripts/offline-plugin.ts";

const root = import.meta.dirname;

export default defineConfig({
  base: "./",
  plugins: [offline()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    // three.js alone is about 600 kB minified (it was the same as js/lib/three.min.js before Vite).
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      input: {
        index: resolve(root, "index.html"),
        login: resolve(root, "login.html"),
        scores: resolve(root, "scores.html"),
        sw: resolve(root, "src/sw/sw.ts"),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === "sw" ? "sw.js" : "assets/[name]-[hash].js"),
      },
    },
  },
});
