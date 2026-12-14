import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useCloseOnScroll } from "../../useCloseOnScroll.ts";
import type { Token } from "../../../dom/tokens.ts";
import { scrollWithin } from "../../../dom/reveal.ts";
import { px } from "../../px.ts";
import { Icon } from "../Icon/Icon.tsx";
import { ScrollThumb } from "../ScrollThumb/ScrollThumb.tsx";
import { shownValue } from "./tokens.ts";
import { toScreen, windowBox, zoomOf } from "../../../dom/zoom.ts";

interface TokenMenuProps {
  /** The tokens to offer, in order (see matchTokens). */
  tokens: Token[];
  /** Whether the page has any for this field: no match then says so differently. */
  any: boolean;
  /** The highlighted row (-1: none). */
  active: number;
  /** The variable the field holds (its name): checked, as a select's value. */
  current?: string;
  /** A url field's images (see PropertyInputText's `images`): each row the image itself, its url, its file on hover. */
  images?: boolean;
  /** Images not shown until something's typed (see PropertyInputText's FIRST_IMAGES): said under the rows. */
  more?: number;
  /** The field's box (viewport px): the list opens under it, or over it with no room below. */
  anchor: DOMRect;
  onActive(index: number): void;
  onPick(token: Token): void;
  /** Anything else scrolled: it closes (useCloseOnScroll). */
  onClose(): void;
}

/** Space between the field and the list, and the closest the list gets to the window's edges. */
const GAP = 4;
const EDGE = 8;
/** The list's padding: it sits this much left of the field, so its rows line up with the field's edges. */
const PADDING = 4;
/** The checkmark's column and the gap after it (TokenMenu.css), when there's one: the list sits that much further left, so the names still line up with the field's text. */
const CHECK = 16;

/**
 * A field's variables: the page's tokens that fit it, under the field, for
 * `--` typed in it or its variable button (see PropertyInputText). A row a
 * token: a color's swatch, its name, its value dimmed. The select's menu
 * look (PropertySelect); placeholder, pending the design. Picking never
 * takes focus from the field.
 */
export function TokenMenu({ tokens, any, active, current, images = false, more = 0, anchor, onActive, onPick, onClose }: TokenMenuProps) {
  // A checkmark column only when the field holds one of them, as a select's.
  const checks = !!current && tokens.some((t) => t.name === current);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useCloseOnScroll(ref, true, onClose);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0;
    if (h !== height) setHeight(h);
  });
  useEffect(() => {
    scrollWithin(listRef.current, listRef.current?.querySelector(`[data-index="${active}"]`));
  }, [active]);
  // On the screen, in its px (the window's at 100%: dom/zoom.ts); `anchor` as getBoundingClientRect measures it.
  const zoom = zoomOf();
  const at = toScreen(anchor, zoom);
  const screen = windowBox(zoom);
  const below = at.bottom + GAP + height <= screen.height - EDGE;
  const top = below ? at.bottom + GAP : Math.max(EDGE, at.top - GAP - height);
  const left = Math.min(at.left - PADDING - (checks ? CHECK : 0), screen.width - EDGE - (ref.current?.offsetWidth ?? 0));
  return (
    // The list's box (placed, not scrolling), the rows that scroll inside it, and Pilot's scroll thumb over its edge.
    <div
      ref={ref}
      class="token-menu"
      style={{ top: px(top), left: px(Math.max(EDGE, left)), minWidth: px(at.width + 2 * PADDING + (checks ? CHECK : 0)) }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div ref={listRef} class="token-list" role="listbox" aria-label={images ? "Images" : "Variables"}>
        {tokens.length ? (
          tokens.map((token, index) => (
            <div
              key={token.name}
              class="token-option"
              role="option"
              aria-selected={index === active}
              data-index={index}
              data-active={index === active || undefined}
              data-current={token.name === current || undefined}
              onPointerMove={() => onActive(index)}
              onClick={() => onPick(token)}
            >
              {checks && <span class="token-check">{token.name === current && <Icon name="check" />}</span>}
              {token.kind === "color" && <span class="token-swatch color-preview" style={{ "--_color": token.value }} aria-hidden="true" />}
              {images && <span class="token-image" style={{ backgroundImage: `url(${JSON.stringify(token.name)})` }} aria-hidden="true" />}
              {images ? (
                // An image's url: its folder dimmed and cut from the left, so its file name always shows; the project's file on hover, else the whole url.
                <span class="token-name token-url" title={token.source?.file ?? token.name}>
                  <span class="token-folder">
                    <span>{folderOf(token.name)}</span>
                  </span>
                  <span class="token-file">
                    <span>{token.name.slice(folderOf(token.name).length)}</span>
                  </span>
                </span>
              ) : (
                // A file's token by its own name, its file on hover.
                <span class="token-name" title={token.source ? `${token.source.file}${token.source.line ? `:${token.source.line}` : ""}` : undefined}>
                  {token.source?.name ?? token.name}
                </span>
              )}
              {token.value && <span class="token-value">{shownValue(token.value, token.kind)}</span>}
            </div>
          ))
        ) : (
          <div class="token-none">
            {images ? (any ? "No image matches" : "No images on the page or in the project") : any ? "No variable matches" : "No variables for this on the page"}
          </div>
        )}
        {more > 0 && <div class="token-none">{more} more: type to search</div>}
      </div>
      <ScrollThumb target={listRef} />
    </div>
  );
}

/** A url's part before its file name (`/images/photos/` of `/images/photos/sunset.svg?v=2`), up to its last `/` before any query. */
export function folderOf(url: string): string {
  const path = url.split(/[?#]/)[0] ?? url;
  return url.slice(0, path.lastIndexOf("/") + 1);
}
