import type { VariantsReply } from "../../../bridge/session.ts";
import { compareProblems, variantLetter } from "../../../edits/variants.ts";

interface VariantListProps {
  reply: VariantsReply;
  /** The version the page shows (null: the original). */
  on: number | null;
  /** Show a version on the page (null: the original). */
  onShow(index: number | null): void;
  /** Open the side-by-side strip (VariantCompare). */
  onCompare?(): void;
}

export { variantLetter };

/**
 * What Pilot's checks say of the original (`index` null) or a version, in a few words, and the problems behind
 * them (a tooltip): a version against the original, what it adds and fixes. Null while Pilot is checking.
 */
export function checkLine(reply: VariantsReply, index: number | null): { text: string; detail?: string } | null {
  const checks = reply.checks ?? {};
  const key = index === null ? "original" : String(index);
  if (!(key in checks)) return null;
  const problems = checks[key];
  if (!problems) return { text: "Pilot couldn't check it" };
  const list = (ps: Array<{ text: string }>) => ps.map((p) => `• ${p.text}`).join("\n");
  const original = checks.original;
  if (index === null || !original) {
    if (!problems.length) return { text: "No problems found" };
    return { text: `${problems.length} ${problems.length === 1 ? "problem" : "problems"}`, detail: list(problems) };
  }
  const { adds, fixes } = compareProblems(original, problems);
  if (!adds.length && !fixes.length) return { text: "Same as the original" };
  const parts = [fixes.length ? `Fixes ${fixes.length}` : "", adds.length ? `adds ${adds.length}` : ""].filter(Boolean).join(", ");
  const detail = [fixes.length ? `Fixes:\n${list(fixes)}` : "", adds.length ? `Adds:\n${list(adds)}` : ""].filter(Boolean).join("\n");
  return { text: parts.charAt(0).toUpperCase() + parts.slice(1), detail };
}

/**
 * A version's values that aren't the project's design system (VariantsReply.offSystem), in a few words, and which
 * (a tooltip). Asked to stay in the system, they're off it; stretching or exploring, they're new (what was asked for,
 * said as a fact). Null when it has none, or for the original.
 */
export function systemLine(reply: VariantsReply, index: number | null): { text: string; detail: string } | null {
  const off = index === null ? undefined : reply.offSystem?.[String(index)];
  if (!off?.length) return null;
  const values = `${off.length} ${off.length === 1 ? "value" : "values"}`;
  const text = (reply.level ?? "stretch") === "system" ? `${values} off the design system` : `${off.length} new ${off.length === 1 ? "value" : "values"}`;
  return { text, detail: off.map((l) => `• ${l.replaceAll("`", "")}`).join("\n") };
}

/**
 * A version's typefaces that don't show (VariantsReply.fonts), in a few words: one Google Fonts doesn't have (the
 * agent named one that isn't there), or one Pilot couldn't load (offline, the page's security policy). Null when
 * they all show.
 */
export function fontLine(reply: VariantsReply, index: number | null): string | null {
  const problems = index === null ? undefined : reply.fonts?.[String(index)];
  if (!problems?.length) return null;
  const names = (why: "missing" | "failed") => problems.filter((p) => p.why === why).map((p) => p.family);
  const list = (fs: string[]) => (fs.length > 1 ? `${fs.slice(0, -1).join(", ")} and ${fs.at(-1)}` : fs[0]);
  const missing = names("missing");
  const failed = names("failed");
  return [
    missing.length ? `${list(missing)} ${missing.length === 1 ? "isn't" : "aren't"} on Google Fonts` : "",
    failed.length ? `couldn't load ${list(failed)}` : "",
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/^./, (c) => c.toUpperCase());
}

/**
 * A `variants` job's versions, under the agent's reply (pilot-variants): the original, then each version, by its
 * letter and name; clicking one shows it on the page and the one shown is marked. It goes to the agent as the
 * designer's edits do (the reply box's send, with its changes chip; or Send), never from here.
 * Under each, what Pilot's checks found (the original's, then each version's against it). A plain look, for the
 * owner to design.
 */
export function VariantList({ reply, on, onShow, onCompare }: VariantListProps) {
  if (reply.used !== undefined) {
    const used = reply.list[reply.used];
    return <p class="variant-used">Sent {used ? `${variantLetter(reply.used)} · ${used.name}` : "it"} as edits.</p>;
  }
  const row = (index: number | null) => {
    const variant = index === null ? null : reply.list[index];
    const check = checkLine(reply, index);
    const system = systemLine(reply, index);
    const font = fontLine(reply, index);
    const skipped = index === null ? 0 : (reply.skipped?.[index] ?? 0);
    const shown = on === index;
    return (
      <li key={index ?? "original"} class="variant" data-on={shown || undefined}>
        <button type="button" class="variant-show" aria-pressed={shown} onMouseDown={(e) => e.preventDefault()} onClick={() => onShow(index)}>
          <span class="variant-letter">{index === null ? "—" : variantLetter(index)}</span>
          <span class="variant-text">
            <span class="variant-name">{variant ? variant.name : "Original"}</span>
            {variant?.description ? <span class="variant-description">{variant.description}</span> : null}
            <span class="variant-check" title={check?.detail}>
              {check ? check.text : "Pilot is checking it…"}
              {skipped ? ` · ${skipped} ${skipped === 1 ? "change" : "changes"} not shown` : ""}
            </span>
            {system ? (
              <span class="variant-check" title={system.detail}>
                {system.text}
              </span>
            ) : null}
            {font ? <span class="variant-check">{font}</span> : null}
          </span>
        </button>
      </li>
    );
  };
  return (
    <>
      <ul class="variant-list" aria-label="Versions">
        {row(null)}
        {reply.list.map((_, i) => row(i))}
      </ul>
      {onCompare ? (
        <div class="choices">
          <button type="button" class="choice" data-secondary onMouseDown={(e) => e.preventDefault()} onClick={onCompare}>
            Compare side by side
          </button>
        </div>
      ) : null}
    </>
  );
}
