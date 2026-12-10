// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { commitTyped } from "./commitTyped.ts";

const root = document.createElement("div");
const field = () => {
  const wrap = document.createElement("span");
  wrap.className = "input-wrap scrub-field";
  const input = document.createElement("input");
  input.className = "property-input-text field-box";
  const handle = document.createElement("span");
  handle.className = "scrub-handle";
  wrap.append(input, handle);
  root.append(wrap);
  return { input, handle };
};
afterEach(() => {
  (document.activeElement as HTMLElement | null)?.blur();
  root.replaceChildren();
  root.remove();
});

describe("commitTyped", () => {
  it("a drag on another field's wheel leaves the field being edited, so what was typed in it applies", () => {
    document.body.append(root);
    const spread = field();
    const blur = field();
    let left = 0;
    spread.input.addEventListener("blur", () => left++);
    spread.input.focus();
    commitTyped(blur.handle);
    expect(left).toBe(1);
    expect(document.activeElement).not.toBe(spread.input);
  });

  it("not on the field's own wheel (it commits itself, keeping the caret), nor for other focused things", () => {
    document.body.append(root);
    const spread = field();
    spread.input.focus();
    commitTyped(spread.handle);
    expect(document.activeElement).toBe(spread.input);
    const comment = document.createElement("textarea");
    root.append(comment);
    comment.focus();
    commitTyped(spread.handle);
    expect(document.activeElement).toBe(comment);
  });
});
