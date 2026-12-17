// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { draggedSpot, forgetDragged, keptSpot, liftedSpot, rememberDragged, rememberLifted } from "./panelSpot.ts";

describe("panelSpot", () => {
  const card = document.createElement("div");
  const other = document.createElement("div");
  afterEach(() => forgetDragged());

  it("a spot Pilot moved the panel up to is kept for both tabs, for that selection only", () => {
    expect(keptSpot(card)).toBeNull();
    rememberLifted(card, { left: 10, top: 300 });
    expect(keptSpot(card)).toEqual({ left: 10, top: 300 });
    expect(draggedSpot(card)).toBeNull();
    expect(keptSpot(other)).toBeNull();
  });

  it("dragged, the spot moves up with it, still the designer's (over the toolbar)", () => {
    rememberDragged(card, { left: 10, top: 600 });
    rememberLifted(card, { left: 10, top: 400 });
    expect(draggedSpot(card)).toEqual({ left: 10, top: 400 });
    expect(liftedSpot(card)).toBeNull();
  });

  it("a window resize forgets both", () => {
    rememberDragged(card, { left: 10, top: 600 });
    rememberLifted(other, { left: 10, top: 400 });
    forgetDragged();
    expect([keptSpot(card), keptSpot(other)]).toEqual([null, null]);
  });
});
