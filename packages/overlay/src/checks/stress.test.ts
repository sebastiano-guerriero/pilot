// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { withContent } from "./stress.ts";

describe("withContent (a look's odd content)", () => {
  it("puts one kind of the stress test's content into the element; false when it has nothing that content changes", async () => {
    document.body.innerHTML = `<div class="card"><h3>Team</h3><ul><li>One</li><li>Two</li></ul><button>Buy</button></div>`;
    const card = document.querySelector(".card") as Element;
    expect(await withContent(card, "long-text")).toBe(true);
    // Content grows; the interface's own words (a button's) don't.
    expect((card.querySelector("h3")?.textContent ?? "").length).toBeGreaterThanOrEqual(80);
    expect(card.querySelector("button")?.textContent).toBe("Buy");
    expect(await withContent(card, "many-items")).toBe(true);
    expect(card.querySelectorAll("li").length).toBe(6);
    expect(await withContent(card, "broken-images")).toBe(false);
    expect(await withContent(card, "nonsense")).toBe(false);
  });
});
