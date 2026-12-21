import { describe, expect, it } from "vitest";
import { actionAt, actionName, matchActions, matchSkills, withoutQuery } from "./actions.ts";

describe("the comment box's / menu", () => {
  it("open with / at the start of any word, up to the caret; not inside a word (and/or, URLs, paths in a word)", () => {
    expect(actionAt("/", 1)).toEqual({ start: 0, query: "" });
    expect(actionAt("/resp", 5)).toEqual({ start: 0, query: "resp" });
    expect(actionAt("then /resp", 10)).toEqual({ start: 5, query: "resp" });
    expect(actionAt("/responsive now", 15)).toBeNull(); // past a space: done
    expect(actionAt("and/or", 6)).toBeNull();
    expect(actionAt("see https://x.com/a", 19)).toBeNull();
    expect(actionAt("", 0)).toBeNull();
  });

  it("picked, the /word leaves the text, one space kept where it was", () => {
    expect(withoutQuery("/resp", { start: 0, query: "resp" })).toEqual({ text: "", caret: 0 });
    expect(withoutQuery("on tablets /resp please", { start: 11, query: "resp" })).toEqual({ text: "on tablets please", caret: 11 });
    expect(withoutQuery("/resp two columns", { start: 0, query: "resp" })).toEqual({ text: "two columns", caret: 0 });
  });

  it("Pilot's own: its tasks always, pilot-props only on a component's instance (first, pilot-variants after); the previews left", () => {
    expect(matchActions("").map((a) => a.id)).toEqual(["variants", "responsive", "break-and-fix", "accessible", "name", "find"]);
    expect(matchActions("", { component: true }).map((a) => a.id)).toEqual(["props", "variants", "responsive", "break-and-fix", "accessible", "name", "find"]);
    expect(matchActions("vers").map((a) => a.id)).toEqual(["variants"]);
    expect(matchActions("variants").map((a) => a.id)).toEqual(["variants"]);
    expect(matchActions("prop").map((a) => a.id)).toEqual([]);
    expect(matchActions("prop", { component: true }).map((a) => a.id)).toEqual(["props"]);
    expect(matchActions("make").map((a) => a.id)).toEqual(["responsive", "accessible"]);
    // A word of its name finds it, as a skill's.
    expect(matchActions("resp").map((a) => a.id)).toEqual(["responsive"]);
    expect(matchActions("break").map((a) => a.id)).toEqual(["break-and-fix"]);
    expect(matchActions("access").map((a) => a.id)).toEqual(["accessible"]);
    expect(matchActions("pilot").map((a) => a.id)).toEqual(["variants", "responsive", "break-and-fix", "accessible", "name", "find"]);
    expect(matchActions("pilot", { component: true }).map((a) => a.id)).toEqual(["props", "variants", "responsive", "break-and-fix", "accessible", "name", "find"]);
    expect(matchActions("container")).toEqual([]);
    // pilot-name-elements, by its words or a design tool's (`layers`); not on the page itself (the whole app).
    expect(matchActions("name").map((a) => a.id)).toEqual(["name"]);
    expect(matchActions("layers").map((a) => a.id)).toEqual(["name"]);
    expect(matchActions("", { page: true }).map((a) => a.id)).toEqual(["variants", "responsive", "break-and-fix", "accessible", "find"]);
    // pilot-find-element, by its words or where people look (`where`, `select`); on the page too.
    expect(matchActions("find").map((a) => a.id)).toEqual(["find"]);
    expect(matchActions("where").map((a) => a.id)).toEqual(["find"]);
    expect(actionName("find")).toBe("pilot-find-element");
    expect(actionName("name")).toBe("pilot-name-elements");
    expect(actionName("responsive")).toBe("pilot-make-responsive");
    expect(actionName("accessible")).toBe("pilot-make-accessible");
  });

  it("the agent's skills: by name or a word of it, those that start with it first; not by description", () => {
    const skills = [{ name: "better-ui", description: "Polishes surfaces" }, { name: "build-design" }, { name: "variant", description: "Builds UI variants" }];
    expect(matchSkills(skills, "").map((s) => s.name)).toEqual(["better-ui", "build-design", "variant"]);
    expect(matchSkills(skills, "ui").map((s) => s.name)).toEqual(["better-ui", "build-design"]);
    expect(matchSkills(skills, "b").map((s) => s.name)).toEqual(["better-ui", "build-design"]);
    expect(matchSkills(skills, "ant").map((s) => s.name)).toEqual(["variant"]);
    expect(matchSkills(skills, "polish")).toEqual([]);
  });
});
