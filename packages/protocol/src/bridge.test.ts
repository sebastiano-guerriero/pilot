import { describe, expect, it } from "vitest";
import type { ChangeSet } from "./types.ts";
import { allowOf, asksToMake, canLook, fontsOf, isLocalHost, lookResultsOf, looksOf, originKey, originOf, propsOf, questionOf, sameOrigin, themeOf, variantsOf } from "./bridge.ts";

describe("origins", () => {
  it("takes the origin of a URL, with or without a scheme", () => {
    expect(originOf("http://localhost:5173/about?x=1")).toBe("http://localhost:5173");
    expect(originOf("localhost:5173")).toBe("http://localhost:5173");
    expect(originOf("https://app.test")).toBe("https://app.test");
    expect(originOf("ftp://x")).toBeNull();
    expect(originOf("not a url")).toBeNull();
  });

  it("localhost, 127.0.0.1 and [::1] are the same page", () => {
    expect(sameOrigin("http://127.0.0.1:5173", "http://localhost:5173")).toBe(true);
    expect(sameOrigin("http://[::1]:5173", "http://localhost:5173")).toBe(true);
    expect(sameOrigin("http://localhost:5173", "http://localhost:5174")).toBe(false);
    expect(originKey("http://127.0.0.1:5180/")).toBe("http://localhost:5180");
  });
});

describe("the hub's port", () => {
  it("is one per bridge version, never the 4747 every Pilot before 0.7.0 used", async () => {
    const { BRIDGE_VERSION, DEFAULT_BRIDGE_PORT } = await import("./bridge.ts");
    expect(DEFAULT_BRIDGE_PORT).toBe(4747 + BRIDGE_VERSION);
    expect(DEFAULT_BRIDGE_PORT).not.toBe(4747);
  });
});

describe("propsOf", () => {
  it("keeps well-formed props, capped and trimmed; an options prop needs its options", () => {
    expect(
      propsOf([
        { name: " tone ", type: "options", options: ["light", "dark", "light", 3], default: "light", description: "Its colors" },
        { name: "featured", type: "boolean" },
        { name: "size", type: "options" },
        { name: "", type: "text" },
        { name: "onClick", type: "function" },
      ]),
    ).toEqual([
      { name: "tone", type: "options", options: ["light", "dark", "3"], default: "light", description: "Its colors" },
      { name: "featured", type: "boolean" },
    ]);
    expect(propsOf("no")).toBeUndefined();
    expect(propsOf([])).toBeUndefined();
  });
});

describe("isLocalHost: development addresses, never a server's", () => {
  it("this machine, local names, private networks", () => {
    for (const h of ["localhost", "app.localhost", "127.0.0.1", "127.1.2.3", "[::1]", "0.0.0.0", "nucleo", "myapp.local", "shop.test", "api.internal", "10.0.0.5", "172.20.1.1", "192.168.1.55", "fd12:3456::1", "fe80::1"]) {
      expect(isLocalHost(h), h).toBe(true);
    }
  });

  it("anything public isn't", () => {
    for (const h of ["nucleoapp.com", "www.example.org", "staging.example.com", "8.8.8.8", "172.32.0.1", "11.0.0.1", "2001:db8::1", "localhost.evil.com", ""]) {
      expect(isLocalHost(h), h).toBe(false);
    }
  });
});

describe("questionOf", () => {
  it("keeps the element it's about, a number from 1; anything else is left out", () => {
    expect(questionOf({ text: "Every link?", element: 2 })).toEqual({ text: "Every link?", element: 2 });
    expect(questionOf({ text: "Every link?", element: 0 })).toEqual({ text: "Every link?" });
    expect(questionOf({ text: "Every link?", element: "2" })).toEqual({ text: "Every link?" });
    expect(questionOf({ text: "Every link?", element: 1.5 })).toEqual({ text: "Every link?" });
  });
});

describe("allowOf", () => {
  it("one line of plain text, cut; anything else isn't one", () => {
    expect(allowOf("Allow the x MCP server\n in my settings.")).toBe("Allow the x MCP server in my settings.");
    expect(allowOf("a".repeat(600))).toHaveLength(500);
    expect(allowOf(3)).toBeUndefined();
    expect(allowOf("   ")).toBeUndefined();
  });
});

