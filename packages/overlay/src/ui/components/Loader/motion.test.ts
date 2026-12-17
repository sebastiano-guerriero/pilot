// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { describe, expect, it, vi } from "vitest";
import { Loader } from "./Loader.tsx";
import { DOT_COUNT, loaderFrames, restTransforms } from "./motion.ts";

const parse = (transform: string) => {
  const [x, y, angle, sx, sy] = (transform.match(/-?[\d.]+/g) ?? []).map(Number);
  return { x: x!, y: y!, angle: angle!, sx: sx!, sy: sy! };
};

describe("Loader's motion", () => {
  const frames = loaderFrames();

  it("starts as loader-3 is drawn: flat round dots on a hexagon", () => {
    expect(frames).toHaveLength(DOT_COUNT);
    const rest = restTransforms().map(parse);
    // Round (as wide as tall) at rest, the top dot at the icon's top center (9, 3 in the 18px box: 7, 1 for a 4em dot).
    for (const dot of rest) expect(dot.sx).toBeCloseTo(dot.sy, 3);
    expect([rest[0]!.x, rest[0]!.y]).toEqual([7, 1]);
  });

  it("loops with no seam, and no dot ever stops", () => {
    for (const dot of frames) {
      const first = parse(dot[0]!.transform as string);
      const last = parse(dot.at(-1)!.transform as string);
      expect([last.x, last.y, last.sx, last.sy]).toEqual([first.x, first.y, first.sx, first.sy]);
      for (let i = 1; i < dot.length; i++) {
        const a = parse(dot[i - 1]!.transform as string);
        const b = parse(dot[i]!.transform as string);
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(0.01);
      }
    }
  });

  it("tips: the dots narrow and pass over each other on the way round", () => {
    const narrowest = Math.min(...frames.flat().map((f) => { const p = parse(f.transform as string); return p.sx / p.sy; }));
    expect(narrowest).toBeLessThan(0.9);
    expect(new Set(frames.flat().map((f) => f.zIndex)).size).toBeGreaterThan(2);
  });
});

describe("Loader", () => {
  it("six dots, its size in px, still with reduced motion", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const animate = vi.fn();
    (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
    act(() => render(h(Loader, { size: 12 }), host));
    const loader = host.querySelector(".loader") as HTMLElement;
    expect(loader.querySelectorAll(".loader-dot")).toHaveLength(DOT_COUNT);
    expect(parseFloat(loader.style.fontSize)).toBeCloseTo(12 / 18, 4);
    expect(animate).not.toHaveBeenCalled();
    render(null, host);
    host.remove();
    matchMedia.mockRestore();
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
  });
});
