// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { describeElement, domPath, elementContext, findTarget, follow, shortName, structuralSelector, uniqueSelector } from "./target.ts";

const $ = (s: string) => document.querySelector(s) as Element;

beforeEach(() => {
  document.body.innerHTML = `
    <main>
      <section class="hero">
        <h1>Ship   the design
          you meant</h1>
        <div class="actions">
          <a class="button button--primary">Get started</a>
          <a class="button">Learn more</a>
        </div>
      </section>
      <section id="pricing"><p>One</p><p>Two</p></section>
      <footer><p>a</p><p>b</p></footer>
    </main>`;
});

describe("uniqueSelector", () => {
  it("matches exactly the element", () => {
    for (const el of document.querySelectorAll("body *")) {
      const selector = uniqueSelector(el);
      expect(document.querySelectorAll(selector), selector).toHaveLength(1);
      expect(document.querySelector(selector)).toBe(el);
    }
  });

  it("prefers a unique id", () => {
    expect(uniqueSelector($("#pricing"))).toBe("#pricing");
  });

  it("anchors on an ancestor id", () => {
    expect(uniqueSelector($("#pricing p:last-child"))).toBe("#pricing > p:nth-of-type(2)");
  });
});

describe("describeElement", () => {
  it("collects path, classes and a normalized text snippet", () => {
    const target = describeElement($(".button--primary"));
    expect(target.tag).toBe("a");
    expect(target.classes).toEqual(["button", "button--primary"]);
    expect(target.path).toBe("main > section.hero > div.actions > a.button");
    expect(target.text).toBe("Get started");
    expect(describeElement($("h1")).text).toBe("Ship the design you meant");
  });

  it("says it's glass when it is, or has glass in it, not when glass only copied it", () => {
    document.body.innerHTML = `<ul class="bar"><li class="home"><button>Home</button></li><li class="add"><button data-glass="1"><glass-layer data-glass-own=""><ul><li class="home"><button data-glass="1">Copy</button></li></ul></glass-layer>Add</button></li></ul>`;
    expect(describeElement($("[data-glass]")).glass).toBe(true);
    expect(describeElement($(".add")).glass).toBe(true);
    expect(describeElement($(".bar")).glass).toBe(true);
    expect(describeElement($(".home")).glass).toBeUndefined();
    expect(describeElement($("glass-layer .home")).glass).toBeUndefined();
  });
});

describe("what the code search finds an element by", () => {
  it("its texts, naming attributes, parents, the texts beside it and its section's heading", () => {
    document.body.innerHTML = `
      <section class="pricing">
        <h2>Plans</h2>
        <p>Pick one</p>
        <ul class="list">
          <li><a class="link" href="/pro" style="--bg: #111111" data-pilot-x="no">Pro <em>plan</em></a></li>
          <li>Team</li>
        </ul>
        <script>var x = 1;</script>
      </section>`;
    expect(elementContext($("a.link"))).toEqual({
      texts: ["Pro", "plan"],
      attrs: ["/pro", "--bg: #111111"],
      parents: [
        { tag: "li", classes: [] },
        { tag: "ul", classes: ["list"] },
        { tag: "section", classes: ["pricing"] },
      ],
      before: "Pick one",
      after: "Team",
      heading: "Plans",
    });
    // Nothing beside it but a script: no text after.
    expect(elementContext($("ul.list"))?.after).toBeUndefined();
    // Its own heading isn't the heading above it.
    expect(elementContext($("h2"))?.heading).toBeUndefined();
  });
});

describe("labels", () => {
  it("shortName uses id, then first class, then tag", () => {
    expect(shortName($("#pricing"))).toBe("section#pricing");
    expect(shortName($(".hero"))).toBe("section.hero");
    expect(shortName($("h1"))).toBe("h1");
  });

  it("domPath stops below body", () => {
    expect(domPath($("main"))).toBe("main");
  });
});