describe("themeOf", () => {
  it("keeps variable names with plain values, and Tailwind's flag", () => {
    expect(
      themeOf({
        tokens: [
          { name: "--radius-3xl", value: "1.5rem" },
          { name: "radius", value: "1px" },
          { name: "--x", value: "red; } body { display: none" },
          { name: "--bg", value: "url(https://evil)" },
        ],
        tailwind: true,
      }),
    ).toEqual({ tokens: [{ name: "--radius-3xl", value: "1.5rem" }], tailwind: true });
    expect(themeOf({ tokens: [] })).toBeUndefined();
    expect(themeOf("nope")).toBeUndefined();
  });
});

describe("fontsOf", () => {
  it("keeps Google Fonts names and weights, each family once, up to 3", () => {
    expect(
      fontsOf([
        { family: "  Fraunces ", weights: [600, 400, 400, 1000, 450.5, "700"], italic: true },
        { family: "fraunces" },
        { family: "Bad<script>" },
        { family: "Inter  Tight", italic: "yes" },
        { family: "Space Mono" },
        { family: "DM Serif Display" },
      ]),
    ).toEqual([{ family: "Fraunces", weights: [400, 600], italic: true }, { family: "Inter Tight" }, { family: "Space Mono" }]);
    expect(fontsOf("Fraunces")).toBeUndefined();
    expect(fontsOf([{ family: "" }])).toBeUndefined();
  });

  it("a version keeps its fonts", () => {
    const [v] = variantsOf([{ name: "Paper", changes: [{ element: 1, property: "font-family", value: '"Fraunces", serif' }], fonts: [{ family: "Fraunces", weights: [400] }] }]) ?? [];
    expect(v?.fonts).toEqual([{ family: "Fraunces", weights: [400] }]);
  });
});

describe("variantsOf", () => {
  it("a long description is cut at a word, with an ellipsis", () => {
    const long = `Changes the white card to a warm off-white panel with a terracotta rule on the left. The quote is in Georgia italic, and a hairline separates it from a Georgia byline.`;
    const [v] = variantsOf([{ name: "Paper", description: long, changes: [{ element: 1, property: "color", value: "red" }] }]) ?? [];
    expect(v?.description?.length).toBeLessThanOrEqual(160);
    expect(v?.description).toMatch(/ [A-Za-z]+…$/);
    expect(v?.description?.startsWith("Changes the white card")).toBe(true);
  });

  it("keeps versions with plain CSS and texts, drops what could end a declaration or load something, caps at 3", () => {
    const variants = variantsOf([
      {
        name: "  Compact  ",
        description: "Tighter",
        changes: [
          { element: 1, property: "Padding", value: "8px 12px" },
          { element: 1, property: "gap", value: "var(--spacing-2)", widths: { min: 768, max: "x" }, states: ["hover", "nope"] },
          { element: 1, property: "color", value: "red; } body { display: none" },
          { element: 1, property: "background", value: "url(https://example.com/x.png)" },
          { element: 0, property: "margin", value: "0" },
          { element: 1, property: "not a property", value: "1" },
        ],
        texts: [{ element: 1, from: "Buy", to: "Buy now" }, { element: 1, from: "Same", to: "Same" }],
      },
      { name: "Empty", changes: [{ element: 1, property: "color", value: "<b>" }] },
      { name: "", changes: [{ element: 1, property: "color", value: "red" }] },
      { name: "B", changes: [{ element: 1, property: "color", value: "red" }] },
      { name: "C", changes: [{ element: 2, property: "--accent", value: "oklch(0.7 0.1 200)" }] },
      { name: "D", changes: [{ element: 1, property: "color", value: "blue" }] },
    ]);
    expect(variants).toEqual([
      {
        name: "Compact",
        description: "Tighter",
        changes: [
          { element: 1, property: "padding", value: "8px 12px" },
          { element: 1, property: "gap", value: "var(--spacing-2)", widths: { min: 768 }, states: ["hover"] },
        ],
        texts: [{ element: 1, from: "Buy", to: "Buy now" }],
      },
      { name: "B", changes: [{ element: 1, property: "color", value: "red" }] },
      { name: "C", changes: [{ element: 2, property: "--accent", value: "oklch(0.7 0.1 200)" }] },
    ]);
    expect(variantsOf("nope")).toBeUndefined();
    expect(variantsOf([])).toBeUndefined();
  });
});

