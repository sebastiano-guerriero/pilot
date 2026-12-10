import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { projectImages } from "./images.ts";

let root: string;
const file = async (path: string, text = "") => {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pilot-images-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("the project's images", () => {
  it("public/'s, at their address on the site; not other files, nor images beside the code", async () => {
    await file("package.json", "{}");
    await file("public/images/hero.jpg");
    await file("public/logo.SVG");
    await file("public/robots.txt");
    await file("public/.hidden/x.png");
    await file("src/assets/icon.png");
    expect(projectImages([root])).toEqual([
      { url: "/images/hero.jpg", file: "public/images/hero.jpg" },
      { url: "/logo.SVG", file: "public/logo.SVG" },
    ]);
  });

  it("static/ (SvelteKit), and a workspace's apps' (apps/web/public), named from the workspace's root", async () => {
    await file("pnpm-workspace.yaml", "packages: [apps/*]");
    await file("apps/web/public/a.png");
    await file("apps/docs/static/b.webp");
    expect(projectImages([root]).map((i) => [i.url, i.file])).toEqual([
      ["/b.webp", "apps/docs/static/b.webp"],
      ["/a.png", "apps/web/public/a.png"],
    ]);
    // Pilot run in the app's folder: its own, the file still from the workspace's root.
    expect(projectImages([join(root, "apps/web")])).toEqual([{ url: "/a.png", file: "apps/web/public/a.png" }]);
  });

  it("a site without a bundler: its folder is the root, dependencies skipped", async () => {
    await file("index.html", "<h1>Hi</h1>");
    await file("img/photo.png");
    await file("node_modules/pkg/x.png");
    expect(projectImages([root]).map((i) => i.url)).toEqual(["/img/photo.png"]);
  });

  it("none for a project with no folder served at its root", async () => {
    await file("package.json", "{}");
    await file("src/hero.png");
    expect(projectImages([root])).toEqual([]);
  });
});
