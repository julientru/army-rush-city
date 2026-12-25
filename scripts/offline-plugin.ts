// The Vite plugin that finishes dist/sw.js (src/sw/sw.ts) once the site is built: it writes the
// list of every file in dist in place of __PRECACHE_FILES__, and a hash of all their contents in
// place of __CACHE_VERSION__. So the worker keeps exactly the files of this build, and any change
// to any file gives a new worker that replaces the old copy.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Plugin, ResolvedConfig } from "vite";

const WORKER = "sw.js";
// Not worth keeping offline.
const SKIP = new Set([WORKER, ".nojekyll"]);

function filesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? filesIn(path) : [path];
  });
}

export function offline(): Plugin {
  let outDir = "";
  return {
    name: "army-offline",
    apply: "build",
    configResolved(config: ResolvedConfig) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const workerPath = join(outDir, WORKER);
      const files = filesIn(outDir)
        .map((p) => relative(outDir, p).split(sep).join("/"))
        .filter((f) => !SKIP.has(f))
        .sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const worker = readFileSync(workerPath, "utf8");
      if (!worker.includes("__PRECACHE_FILES__") || !worker.includes("__CACHE_VERSION__")) {
        throw new Error("offline: " + WORKER + " lost its __PRECACHE_FILES__ or __CACHE_VERSION__ mark");
      }
      if (/^\s*import\b/m.test(worker)) throw new Error("offline: " + WORKER + " must not import anything");
      if (files.some((f) => f.includes(","))) throw new Error("offline: a file name has a comma");
      // "./" so the list stays right wherever the site is served from (public-pages serves it from docs/army-rush).
      writeFileSync(workerPath, worker
        .replace("__PRECACHE_FILES__", ["./", ...files.map((f) => "./" + f)].join(","))
        .replace("__CACHE_VERSION__", hash.digest("hex").slice(0, 16)));
    },
  };
}
