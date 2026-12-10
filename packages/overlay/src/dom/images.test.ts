// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { allImages, matchImages, pageImages, setProjectImages, shownUrl } from "./images.ts";

afterEach(() => {
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  setProjectImages([]);
});

describe("the images a url field offers", () => {
  it("an address as a field writes it: this site's a path, another's whole, not data: or blob:", () => {
    const base = "http://localhost:5173/blog/post";
    expect(shownUrl("/images/a.png", base)).toBe("/images/a.png");
    expect(shownUrl("../b.jpg?v=2", base)).toBe("/b.jpg?v=2");
    expect(shownUrl("https://cdn.example.com/c.webp", base)).toBe("https://cdn.example.com/c.webp");
    expect(shownUrl("data:image/png;base64,AAAA", base)).toBeNull();
    expect(shownUrl("blob:http://localhost:5173/1234", base)).toBeNull();
  });

  it("the page's: its images and its CSS's url()s that are images", () => {
    document.body.innerHTML = `<img src="/images/hero.jpg"><img src="data:image/png;base64,AAAA">`;
    const style = document.createElement("style");
    style.textContent = `.a { background-image: url("/bg/paper.png"); } .b { cursor: url(/c.cur), auto; } @media (min-width: 1px) { .c { background: url('/bg/wide.webp') } }`;
    document.head.append(style);
    const urls = pageImages();
    expect(urls).toContain("/images/hero.jpg");
    expect(urls).toContain("/bg/paper.png");
    expect(urls).toContain("/bg/wide.webp");
    expect(urls).not.toContain("/c.cur");
    expect(urls.some((u) => u.startsWith("data:"))).toBe(false);
  });

  it("the page's first, then the project's, each once; one in both keeps its file", () => {
    document.body.innerHTML = `<img src="/images/hero.jpg">`;
    setProjectImages([
      { url: "/images/hero.jpg", file: "public/images/hero.jpg" },
      { url: "/logo.svg", file: "public/logo.svg" },
    ]);
    expect(allImages()).toEqual([
      { url: "/images/hero.jpg", file: "public/images/hero.jpg" },
      { url: "/logo.svg", file: "public/logo.svg" },
    ]);
  });

  it("narrowed by what's typed, with its url() or not: file names starting with it first", () => {
    const images = [{ url: "/images/big-hero.jpg" }, { url: "/hero.png" }, { url: "/logo.svg", file: "public/logo.svg" }];
    expect(matchImages(images, "hero").map((i) => i.url)).toEqual(["/hero.png", "/images/big-hero.jpg"]);
    expect(matchImages(images, 'url("/ima').map((i) => i.url)).toEqual(["/images/big-hero.jpg"]);
    expect(matchImages(images, "public").map((i) => i.url)).toEqual(["/logo.svg"]);
    expect(matchImages(images, "")).toHaveLength(3);
  });
});
