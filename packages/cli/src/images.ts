import { type Dirent, existsSync, readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import type { ProjectImage } from "@pilot/protocol";
import { SKIP, workspaceRoot } from "./components.ts";
import { relPath } from "./paths.ts";

/**
 * The project's images the dev server serves at a fixed address, for the
 * url fields' images list (background-image): the files in the folder the
 * frameworks serve from the site's root (`public/` for Vite, Next.js, Astro,
 * Nuxt, Remix; `static/` for SvelteKit), each at its path there
 * (`public/images/hero.jpg` → `/images/hero.jpg`). For a site without a
 * bundler (an `index.html` in the folder, neither of those), the folder is
 * the root. Images kept beside the code (`src/assets/`) have no address of
 * their own: a build gives them one when they're imported, so they're left
 * to the page's list (the images it loaded). Names only, never the files:
 * the dev server serves them.
 */

const SERVED = ["public", "static"];
const EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".bmp", ".ico"]);
const MAX_IMAGES = 500;
const MAX_FILES = 8000;
/** In a workspace's root, its apps' served folders this deep (`apps/web/public`). */
const APP_DEPTH = 2;

/** The images served under the root of each of `folders`' sites, each address once (the first folder's wins). */
export function projectImages(folders: readonly string[]): ProjectImage[] {
  const out: ProjectImage[] = [];
  const seen = new Set<string>();
  const budget = { files: 0 };
  for (const folder of folders) {
    const root = workspaceRoot(folder);
    for (const served of servedFolders(folder, root)) {
      for (const image of imagesIn(served, root, budget)) {
        if (out.length >= MAX_IMAGES) return out;
        if (seen.has(image.url)) continue;
        seen.add(image.url);
        out.push(image);
      }
    }
  }
  return out;
}

/** The folders served at the site's root: the folder's own `public/` or `static/`, its apps' in a workspace's root, else the folder itself for a site without a bundler. */
export function servedFolders(folder: string, root: string = folder): string[] {
  const own = SERVED.map((name) => join(folder, name)).filter(isDir);
  if (own.length) return own;
  if (folder === root) {
    const apps = appsServed(folder, APP_DEPTH);
    if (apps.length) return apps;
  }
  return existsSync(join(folder, "index.html")) ? [folder] : [];
}

function appsServed(dir: string, depth: number): string[] {
  if (depth === 0) return [];
  return entries(dir)
    .filter((e) => e.isDirectory() && !SKIP.has(e.name) && !e.name.startsWith("."))
    .flatMap((e) => {
      const sub = join(dir, e.name);
      const own = SERVED.map((name) => join(sub, name)).filter(isDir);
      return own.length ? own : appsServed(sub, depth - 1);
    });
}

function imagesIn(served: string, root: string, budget: { files: number }): ProjectImage[] {
  const out: ProjectImage[] = [];
  const walk = (dir: string) => {
    for (const entry of entries(dir)) {
      if (budget.files >= MAX_FILES || out.length >= MAX_IMAGES) return;
      const name = entry.name;
      if (name.startsWith(".") || SKIP.has(name)) continue;
      const path = join(dir, name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      budget.files++;
      if (!entry.isFile() || !EXTENSIONS.has(extname(name).toLowerCase())) continue;
      out.push({ url: `/${relPath(served, path)}`, file: relPath(root, path) });
    }
  };
  walk(served);
  return out.sort((a, b) => a.url.localeCompare(b.url));
}

function entries(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
