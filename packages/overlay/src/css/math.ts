/**
 * Math typed in a field, worked out to one value (the owner's ask, 2026-12-10): a field holding `400px`, `+ 80`
 * typed after it, commits `480px`. The designer edits the number they see with arithmetic, as in a design tool.
 *
 * - `+ - * /` and parentheses, the usual precedence (`*` and `/` first).
 * - A number without a unit takes the unit of what it's added to or taken from (`400px + 80` → `480px`,
 *   `100% - 20` → `80%`), and scales it when it multiplies or divides (`400px * 2` → `800px`, `400px / 2` → `200px`).
 *   All unitless, the result is too (`1.5 + 0.25` → `1.75`, a line-height or an opacity).
 * - Two different units (`100% - 20px`), a unit times a unit, or a division by a length or by zero don't come to one
 *   value: null, and the field goes on as before (CSS math, `calc(100% - 20px)`, where the property takes it).
 * - A `-` with a space before it and none after starts a negative number, as in CSS (`10px -5px` is two values, not a
 *   subtraction): not one expression, null. `400px-80` and `400px - 80` subtract.
 * - Nothing to work out (no operator: `400px`, `-5`, `(4px)`), anything that isn't a number (`var(--a) + 4px`,
 *   `auto`): null, the text left as typed.
 * - The result is rounded to 3 decimals (`400px / 3` → `133.333px`; float noise gone, `0.1 + 0.2` → `0.3`).
 */

interface Quantity {
  n: number;
  /** Lowercase (`px`, `%`, `ms`, `deg`), or "" for a plain number. */
  unit: string;
}

const NUMBER = /^(\d*\.?\d+)([a-z]+|%)?/i;

/** The value `text` works out to (`480px`), or null when it isn't math that comes to one value. */
export function evaluateMath(text: string): string | null {
  const tokens = tokenize(text.trim());
  if (!tokens || !tokens.some((t) => t.type === "op" && t.binary)) return null;
  const parser = new Parser(tokens);
  const result = parser.expression();
  if (!result || !parser.done()) return null;
  if (!Number.isFinite(result.n)) return null;
  return format(result);
}

type Lexed =
  | { type: "number"; value: Quantity }
  | { type: "op"; op: "+" | "-" | "*" | "/"; binary: boolean }
  | { type: "paren"; open: boolean };

/**
 * The text as numbers, operators and parentheses; null at anything else. Whether a `+`/`-` is binary depends on what
 * comes before it (an operand: a number or `)`), and for `-` on the spaces around it (CSS's rule: ` -5px` is a number).
 */
function tokenize(text: string): Lexed[] | null {
  const out: Lexed[] = [];
  let i = 0;
  const afterOperand = () => {
    const last = out.at(-1);
    return !!last && (last.type === "number" || (last.type === "paren" && !last.open));
  };
  while (i < text.length) {
    const ch = text[i] as string;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      out.push({ type: "paren", open: ch === "(" });
      i++;
      continue;
    }
    if (ch === "*" || ch === "/") {
      out.push({ type: "op", op: ch, binary: true });
      i++;
      continue;
    }
    if (ch === "+" || ch === "-") {
      const spaceBefore = i > 0 && /\s/.test(text[i - 1] as string);
      const spaceAfter = i + 1 < text.length && /\s/.test(text[i + 1] as string);
      // After an operand, adding or taking away (`+5` too: there's no other meaning a field could want); else a sign.
      const binary = afterOperand();
      // ` -5px` after a value: a second value, negative (CSS), not a subtraction.
      if (binary && ch === "-" && spaceBefore && !spaceAfter) return null;
      out.push({ type: "op", op: ch, binary });
      i++;
      continue;
    }
    const m = NUMBER.exec(text.slice(i));
    if (!m) return null;
    // A number right after a number or `)` (`4px 2px`, `(1)2`): not one expression.
    if (afterOperand()) return null;
    out.push({ type: "number", value: { n: Number(m[1]), unit: (m[2] ?? "").toLowerCase() } });
    i += m[0].length;
  }
  return out;
}

/** Recursive descent: expression = term (± term)*, term = factor (×÷ factor)*, factor = ±factor | number | (expression). */
class Parser {
  private i = 0;
  constructor(private readonly tokens: Lexed[]) {}

  done(): boolean {
    return this.i === this.tokens.length;
  }

  private peek(): Lexed | undefined {
    return this.tokens[this.i];
  }

  expression(): Quantity | null {
    let left = this.term();
    while (left) {
      const t = this.peek();
      if (!t || t.type !== "op" || !t.binary || (t.op !== "+" && t.op !== "-")) break;
      this.i++;
      const right = this.term();
      if (!right) return null;
      left = add(left, right, t.op === "-" ? -1 : 1);
    }
    return left;
  }

  private term(): Quantity | null {
    let left = this.factor();
    while (left) {
      const t = this.peek();
      if (!t || t.type !== "op" || (t.op !== "*" && t.op !== "/")) break;
      this.i++;
      const right = this.factor();
      if (!right) return null;
      left = t.op === "*" ? multiply(left, right) : divide(left, right);
    }
    return left;
  }

  private factor(): Quantity | null {
    const t = this.peek();
    if (!t) return null;
    if (t.type === "op" && !t.binary && (t.op === "+" || t.op === "-")) {
      this.i++;
      const inner = this.factor();
      return inner && (t.op === "-" ? { n: -inner.n, unit: inner.unit } : inner);
    }
    if (t.type === "number") {
      this.i++;
      return t.value;
    }
    if (t.type === "paren" && t.open) {
      this.i++;
      const inner = this.expression();
      const close = this.peek();
      if (!inner || !close || close.type !== "paren" || close.open) return null;
      this.i++;
      return inner;
    }
    return null;
  }
}

/** `a ± b`: a plain number takes the other's unit; two different units don't add up to one value. */
function add(a: Quantity, b: Quantity, sign: 1 | -1): Quantity | null {
  if (a.unit && b.unit && a.unit !== b.unit) return null;
  return { n: a.n + sign * b.n, unit: a.unit || b.unit };
}

/** `a × b`: one of them a plain number (a factor); a unit times a unit isn't a value a field takes. */
function multiply(a: Quantity, b: Quantity): Quantity | null {
  if (a.unit && b.unit) return null;
  return { n: a.n * b.n, unit: a.unit || b.unit };
}

/** `a ÷ b`: by a plain number, not zero. */
function divide(a: Quantity, b: Quantity): Quantity | null {
  if (b.unit || b.n === 0) return null;
  return { n: a.n / b.n, unit: a.unit };
}

function format({ n, unit }: Quantity): string {
  const rounded = Math.round(n * 1000) / 1000;
  return `${Object.is(rounded, -0) ? 0 : rounded}${unit}`;
}
