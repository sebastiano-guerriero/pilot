// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { addedSince, aroundOf } from "./added.ts";

afterEach(() => {
  document.body.innerHTML = "";
});

const page = (html: string) => {
  document.body.innerHTML = html;
  return document.querySelector("[data-it]") as HTMLElement;
};

describe("added elements", () => {
  it("finds the elements added inside the element and beside it, outermost only, in the page's order", () => {
    const card = page(`<main><article data-it><p>Text</p></article></main>`);
    const { around, present } = aroundOf([card]);
    // A sibling card (with its content) and a badge inside: the card is one, its content isn't counted apart.
    const badge = document.createElement("span");
    card.prepend(badge);
    const next = document.createElement("article");
    next.innerHTML = "<p>More</p>";
    card.after(next);
    expect(addedSince(around, present)).toEqual([badge, next]);
  });

  it("ignores restyling (classes, attributes) and text", () => {
    const card = page(`<main><article data-it class="a"><p>Text</p></article></main>`);
    const { around, present } = aroundOf([card]);
    card.className = "b";
    card.setAttribute("data-state", "open");
    (card.querySelector("p") as HTMLElement).textContent = "Other";
    expect(addedSince(around, present)).toEqual([]);
  });

  it("after a reload (no nodes to compare), the extra ones at a place are the last ones there", () => {
    const list = page(`<ul data-it><li>1</li><li>2</li></ul>`);
    const { around } = aroundOf([list]);
    document.body.innerHTML = `<ul data-it><li>1</li><li>2</li><li>3</li><li>4</li></ul>`;
    expect(addedSince(around).map((e) => e.textContent)).toEqual(["3", "4"]);
  });

  it("after a reload, an element added before others is told by the texts there before, not taken for the last one", () => {
    const card = page(`<main><article data-it><h2>Pro</h2><p>Price</p><p>Billed yearly</p></article></main>`);
    const { around } = aroundOf([card]);
    // The agent's edit reloads the page (plain HTML): a badge paragraph above the price, and the price's text changed too.
    document.body.innerHTML = `<main><article data-it><h2>Pro</h2><p>Most popular</p><p>Price: $12</p><p>Billed yearly</p></article></main>`;
    expect(addedSince(around).map((e) => e.textContent)).toEqual(["Most popular"]);
    // A card added before the commented one, beside it.
    const { around: beside } = aroundOf([document.querySelector("[data-it]")]);
    document.body.innerHTML = `<main><article><h2>Free</h2></article><article data-it><h2>Pro</h2><p>Most popular</p><p>Price: $12</p><p>Billed yearly</p></article></main>`;
    expect(addedSince(beside).map((e) => e.textContent)).toEqual(["Free"]);
  });

  it("with the nodes still there, the new ones are those that weren't, wherever they are", () => {
    const list = page(`<ul data-it><li>1</li><li>2</li></ul>`);
    const { around, present } = aroundOf([list]);
    const first = document.createElement("li");
    first.textContent = "0";
    list.prepend(first);
    expect(addedSince(around, present)).toEqual([first]);
  });
});
