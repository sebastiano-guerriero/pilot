// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { copyGlass } from "./glass.ts";

describe("copyGlass: the live page's glass, put into a copy of the page that has none", () => {
  it("each glass's layer first in it (found by its number), the script's sheet and filters beside the copy's", () => {
    const live = document.implementation.createHTMLDocument("Page");
    live.body.innerHTML = `<ul><li><button data-glass="2"><glass-layer class="glass-layer" data-glass-own=""><glass-window class="glass-window" data-glass-own=""><ul><li><button>Home</button></li></ul></glass-window></glass-layer><glass-tint data-glass-own=""></glass-tint>Add</button></li></ul><svg data-glass-own="" class="glass-svg"><filter id="glass-2-1"></filter></svg>`;
    const sheet = live.createElement("style");
    sheet.setAttribute("data-glass-own", "");
    sheet.textContent = ".glass-layer { position: absolute; }";
    live.head.append(sheet);
    const copy = document.implementation.createHTMLDocument("Copy");
    copy.body.innerHTML = `<ul><li><button data-glass="2">Add</button></li></ul>`;
    copyGlass(copy, live);
    const button = copy.querySelector('[data-glass="2"]') as Element;
    expect([...button.childNodes].map((n) => n.nodeName.toLowerCase())).toEqual(["glass-layer", "glass-tint", "#text"]);
    // Moved as nodes: the button in the layer stays in it, where HTML would close the glass button.
    expect(button.querySelector(".glass-window button")?.textContent).toBe("Home");
    expect(copy.getElementById("glass-2-1")).not.toBeNull();
    expect(copy.head.querySelector("style")?.textContent).toContain(".glass-layer");
    // The page keeps its own.
    expect(live.querySelectorAll("[data-glass-own]").length).toBe(5);
  });

  it("the script's sheet that's first in the page's head goes first in the copy's: its CSS layer before the page's", () => {
    const live = document.implementation.createHTMLDocument("Page");
    const sheet = (own: string) => {
      const style = live.createElement("style");
      style.setAttribute("data-glass-own", own);
      return style;
    };
    live.head.prepend(sheet("first"));
    live.head.append(sheet(""));
    const copy = document.implementation.createHTMLDocument("Copy");
    copy.head.innerHTML = "<style>@layer utilities { .sticky { position: sticky; } }</style>";
    copyGlass(copy, live);
    expect([...copy.head.querySelectorAll("style")].map((el) => el.getAttribute("data-glass-own"))).toEqual(["first", null, ""]);
  });
});
