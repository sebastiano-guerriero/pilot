import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { VariantsReply } from "../../../bridge/session.ts";
import { px } from "../../px.ts";
import { checkLine, fontLine, systemLine, variantLetter } from "../VariantList/VariantList.tsx";

interface VariantCompareProps {
  reply: VariantsReply;
  /** The page as it would be with the original (index null) and each version (PilotSession.variantCopies). */
  copies: Array<{ index: number | null; html: string | null }>;
  /** The version the page shows (null: the original). */
  on: number | null;
  /** The designer's width: one of the strip's widths. */
  designerWidth: number;
  onShow(index: number | null): void;
  onClose(): void;
}

/** The widths the strip shows the copies at: a phone, the designer's, a wide desktop. */
export function compareWidths(designerWidth: number): Array<{ label: string; width: number }> {
  const yours = Math.round(designerWidth);
  const widths = [
    { label: "Phone", width: 375 },
    { label: "Yours", width: yours },
    { label: "Desktop", width: 1440 },
  ];
  return widths.filter((w, i) => widths.findIndex((o) => o.width === w.width) === i);
}

/** Room around the element in each copy, in the copy's px. */
const MARGIN = 24;

/**
 * pilot-variants side by side: the original and each version as live copies of the page (no scripts: the copies
 * Pilot checks, PilotSession.variantCopies), each cropped to the element and scaled to its column, at a phone width,
 * the designer's, or a wide desktop. Clicking a column shows that version on the page. A plain look, for the owner to
 * design.
 */
export function VariantCompare({ reply, copies, on, designerWidth, onShow, onClose }: VariantCompareProps) {
  const widths = compareWidths(designerWidth);
  const [width, setWidth] = useState(widths.find((w) => w.label === "Yours")?.width ?? designerWidth);
  const panelWidth = Math.min(innerWidth - 32, 1200);
  const columnWidth = Math.floor((panelWidth - 32 - (copies.length - 1) * 12) / copies.length);
  const selector = reply.targets[0]?.selector ?? "";
  return (
    <div class="variant-compare" role="dialog" aria-label="Compare versions" style={{ width: px(panelWidth) }}>
      <div class="compare-header">
        <span class="compare-title">Compare</span>
        <div class="compare-widths" role="group" aria-label="Width">
          {widths.map((w) => (
            <button key={w.label} type="button" class="compare-width" aria-pressed={w.width === width} onClick={() => setWidth(w.width)}>
              {w.label} <span class="compare-px">{w.width}</span>
            </button>
          ))}
        </div>
        <button type="button" class="compare-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div class="compare-columns">
        {copies.map(({ index, html }) => {
          const variant = index === null ? null : reply.list[index];
          const check = checkLine(reply, index);
          const system = systemLine(reply, index);
          const font = fontLine(reply, index);
          return (
            <button
              key={index ?? "original"}
              type="button"
              class="compare-column"
              aria-pressed={on === index}
              style={{ width: px(columnWidth) }}
              onClick={() => onShow(index)}
            >
              <span class="compare-name">
                <span class="variant-letter">{index === null ? "—" : variantLetter(index)}</span>
                {variant ? variant.name : "Original"}
              </span>
              {html ? <CopyFrame html={html} selector={selector} width={width} columnWidth={columnWidth} /> : <span class="compare-missing">Pilot couldn't copy the page</span>}
              <span class="compare-check" title={check?.detail}>
                {check ? check.text : "Pilot is checking it…"}
              </span>
              {system ? (
                <span class="compare-check" title={system.detail}>
                  {system.text}
                </span>
              ) : null}
              {font ? <span class="compare-check">{font}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * One copy: the page laid out `width` wide in a frame with scripts off, the element found by `selector`, and the frame
 * moved and scaled so only the element (with a margin) shows, fitting `columnWidth`.
 */
function CopyFrame({ html, selector, width, columnWidth }: { html: string; selector: string; width: number; columnWidth: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number; height: number } | null>(null);
  const [missing, setMissing] = useState(false);
  const measure = () => {
    const doc = frame.current?.contentDocument;
    const el = doc?.querySelector(selector);
    if (!doc || !el) return setMissing(!!doc?.body);
    const r = el.getBoundingClientRect();
    setMissing(false);
    setBox({
      x: Math.max(0, r.left - MARGIN),
      y: Math.max(0, r.top - MARGIN),
      w: Math.min(width, r.width + 2 * MARGIN),
      h: r.height + 2 * MARGIN,
      height: Math.max(r.bottom + MARGIN, 400),
    });
  };
  // A new width: laid out again, then measured (twice: the frame's height can move what's in it).
  useLayoutEffect(() => {
    if (!frame.current?.contentDocument?.body) return;
    measure();
    const id = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(id);
  }, [width]);
  useEffect(() => setBox(null), [html]);
  const scale = box ? Math.min(1, columnWidth / box.w) : columnWidth / width;
  return (
    <span class="compare-frame" style={box ? { width: px(box.w * scale), height: px(box.h * scale) } : { width: px(columnWidth), height: px(160) }}>
      <iframe
        ref={frame}
        srcDoc={html}
        sandbox="allow-same-origin"
        tabIndex={-1}
        aria-hidden="true"
        onLoad={() => {
          measure();
          requestAnimationFrame(measure);
        }}
        style={{
          width: px(width),
          height: px(box?.height ?? 800),
          transform: box ? `scale(${scale}) translate(${-box.x}px, ${-box.y}px)` : `scale(${scale})`,
          visibility: box ? "visible" : "hidden",
        }}
      />
      {missing ? <span class="compare-missing">Not on the page at this width</span> : null}
    </span>
  );
}