describe("finding a saved element again", () => {
  const cards = () => {
    document.body.innerHTML = `
      <div id="app"><main>
        <div class="row">
          <article class="card card--light"><h3>Desk lamp</h3></article>
          <article class="card card--dark"><h3>Office chair</h3></article>
        </div>
      </main></div>`;
    return [...document.querySelectorAll("article")];
  };

  it("where it is, by tags and positions only, from the nearest id", () => {
    const [lamp] = cards();
    expect(structuralSelector(lamp as Element)).toBe("#app > main > div > article:nth-of-type(1)");
  });

  it("by its selector; its classes changed (a variant), by where it is", () => {
    const [lamp] = cards();
    const target = describeElement(lamp as Element);
    expect(findTarget(target)).toBe(lamp);
    (lamp as Element).className = "card card--outline";
    expect(findTarget(target)).toBe(lamp);
  });

  it("saved before `at`: by its path without classes and its text, when exactly one element is it", () => {
    const [lamp, chair] = cards();
    const { at: _, ...old } = describeElement(lamp as Element);
    (lamp as Element).className = "card card--dark";
    (chair as Element).className = "card card--light";
    expect(findTarget(old)).toBe(lamp);
    // Nothing matches its selector, and its path fits both (no text to tell them apart): none, rather than the wrong one.
    expect(findTarget({ ...old, selector: "article.card--gone", text: undefined })).toBeNull();
  });

  it("its selector now matching another one too (made the same since): the one at its place", () => {
    const [lamp, chair] = cards();
    (chair as Element).className = "card card--light";
    const target = describeElement(chair as Element);
    expect(target.selector).not.toBe("article.card--light");
    // The lamp made the same as the chair: the chair's selector, saved unique, fits both now.
    (lamp as Element).className = "card card--light";
    ((lamp as Element).querySelector("h3") as Element).textContent = "Office chair";
    expect(findTarget({ ...target, selector: "article.card--light" })).toBe(chair);
  });

  it("moved elsewhere, its text changed too: none", () => {
    const [lamp] = cards();
    const target = describeElement(lamp as Element);
    (lamp as Element).className = "card";
    ((lamp as Element).querySelector("h3") as Element).textContent = "Floor lamp";
    expect(findTarget(target)).toBeNull();
  });
});

