// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followLead, LEAD_FREE, readSite, setSite, writeSite } from "./site.ts";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  setSite(undefined);
  vi.restoreAllMocks();
  vi.useRealTimers();
});
/** What another tab wrote, as the browser tells this one. */
const elsewhere = (value: string | null) => {
  writeSite("lead", value);
  window.dispatchEvent(new StorageEvent("storage", { key: "pilot:site:lead" }));
};

describe("what's kept for the site", () => {
  it("each project has its own, on the same address", () => {
    setSite("shop");
    writeSite("edits", "a");
    setSite("blog");
    expect(readSite("edits")).toBeNull();
    setSite("shop");
    expect(readSite("edits")).toBe("a");
  });

  it("takes what the tab kept before, once", () => {
    sessionStorage.setItem("pilot:edits", "old");
    expect(readSite("edits")).toBe("old");
    writeSite("edits", "new");
    expect(sessionStorage.getItem("pilot:edits")).toBeNull();
    expect(readSite("edits")).toBe("new");
  });

  it("the site's storage full: the tab's, never an older value", () => {
    writeSite("edits", "old");
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    writeSite("edits", "new");
    expect(readSite("edits")).toBe("new");
  });
});

describe("the tab that acts", () => {
  it("is the one used last, and takes over from one that's closed", () => {
    const lead = followLead();
    const on = { take: vi.fn(), lose: vi.fn() };
    const stop = lead.start(on);
    expect(lead.mine).toBe(true);
    elsewhere("other");
    expect(lead.mine).toBe(false);
    expect(on.lose).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("pointerdown"));
    expect(lead.mine).toBe(true);
    expect(on.take).toHaveBeenCalledTimes(1);
    // Another is used, then reloaded: it's back before this one takes it.
    elsewhere("other");
    elsewhere(null);
    vi.advanceTimersByTime(LEAD_FREE / 2);
    elsewhere("other");
    vi.advanceTimersByTime(LEAD_FREE * 2);
    expect(lead.mine).toBe(false);
    // Closed: this one takes it.
    elsewhere(null);
    vi.advanceTimersByTime(LEAD_FREE);
    expect(lead.mine).toBe(true);
    stop();
    expect(readSite("lead")).toBeNull();
  });
});
