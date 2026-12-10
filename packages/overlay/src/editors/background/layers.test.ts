import { describe, expect, it } from "vitest";
import { entryOf, presetPosition, readLayers, writeLayers } from "./layers.ts";

const reader = (declared: Record<string, string>) => (property: string) => declared[property] ?? "";
const a = { type: "image" as const, url: "a.jpg" };
const b = { type: "image" as const, url: "b.jpg" };

describe("readLayers", () => {
  it("gives each layer its entry of the longhands' lists, CSS's own values too", () => {
    const layers = readLayers(
      reader({
        "background-image": 'url("a.jpg"), url("b.jpg")',
        "background-size": "cover, auto",
        "background-position": "center center, 0% 0%",
        "background-repeat": "no-repeat",
      }),
    );
    expect(layers).toEqual([
      { image: a, size: "cover", position: "center", repeat: "no-repeat" },
      // A shorter list repeats (CSS's way).
      { image: b, size: "auto", position: "0% 0%", repeat: "no-repeat" },
    ]);
  });

  it("reads Chrome's `initial` for a layer a page's shorthand leaves out as nothing set", () => {
    const layers = readLayers(
      reader({
        "background-image": 'url("a.jpg"), url("b.jpg")',
        "background-size": "cover, initial",
        "background-position": "center center, initial",
        "background-repeat": "no-repeat, initial",
      }),
    );
    expect(layers).toEqual([
      { image: a, size: "cover", position: "center", repeat: "no-repeat" },
      { image: b, size: "", position: "", repeat: "" },
    ]);
  });

  it("reads none as none, and nothing as no layers", () => {
    expect(readLayers(reader({ "background-image": "none" }))).toBe("none");
    expect(readLayers(reader({}))).toEqual([]);
  });
});

describe("writeLayers", () => {
  it("writes one value when every layer has the same, a list when they differ, nothing when none sets it", () => {
    expect(writeLayers([{ ...entryOf(a), size: "cover" }])).toEqual({
      "background-image": 'url("a.jpg")',
      "background-size": "cover",
      "background-position": "",
      "background-repeat": "",
    });
    expect(writeLayers([{ ...entryOf(a), size: "cover", repeat: "no-repeat" }, { ...entryOf(b), size: "cover" }])).toEqual({
      "background-image": 'url("a.jpg"), url("b.jpg")',
      "background-size": "cover",
      "background-position": "",
      "background-repeat": "no-repeat, repeat",
    });
  });

  it("writes CSS's own value picked for one layer, and one value when it's every layer's", () => {
    expect(writeLayers([{ ...entryOf(a), size: "auto" }])["background-size"]).toBe("auto");
    expect(writeLayers([{ ...entryOf(a), size: "auto" }, entryOf(b)])["background-size"]).toBe("auto");
    expect(writeLayers([{ ...entryOf(a), repeat: "repeat" }])["background-repeat"]).toBe("repeat");
  });

  it("writes none as background-image: none, with no size, position or repeat", () => {
    expect(writeLayers("none")).toEqual({
      "background-image": "none",
      "background-size": "",
      "background-position": "",
      "background-repeat": "",
    });
  });
});

describe("presetPosition", () => {
  it("names the browser's keyword pairs as the presets do", () => {
    expect(presetPosition("center center")).toBe("center");
    expect(presetPosition("left top")).toBe("top left");
    expect(presetPosition("left center")).toBe("left");
    expect(presetPosition("25% 75%")).toBe("25% 75%");
  });
});