describe("looks (the agent seeing what it made)", () => {
  it("checks what the agent asks to see: element 1 by default, a width in range, a known state, a selector only with a state", () => {
    expect(
      looksOf([
        {},
        { element: 2, width: 100 },
        { element: 1, width: 9999, state: "hover", inside: ".cta" },
        { element: 1, state: "active" },
        { element: 1, inside: ".cta" },
        { element: 1, state: "focus", inside: "a{color:red}" },
        { element: 0 },
        { element: 1.5 },
      ]),
    ).toEqual([{ element: 1 }, { element: 2, width: 280 }, { element: 1, width: 2560, state: "hover", inside: ".cta" }, { element: 1, state: "focus" }]);
    // What the agent made outside the job's elements, by a selector: the element's number isn't needed.
    expect(looksOf([{ selector: ".trust-points", width: 375 }, { selector: "a{}" }, { selector: "" }])).toEqual([{ selector: ".trust-points", width: 375 }]);
    // The stress test's odd content, by its name.
    expect(looksOf([{ content: "long-text", width: 375 }, { content: "lorem" }])).toEqual([{ element: 1, content: "long-text", width: 375 }, { element: 1 }]);
    expect(looksOf([{ content: "toString" }])).toEqual([{ element: 1 }]);
    // A version of a variants job, by its number (1 to 3).
    expect(looksOf([{ variant: 2, width: 375 }, { variant: 4 }, { variant: 0 }])).toEqual([{ element: 1, variant: 2, width: 375 }, { element: 1 }]);
    // The same look once, up to six.
    expect(looksOf([{ element: 1 }, { element: 1 }])).toEqual([{ element: 1 }]);
    expect(looksOf([1, 2, 3, 4, 5, 6, 7].map((n) => ({ element: n })))).toHaveLength(6);
    expect(looksOf("look")).toBeUndefined();
    expect(looksOf([{ element: -1 }])).toBeUndefined();
  });

  it("a page's answer keeps a picture by id only (the hub adds its path), notes and why it couldn't", () => {
    expect(
      lookResultsOf([
        { look: { element: 1, width: 375 }, picture: { id: "abc.png", path: "/etc/passwd" }, notes: ["375px: sticks out", 3] },
        { look: { element: 2 }, error: "It isn't on the page now." },
        { look: { element: "x" } },
      ]),
    ).toEqual([
      { look: { element: 1, width: 375 }, picture: { id: "abc.png" }, notes: ["375px: sticks out"] },
      { look: { element: 2 }, error: "It isn't on the page now." },
    ]);
  });

  it("only a comment with words lets the agent look: not edits alone, a skill alone or props set from the thread", () => {
    const target = { selector: ".card", path: "main > .card", tag: "div", classes: [] };
    const set = (thread: Array<{ from: "designer" | "agent"; text: string; at: string; skill?: string; props?: [] }>): ChangeSet =>
      ({ id: "c", createdAt: "", page: { url: "", title: "", viewport: { width: 1200, height: 800 } }, edits: [], request: { kind: "comment", target, breakpoints: [], thread } }) as unknown as ChangeSet;
    expect(canLook(set([{ from: "designer", text: "Add a pricing table", at: "" }]))).toBe(true);
    expect(canLook(set([{ from: "designer", text: "", at: "", skill: "polish" }]))).toBe(false);
    expect(canLook(set([{ from: "designer", text: "these", at: "", props: [] }]))).toBe(false);
    expect(canLook({ ...set([]), request: undefined })).toBe(false);
    // pilot-variants: the versions are looked at too, but there's nothing in the code for the review to judge.
    const variants = { ...set([]), request: { kind: "variants", target, breakpoints: [] } } as unknown as ChangeSet;
    expect([canLook(variants), asksToMake(variants)]).toEqual([true, false]);
    // Pilot's tasks: Make responsive at each width, Make accessible focused, Break and fix with odd content.
    const task = (kind: string) => ({ ...set([]), request: { kind, target, breakpoints: [768] } }) as unknown as ChangeSet;
    expect(["responsive", "accessible", "break-and-fix", "props"].map((k) => canLook(task(k)))).toEqual([true, true, true, false]);
    expect(asksToMake(task("responsive"))).toBe(false);
    expect(asksToMake(set([{ from: "designer", text: "Add a pricing table", at: "" }]))).toBe(true);
  });
});
