// @vitest-environment happy-dom
import { formatPrompt } from "@pilot/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { buildChangeSet } from "../edits/changeSet.ts";
import { EditHistory } from "../edits/history.ts";
import { checkJob } from "../edits/verify.ts";
import { inlinePreview } from "../test/inlinePreview.ts";
import { countChanges, changesLabel } from "../ui/changesLabel.ts";
import { EMPTY_ALT, attributeOf, attributePreview, attributeProperty, isImage, sameImage } from "./attributes.ts";

const base = "http://localhost:5173/";
let img: HTMLImageElement;
const image = (attrs: Record<string, string>) => {
  img = document.createElement("img");
  for (const [k, v] of Object.entries(attrs)) img.setAttribute(k, v);
  document.body.append(img);
  return img;
};
afterEach(() => img?.remove());

describe("an image's src and alt", () => {
  it("are history properties of their own, not CSS; src previews as the image drawn in place, alt not at all", () => {
    expect(attributeProperty("src")).toBe("attr:src");
    expect(attributeOf("attr:alt")).toBe("alt");
    expect(attributeOf("attr:title")).toBeNull();
    expect(attributeOf("content")).toBeNull();
    expect(attributePreview("src", "/a.png")).toEqual({ property: "content", value: 'url("/a.png")' });
    expect(attributePreview("alt", "A cat")).toBeNull();
    expect(isImage(document.createElement("img"))).toBe(true);
    expect(isImage(document.createElement("picture"))).toBe(false);
  });

  it("shown on the page through the preview only: the element's own attributes stay the page's", () => {
    const el = image({ src: "/images/a.png", alt: "" });
    const history = new EditHistory(inlinePreview());
    history.apply(el, "attr:src", "/images/b.png");
    history.apply(el, "attr:alt", "A cat");
    expect(el.style.getPropertyValue("content")).toBe('url("/images/b.png")');
    expect(el.getAttribute("src")).toBe("/images/a.png");
    expect(el.getAttribute("alt")).toBe("");
    history.undo();
    history.undo();
    expect(el.style.getPropertyValue("content")).toBe("");
  });

  it("go to the agent as the edit's attributes, the page's own beside each, in words", () => {
    const el = image({ src: "/images/a.png" });
    const history = new EditHistory(inlinePreview());
    history.apply(el, "attr:src", "/images/b.png", undefined, { from: "/images/a.png" });
    history.apply(el, "attr:alt", "A cat");
    history.apply(el, "opacity", "0.5");
    const set = buildChangeSet(history);
    expect(set.edits[0]?.attributes).toEqual([
      { name: "src", from: "/images/a.png", to: "/images/b.png" },
      { name: "alt", to: "A cat" },
    ]);
    expect(set.edits[0]?.changes.map((c) => c.property)).toEqual(["opacity"]);
    const prompt = formatPrompt(set);
    expect(prompt).toContain('- `src`: "/images/a.png" → "/images/b.png"');
    expect(prompt).toContain('- `alt`: *not set* → "A cat"');
    expect(prompt).toContain("through the project's image component");
    // Counted as what they are.
    expect(changesLabel(countChanges(history.changes()))).toBe("1 style change and 2 image changes");
  });

  it("alt=\"\" (decorative) goes as an empty alt, kept, and is checked apart from no alt at all", () => {
    const el = image({ src: "/images/a.png", alt: "A cat" });
    const history = new EditHistory(inlinePreview());
    history.apply(el, "attr:alt", EMPTY_ALT, undefined, { from: "A cat" });
    const set = buildChangeSet(history);
    expect(set.edits[0]?.attributes).toEqual([{ name: "alt", from: "A cat", to: "" }]);
    const prompt = formatPrompt(set);
    expect(prompt).toContain('- `alt`: "A cat" → ""');
    expect(prompt).toContain("marks the image decorative");
    history.send("job-1");
    el.removeAttribute("alt");
    expect(checkJob(history, "job-1").results.map((r) => [r.outcome, r.expected])).toEqual([["differs", '""']]);
    el.setAttribute("alt", "");
    expect(checkJob(history, "job-1").results.map((r) => r.outcome)).toEqual(["landed"]);
  });

  it("are checked against what the page's image shows and says: through an image service, or built with a hash, too", () => {
    expect(sameImage("/images/hero.jpg", "/images/hero.jpg", base)).toBe(true);
    expect(sameImage("http://localhost:5173/images/hero.jpg", "/images/hero.jpg", base)).toBe(true);
    expect(sameImage("/_next/image?url=%2Fimages%2Fhero.jpg&w=1080&q=75", "/images/hero.jpg", base)).toBe(true);
    expect(sameImage("/assets/hero-B2k3dF.jpg", "/images/hero.jpg", base)).toBe(true);
    expect(sameImage("/static/media/hero.4f2a1b.jpg", "/images/hero.jpg", base)).toBe(true);
    expect(sameImage("/images/hero.png", "/images/hero.jpg", base)).toBe(false);
    expect(sameImage("/images/heron.jpg", "/images/hero.jpg", base)).toBe(false);
    expect(sameImage("/images/old.jpg", "/images/hero.jpg", base)).toBe(false);

    const el = image({ src: "/images/a.png" });
    const history = new EditHistory(inlinePreview());
    history.apply(el, "attr:src", "/images/b.png");
    history.apply(el, "attr:alt", "A  cat");
    history.send("job-1");
    const before = checkJob(history, "job-1").results;
    expect(before.map((r) => [r.property, r.outcome])).toEqual([
      ["src", "differs"],
      ["alt", "differs"],
    ]);
    // The agent's code gives them now.
    el.setAttribute("src", "/images/b.png");
    el.setAttribute("alt", "A cat");
    expect(checkJob(history, "job-1").results.map((r) => r.outcome)).toEqual(["landed", "landed"]);
  });
});
