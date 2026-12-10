// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { imageFile, names } from "./a11y.ts";

describe("the audit's images", () => {
  it("an image without alt is found, by its file; one with alt, even empty, or hidden, isn't", () => {
    const root = document.createElement("div");
    root.innerHTML = `<img src="/images/hero%20shot.jpg?v=2"><img src="/a.png" alt=""><img src="/b.png" alt="A cat"><img src="/c.png" aria-hidden="true"><img src="/d.png" role="presentation">`;
    document.body.append(root);
    const problems = names(root).filter((p) => p.key.startsWith("alt:"));
    expect(problems.map((p) => p.text)).toEqual(["`img` (1 of 5), `hero shot.jpg`, has no `alt`: describe it, or `alt=\"\"` if it's decorative."]);
    // One whose alt the designer gave in Pilot (not in the code yet): theirs, not flagged.
    expect(names(root, ["img[src*='hero']"]).filter((p) => p.key.startsWith("alt:"))).toEqual([]);
    root.remove();
    expect(imageFile("data:image/png;base64,AAAA")).toBe("");
    expect(imageFile("https://cdn.example.com/x/logo.svg#a")).toBe("logo.svg");
  });
});