describe("finding it again when the code changed around it", () => {
  const card = (title: string) => `<article class="card"><h2>${title}</h2><button class="buy">Buy</button></article>`;
  const page = (cards: string[], title = "Shop") => (document.body.innerHTML = `<main><h1 class="title">${title}</h1><div class="grid">${cards.map(card).join("")}</div></main>`);
  const all = (s: string) => [...document.querySelectorAll(s)];

  it("a card added before it, or two swapped: the card it was, and the button inside it, whose words every card's has", () => {
    for (const now of [["New", "Lamp", "Chair", "Desk"], ["Chair", "Lamp", "Desk"], ["Lamp", "Desk"]]) {
      page(["Lamp", "Chair", "Desk"]);
      const [target, buy] = [all("article")[0], all(".buy")[0]].map((e) => describeElement(e as Element)) as [never, never];
      page(now);
      expect(findTarget(target)).toBe(all("article")[now.indexOf("Lamp")]);
      expect(findTarget(buy)).toBe(all(".buy")[now.indexOf("Lamp")]);
    }
  });

  it("its card removed: none, not the one that took its place", () => {
    page(["Lamp", "Chair", "Desk"]);
    const [target, buy] = [all("article")[0], all(".buy")[0]].map((e) => describeElement(e as Element)) as [never, never];
    page(["Chair", "Desk"]);
    expect(findTarget(target)).toBeNull();
    expect(findTarget(buy)).toBeNull();
  });

  it("its words changed: it, where it is; the page's one title, with more added too", () => {
    page(["Lamp", "Chair"]);
    const [target, title] = [all("article")[0], all("h1")[0]].map((e) => describeElement(e as Element)) as [never, never];
    page(["Floor lamp", "Chair"], "The shop");
    expect(findTarget(target)).toBe(all("article")[0]);
    page(["Lamp"], "The shop");
    (all("main")[0] as Element).insertAdjacentHTML("afterbegin", "<div>Sale</div>");
    expect(findTarget(title)).toBe(all("h1")[0]);
  });

  it("given another tag, or wrapped: it, with its classes or in its old parent; not a twin of a removed one", () => {
    const html = (title: (t: string) => string, extra = "") =>
      (document.body.innerHTML = `<main><div class="grid">${["Lamp", "Chair"].map((t) => `<article class="card">${title(t)}<p>Text</p></article>`).join("")}</div>${extra}</main>`);
    const found = (target: ReturnType<typeof describeElement>) => findTarget(target)?.outerHTML;
    html((t) => `<h2 class="t">${t}</h2>`);
    const target = describeElement(all("h2")[0] as Element);
    html((t) => `<h3 class="t">${t}</h3>`);
    expect(found(target)).toBe('<h3 class="t">Lamp</h3>');
    html((t) => `<div class="row"><h2 class="t">${t}</h2></div>`);
    expect(found(target)).toBe('<h2 class="t">Lamp</h2>');
    // Its card removed, another part of the page has the same words: not it.
    document.body.innerHTML = `<main><div class="grid"><article class="card"><h2 class="t">Chair</h2><p>Text</p></article></div><h2 class="t">Lamp</h2></main>`;
    expect(found(target)).toBeUndefined();
    html((t) => `<h2>${t}</h2>`);
    const plain = describeElement(all("h2")[1] as Element);
    html((t) => `<h4>${t}</h4>`);
    expect(found(plain)).toBe("<h4>Chair</h4>");
    // One just like it elsewhere (a carousel's copy): when it goes, its edit doesn't move there.
    const twin = '<section><article class="card"><h2 class="t">Lamp</h2><p>Text</p></article></section>';
    html((t) => `<h2 class="t">${t}</h2>`, twin);
    const twinned = describeElement(all("h2")[0] as Element);
    document.body.innerHTML = `<main><div class="grid"></div>${twin}</main>`;
    expect(found(twinned)).toBeUndefined();
  });

  it("images alike: told apart by what they show", () => {
    const show = (srcs: string[]) => (document.body.innerHTML = `<div>${srcs.map((s) => `<img class="shot" src="/shots/${s}.png" alt="">`).join("")}</div>`);
    show(["one", "two"]);
    const target = describeElement(all("img")[0] as Element);
    show(["new", "one", "two"]);
    expect(findTarget(target)).toBe(all("img")[1]);
  });

  it("the page writing another card into its element (a list with no keys): followed; its words changing alone: still it", () => {
    page(["Lamp", "Chair"]);
    const [lamp, chair] = all("article") as [Element, Element];
    const target = describeElement(lamp);
    const title = (e: Element, t: string) => ((e.querySelector("h2") as Element).textContent = t);
    expect(follow(target, lamp)).toBe(lamp);
    // Words that change by themselves (a timer), then a card added elsewhere: still it.
    title(lamp, "Lamp, 2 left");
    expect(follow(target, lamp)).toBe(lamp);
    document.querySelector(".grid")?.insertAdjacentHTML("beforeend", card("Desk"));
    expect(follow(target, lamp)).toBe(lamp);
    // One added first, each element rewritten.
    document.querySelector(".grid")?.insertAdjacentHTML("beforeend", card("Desk"));
    title(lamp, "New");
    title(chair, "Lamp, 2 left");
    title(all("article")[2] as Element, "Chair");
    expect(follow(target, lamp)).toBe(chair);
  });

  it("with an agent of Pilot's on it: still it, whatever it writes there, unless it's clearly another now (a sync meanwhile)", () => {
    const start = () => {
      page(["Lamp", "Chair", "Desk"]);
      const [lamp] = all("article") as [Element];
      const target = describeElement(lamp);
      expect(follow(target, lamp, true)).toBe(lamp);
      return { lamp, target };
    };
    const write = (titles: string[]) => {
      const grid = document.querySelector(".grid") as Element;
      while (grid.children.length < titles.length) grid.insertAdjacentHTML("beforeend", card(""));
      while (grid.children.length > titles.length) grid.lastElementChild?.remove();
      titles.forEach((t, i) => ((all("article h2")[i] as Element).textContent = t));
    };
    // The agent's: new words, and a card more.
    let { lamp, target } = start();
    write(["Floor lamp", "Chair", "Desk", "Rug"]);
    expect(follow(target, lamp, true)).toBe(lamp);
    // One added first; its own removed.
    ({ lamp, target } = start());
    write(["New", "Lamp", "Chair", "Desk"]);
    expect(follow(target, lamp, true)).toBe(all("article")[1]);
    ({ lamp, target } = start());
    write(["Chair", "Desk"]);
    expect(follow(target, lamp, true)).toBeNull();
  });
});

describe("findTarget on another page", () => {
  const go = (path: string, html: string) => {
    window.history.pushState(null, "", path);
    document.body.innerHTML = html;
  };
  it("finds nothing, whatever the selector matches there", () => {
    const page = (title: string) => `<header><a class="logo">Acme</a></header><main><h1>${title}</h1></main>`;
    go("/pricing", page("Pricing"));
    const [h1, logo] = ["h1", ".logo"].map((s) => describeElement($(s))) as [never, never];
    go("/about", page("About"));
    expect(findTarget(h1)).toBeNull();
    expect(findTarget(logo)).toBeNull();
    // The same page, however its address is written.
    go("/pricing/index.html", page("Pricing"));
    expect(findTarget(h1)).toBe($("h1"));
    go("/", "");
  });
});
