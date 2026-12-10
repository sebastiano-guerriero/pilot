// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { shownRect } from "./useElementRect.ts";

describe("shownRect", () => {
  it("a body with no height is drawn as the window, so it reads as the page; one with a height, and others, as they are", () => {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1200);
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
    const body = vi.spyOn(document.body, "getBoundingClientRect").mockReturnValue(new DOMRect(8, 8, 1184, 0));
    expect(shownRect(document.body)).toMatchObject({ x: 0, y: 0, width: 1200, height: 800 });
    body.mockReturnValue(new DOMRect(0, -200, 1200, 3000));
    expect(shownRect(document.body)).toMatchObject({ y: -200, height: 3000 });
    // Shorter than the window: its own height.
    body.mockReturnValue(new DOMRect(0, 0, 1200, 525));
    expect(shownRect(document.body)).toMatchObject({ y: 0, height: 525 });
    const div = document.createElement("div");
    vi.spyOn(div, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 20, 30, 0));
    expect(shownRect(div)).toMatchObject({ x: 10, y: 20, width: 30, height: 0 });
    vi.restoreAllMocks();
  });
});
