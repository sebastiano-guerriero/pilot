import { describe, expect, it } from "vitest";
import { cssUrl, parseFaces, versionFonts, WebFonts } from "./webFonts.ts";

const CSS = `/* latin */
@font-face {
  font-family: 'Fraunces';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/fraunces/v31/a.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131;
}
/* latin-ext */
@font-face {
  font-family: 'Fraunces';
  font-style: normal;
  font-weight: 600;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/fraunces/v31/b.woff2) format('woff2');
}`;

/** A fake Google Fonts: the families it has, and the weights each has (none: any). */
function google(families: Record<string, number[] | null>, calls: string[] = []) {
  return async (url: string) => {
    calls.push(url);
    const family = decodeURIComponent(new URL(url).searchParams.get("family") ?? "");
    const [name = "", axes] = family.split(":");
    const has = families[name];
    const asked = [...(axes?.split("@")[1] ?? "").matchAll(/(\d{3})/g)].map((m) => Number(m[1]));
    const ok = has !== undefined && (!has || asked.every((w) => has.includes(w)));
    return { ok, status: ok ? 200 : 400, text: async () => CSS.replaceAll("Fraunces", name) };
  };
}

function fakeSet() {
  const faces = new Set<{ family: string; src: string }>();
  return { faces, set: { add: (f: FontFace) => faces.add(f as never), delete: (f: FontFace) => faces.delete(f as never) } };
}

const face = (family: string, src: string) => ({ family, src }) as unknown as FontFace;

describe("webFonts", () => {
  it("cssUrl: the family, its weights and italics, as Google Fonts' API takes them", () => {
    expect(cssUrl({ family: "Fraunces" })).toBe("https://fonts.googleapis.com/css2?family=Fraunces&display=swap");
    expect(cssUrl({ family: "Inter Tight", weights: [400, 600] })).toBe("https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;600&display=swap");
    expect(cssUrl({ family: "Fraunces", weights: [400, 600], italic: true })).toContain("family=Fraunces:ital,wght@0,400;0,600;1,400;1,600&");
    expect(cssUrl({ family: "Fraunces", weights: [400] }, false)).toBe("https://fonts.googleapis.com/css2?family=Fraunces&display=swap");
  });

  it("versionFonts: the weights and italics the version's own changes set, not only the ones it lists", () => {
    const change = (property: string, value: string) => ({ element: 1, property, value });
    expect(
      versionFonts({
        name: "Ruled italic",
        changes: [change("font-family", '"Newsreader", serif'), change("font-style", "italic"), change("font-weight", "bold"), change("font-weight", "bolder")],
        fonts: [{ family: "Newsreader", weights: [400] }],
      }),
    ).toEqual([{ family: "Newsreader", weights: [400, 700], italic: true }]);
    expect(versionFonts({ name: "Plain", changes: [change("font-family", "Lora")], fonts: [{ family: "Lora" }] })).toEqual([{ family: "Lora" }]);
    expect(versionFonts({ name: "None", changes: [change("font-weight", "600")] })).toEqual([]);
  });

  it("parseFaces: each @font-face, with its descriptors", () => {
    expect(parseFaces(CSS)).toEqual([
      {
        family: "Fraunces",
        src: "url(https://fonts.gstatic.com/s/fraunces/v31/a.woff2) format('woff2')",
        descriptors: { style: "normal", weight: "400", display: "swap", unicodeRange: "U+0000-00FF, U+0131" },
      },
      { family: "Fraunces", src: "url(https://fonts.gstatic.com/s/fraunces/v31/b.woff2) format('woff2')", descriptors: { style: "normal", weight: "600", display: "swap" } },
    ]);
  });

  it("shows a version's typefaces in the page's font set, and takes them out when no version shown uses them", async () => {
    const { faces, set } = fakeSet();
    const calls: string[] = [];
    const fonts = new WebFonts({ fetch: google({ Fraunces: null }, calls), fonts: set, face });
    expect(await fonts.show([{ family: "Fraunces", weights: [400, 600] }])).toEqual([]);
    expect(faces.size).toBe(2);
    // The same again: nothing fetched or added twice.
    await fonts.show([{ family: "Fraunces", weights: [400, 600] }]);
    expect([faces.size, calls.length]).toEqual([2, 1]);
    // The original shown: gone from the page.
    await fonts.show([]);
    expect(faces.size).toBe(0);
    // Copies of the page get the faces as CSS.
    expect(await fonts.css([{ family: "Fraunces", weights: [400, 600] }])).toContain("@font-face");
  });

  it("a family Google Fonts doesn't have is missing; a weight it doesn't have falls back to the family", async () => {
    const { faces, set } = fakeSet();
    const fonts = new WebFonts({ fetch: google({ Lora: [400, 700] }), fonts: set, face });
    expect(await fonts.show([{ family: "Lora", weights: [450] }, { family: "Madeup Sans" }])).toEqual([{ family: "Madeup Sans", why: "missing" }]);
    expect([...faces].map((f) => f.family)).toEqual(["Lora", "Lora"]);
  });

  it("can't reach Google Fonts: failed, tried again next time", async () => {
    const { set } = fakeSet();
    let up = false;
    const fetch = async (url: string) => {
      if (!up) throw new TypeError("offline");
      return google({ Fraunces: null })(url);
    };
    const fonts = new WebFonts({ fetch, fonts: set, face });
    expect(await fonts.show([{ family: "Fraunces" }])).toEqual([{ family: "Fraunces", why: "failed" }]);
    up = true;
    await fonts.show([]);
    expect(await fonts.show([{ family: "Fraunces" }])).toEqual([]);
  });

  it("a typeface that comes in after another version was shown isn't added", async () => {
    const { faces, set } = fakeSet();
    let release = () => {};
    const slow = async (url: string) => {
      await new Promise<void>((r) => (release = r));
      return google({ Fraunces: null })(url);
    };
    const fonts = new WebFonts({ fetch: slow, fonts: set, face });
    const first = fonts.show([{ family: "Fraunces" }]);
    await fonts.show([]);
    release();
    await first;
    expect(faces.size).toBe(0);
  });
});
