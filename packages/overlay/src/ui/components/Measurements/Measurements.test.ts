// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Measurements } from "./Measurements.tsx";

let container: HTMLElement;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
});
afterEach(() => {
  render(null, container);
  container.remove();
});

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const values = () => [...container.querySelectorAll(".value")].map((v) => v.textContent);
const line = () => container.querySelector<HTMLElement>(".line");

describe("Measurements", () => {
  it("says the distance between the boxes, drawn between them", () => {
    act(() => render(h(Measurements, { from: box(0, 0, 100, 50), to: box(120, 0, 200, 50) }), container));
    expect(values()).toEqual(["20"]);
    expect([line()?.style.left, line()?.style.width]).toEqual(["100px", "20px"]);
  });

  it("pinch-zoomed: the boxes on the screen, magnified, the values still in the page's px", () => {
    // The same boxes at 2×.
    act(() => render(h(Measurements, { from: box(0, 0, 200, 100), to: box(240, 0, 400, 100), scale: 2 }), container));
    expect(values()).toEqual(["20"]);
    expect([line()?.style.left, line()?.style.width]).toEqual(["200px", "40px"]);
  });
});
