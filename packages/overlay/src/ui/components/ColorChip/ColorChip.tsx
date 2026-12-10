import { useEffect, useRef, useState } from "preact/hooks";
import { colorText, joinColor, splitColor } from "../../../css/colors.ts";
import { allTokens, type Token } from "../../../dom/tokens.ts";
import { ColorPicker, pickerPlace } from "../ColorPicker/ColorPicker.tsx";
import { Icon } from "../Icon/Icon.tsx";
import { soleVariable } from "../PropertyInputText/PropertyInputText.tsx";
import { TokenMenu } from "../TokenMenu/TokenMenu.tsx";
import { matchTokens, tokensFor } from "../TokenMenu/tokens.ts";
import { Tooltip } from "../Tooltip/Tooltip.tsx";

interface ColorChipProps {
  /** The color as written (`#000000`, `var(--brand)`, `#00000080`). */
  color: string;
  /** What the swatch draws: the color with its variables resolved (shownColor). */
  shown: string;
  /** What it computes to on the element, for the picker (its variables, currentcolor). */
  computed: string;
  /** Accessible name, e.g. "stop 1 color". */
  label: string;
  /** The property its color variables are for (`color`): the chip's variables button and its picker's value field. */
  property: string;
  /** A color picked: as one undo step per `gesture` (a drag in the picker). */
  onPick(color: string, gesture?: object): void;
  /** A picker drag back where it started: the earlier value, not a fake edit. */
  onRevert(gesture: object): void;
  /** × takes it off. */
  onRemove(): void;
  /** No × (a gradient keeps two stops): hidden, not dimmed (the owner's call), the value taking its room. */
  noRemove?: boolean;
  /** The ×'s accessible name, e.g. "Remove color stop 1". */
  removeLabel: string;
}

/** The color as the chip writes it: a hex in capitals without its #, a variable by its name, anything else as it is (colorText). */
export function chipText(color: string): string {
  return colorText(splitColor(color).color);
}

/**
 * A color you pick, not type (the owner's design, 2026-12-02: a gradient's stops): a chip in the field's box,
 * LayerList's, with the color's swatch over the checkerboard and its value (a hex without its #, a variable by
 * its name), and × to take it off, as a layer's. Clicking it opens the color picker beside the panel (the
 * opacity is set there); clicked again, it closes. Hovered, its whole value in a tooltip (the chip cuts it),
 * the opacity dimmed after it below 100%. A variables button before the × (a field's, PropertyInputText's: showing
 * while the chip is hovered) lists the page's color variables (TokenMenu): picked, the color is `var(--name)`, its
 * opacity kept; ↑/↓, Enter and Esc work the list from the button.
 */
export function ColorChip({ color, shown, computed, label, property, onPick, onRevert, onRemove, noRemove = false, removeLabel }: ColorChipProps) {
  const [picking, setPicking] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const parts = splitColor(color);
  const opacity = parts.opacity !== null && parts.opacity < 100 ? `${parts.opacity}%` : undefined;

  // The variables list: the page's tokens read when it opens; the row highlighted (-1 none), the chip's variable at first.
  const tokens = tokensFor(property);
  const box = useRef<HTMLDivElement>(null);
  const [offered, setOffered] = useState<Token[] | null>(null);
  const [any, setAny] = useState(false);
  const [active, setActive] = useState(-1);
  const current = soleVariable(parts.color) ?? undefined;
  const openMenu = () => {
    if (!tokens) return;
    const all = allTokens();
    const list = matchTokens(all, tokens.kinds, "", tokens.property);
    setPicking(false);
    setAny(all.some((t) => tokens.kinds.includes(t.kind)));
    setActive(current ? list.findIndex((t) => t.name === current) : -1);
    setOffered(list);
  };
  const closeMenu = () => setOffered(null);
  const pickToken = (token: Token) => {
    closeMenu();
    if (token.name !== current) onPick(joinColor(`var(${token.name})`, parts.opacity));
  };
  // A click outside the chip and its list closes the list (in the page or in Pilot's own UI).
  useEffect(() => {
    if (!offered) return;
    const root = box.current?.getRootNode();
    const onDown = (e: Event) => {
      const path = e.composedPath();
      if (path.some((el) => el instanceof Element && (el === box.current || el.classList.contains("token-menu")))) return;
      closeMenu();
    };
    document.addEventListener("pointerdown", onDown, true);
    if (root instanceof ShadowRoot) root.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      if (root instanceof ShadowRoot) root.removeEventListener("pointerdown", onDown, true);
    };
  }, [!!offered]);
  const onMenuKey = (e: KeyboardEvent) => {
    if (!offered) return;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && offered.length) {
      e.preventDefault();
      const down = e.key === "ArrowDown";
      setActive((i) => (i < 0 ? (down ? 0 : offered.length - 1) : (i + (down ? 1 : -1) + offered.length) % offered.length));
    } else if (e.key === "Enter" && offered[active]) {
      e.preventDefault();
      pickToken(offered[active] as Token);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
    }
  };

  return (
    <div class="color-chip field-box" ref={box} data-no-remove={noRemove ? "" : undefined} data-open={picking || offered ? "" : undefined} data-tokens-open={offered ? "" : undefined}>
      <Tooltip text={picking ? "" : colorText(parts.color, { hash: true })} aside={opacity} block>
        <button
          type="button"
          class="color-chip-open"
          ref={ref}
          aria-label={label}
          aria-expanded={picking}
          // Keep focus where it is while clicking.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            closeMenu();
            setPicking(!picking);
          }}
        >
          <span class="color-chip-swatch color-preview" style={{ "--_color": shown || "transparent" }} />
          <span class="color-chip-text">{chipText(color)}</span>
        </button>
      </Tooltip>
      {tokens && (
        <button
          type="button"
          class="color-chip-token"
          aria-label={`Variables for ${label}`}
          aria-expanded={!!offered}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (offered ? closeMenu() : openMenu())}
          onKeyDown={onMenuKey}
        >
          <Icon name="variable" />
        </button>
      )}
      {!noRemove && (
        <button type="button" class="color-chip-remove" aria-label={removeLabel} onClick={onRemove}>
          <Icon name="close-small" />
        </button>
      )}
      {offered && box.current && (
        <TokenMenu
          tokens={offered}
          any={any}
          active={active}
          current={current}
          anchor={box.current.getBoundingClientRect()}
          onActive={setActive}
          onPick={pickToken}
          onClose={closeMenu}
        />
      )}
      {picking && (
        <ColorPicker
          property={property}
          color={parts.color}
          computed={computed || shown}
          opacity={parts.opacity}
          onPick={(next, o, gesture) => onPick(joinColor(next, o), gesture)}
          onRevert={onRevert}
          onClose={() => setPicking(false)}
          trigger={() => ref.current}
          {...pickerPlace(() => ref.current)}
        />
      )}
    </div>
  );
}
