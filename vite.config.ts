// Vite builds the three pages of the site into ./dist. Every script and stylesheet gets a hash of its
// content in its name, so after a new version a browser downloads exactly the files that changed.
// base "./" keeps every link relative: the site works from any folder (public-pages serves it from
// docs/army-rush). The icons and .nojekyll are in public/ and are copied as they are, unhashed,
// because the all-projects landing page links to icons/favicon.svg.
import { resolve } from "node:path";
import { defineConfig } from "vite";

const root = import.meta.dirname;

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      input: {
        index: resolve(root, "index.html"),
        login: resolve(root, "login.html"),
        scores: resolve(root, "scores.html"),
      },
    },
  },
});
