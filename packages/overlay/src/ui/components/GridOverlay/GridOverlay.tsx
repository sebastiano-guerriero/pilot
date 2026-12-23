import { anchorAt } from "../../../dom/anchor.ts";
import { type GridLine, drawnLines, measureGrid, numbersFit } from "../../../dom/gridLines.ts";
import { isZoomed, zoomOf } from "../../../dom/zoom.ts";
import { holesClip, useDotHoles } from "../../dotHoles.ts";
import { px } from "../../px.ts";
import { useMeasured } from "../../useMeasured.ts";
import { PageAnchor } from "../PageAnchor/PageAnchor.tsx";

interface GridOverlayProps {
  element: Element;
  /**
   * Which part to draw. They're separate layers so the App can stack them:
   * lines under the selection highlight and the gap stripes, numbers above
   * everything (so the outline and corner dots never cover them).
   */
  part: "lines" | "numbers";
  /**
   * When the element isn't a grid itself, draw its parent's grid, if the
   * parent is one: a selected grid item shows the lines it's placed on (for
   * col-span, col-start…). Its own grid wins when it's both.
   */
  orParent?: boolean;
}

/**
 * For a grid container: its grid lines, and (when selected) their numbers,
 * like CSS numbers them (1 at the start edge). Hovering a grid shows just the
 * lines. Columns are numbered below the content box, rows to its left.
 * Lines run across the tracks, not the whole content box: where the tracks
 * don't fill it, the lines stop with the grid. Between tracks with a gap, both
 * edges of the gap are drawn and the number sits in the middle. Lines on the element's outline (no padding or border)
 * aren't drawn: they'd only double it. Their numbers stay. While the gap field
 * is hovered or focused, BoxAreas also stripes the gaps, along with the lines.
 * With `orParent`, a grid item shows its parent's grid instead, with the
 * parent's border box dashed too (it has no selection outline). Nothing is
 * drawn for other elements. Tracks too small on the screen for their numbers
 * (numbersFit) have none, until zoomed in. Re-measured every frame;
 * purely visual, never receives events.
 */
export function GridOverlay({ element, part, orParent }: GridOverlayProps) {
  const lines = part === "lines";
  // With the scroll it was measured at: drawn in the page (PageAnchor), as far
  // as the grid's box and its numbers (half outside it) reach.
  const holes = useDotHoles();
  const measured = useMeasured(element, (el) => {
    const own = measureGrid(el);
    const found = own ? { grid: own, parent: false, of: el } : orParent && el.parentElement ? { grid: measureGrid(el.parentElement), parent: true, of: el.parentElement } : null;
    if (!found?.grid) return null;
    const { box } = found.grid;
    // Pinch-zoomed: drawn on the screen (dom/zoom.ts), so with the zoom, to follow a pinch or a pan.
    const zoom = zoomOf();
    return { grid: found.grid, parent: found.parent, at: isZoomed(zoom) ? null : anchorAt(found.of, { bottom: box.top + box.height }), zoom };
  });
  if (!measured) return null;
  const { grid, parent, at, zoom } = measured;
  const { content } = grid;
  const numbers = part === "numbers" && numbersFit(grid, zoom.scale);
  // The grid's page px on the screen: a point across (x), down (y), a length. As measured, at 100%.
  const x = (v: number) => (v - zoom.x) * zoom.scale;
  const y = (v: number) => (v - zoom.y) * zoom.scale;
  const len = (v: number) => v * zoom.scale;
  const onScreen = (b: { left: number; top: number; width: number; height: number }) => ({ left: x(b.left), top: y(b.top), width: len(b.width), height: len(b.height) });
  // Around the selection's dots (dotHoles.ts).
  const clipped = (box: { left: number; top: number; width: number; height: number }) => {
    const clip = holesClip(holes, box, at);
    return clip ? { clipPath: clip } : {};
  };
  const edge = (line: GridLine, lines: GridLine[]) =>
    line.number === 1 ? "start" : line.number === lines.length ? "end" : undefined;
  return (
    <PageAnchor at={at}>
      <div class="grid-overlay" aria-hidden="true">
        {/* A selected grid's outer lines are its selection outline. The parent
            grid of a selected item has no outline, so its border box is drawn
            dashed like the lines: the outer lines aren't missing. */}
        {lines && parent && (
          <div
            class="frame"
            style={{
              left: px(x(grid.box.left)),
              top: px(y(grid.box.top)),
              width: px(len(grid.box.width)),
              height: px(len(grid.box.height)),
              ...clipped(onScreen(grid.box)),
            }}
          />
        )}
        {lines &&
          drawnLines(grid).map((line) => (
            <div
              key={`${line.axis}${line.number}-${line.at}`}
              class="line"
              data-axis={line.axis}
              style={
                line.axis === "column"
                  ? { left: px(x(line.at)), top: px(y(line.from)), height: px(len(line.to - line.from)), ...clipped(onScreen({ left: line.at, top: line.from, width: 0, height: line.to - line.from })) }
                  : { top: px(y(line.at)), left: px(x(line.from)), width: px(len(line.to - line.from)), ...clipped(onScreen({ left: line.from, top: line.at, width: line.to - line.from, height: 0 })) }
              }
            />
          ))}
        {numbers &&
          grid.columns.map((line) => (
            <span
              key={`cn${line.number}`}
              class="number"
              data-axis="column"
              data-edge={edge(line, grid.columns)}
              style={{ left: px(x((line.start + line.end) / 2)), top: px(y(content.top + content.height)) }}
            >
              {line.number}
            </span>
          ))}
        {numbers &&
          grid.rows.map((line) => (
            <span
              key={`rn${line.number}`}
              class="number"
              data-axis="row"
              data-edge={edge(line, grid.rows)}
              style={{ top: px(y((line.start + line.end) / 2)), left: px(x(content.left)) }}
            >
              {line.number}
            </span>
          ))}
      </div>
    </PageAnchor>
  );
}
