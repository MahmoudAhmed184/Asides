import { clsx, type ClassValue } from "clsx";

const OVERRIDES: Record<string, readonly string[]> = {
  p: ["px", "py", "pt", "pr", "pb", "pl", "ps", "pe"],
  px: ["pl", "pr", "ps", "pe"],
  py: ["pt", "pb"],
  m: ["mx", "my", "mt", "mr", "mb", "ml", "ms", "me"],
  mx: ["ml", "mr", "ms", "me"],
  my: ["mt", "mb"],
  inset: ["inset-x", "inset-y", "top", "right", "bottom", "left", "start", "end"],
  "inset-x": ["left", "right", "start", "end"],
  "inset-y": ["top", "bottom"],
  size: ["w", "h"],
  gap: ["gap-x", "gap-y"],
  rounded: [
    "rounded-t",
    "rounded-r",
    "rounded-b",
    "rounded-l",
    "rounded-s",
    "rounded-e",
    "rounded-tl",
    "rounded-tr",
    "rounded-br",
    "rounded-bl",
    "rounded-ss",
    "rounded-se",
    "rounded-ee",
    "rounded-es",
  ],
  "border-w": [
    "border-w-x",
    "border-w-y",
    "border-w-t",
    "border-w-r",
    "border-w-b",
    "border-w-l",
    "border-w-s",
    "border-w-e",
  ],
  "border-w-x": ["border-w-l", "border-w-r", "border-w-s", "border-w-e"],
  "border-w-y": ["border-w-t", "border-w-b"],
  "border-color": [
    "border-color-x",
    "border-color-y",
    "border-color-t",
    "border-color-r",
    "border-color-b",
    "border-color-l",
    "border-color-s",
    "border-color-e",
  ],
  overflow: ["overflow-x", "overflow-y"],
  overscroll: ["overscroll-x", "overscroll-y"],
  truncate: ["overflow", "text-overflow", "whitespace"],
  scale: ["scale-x", "scale-y"],
};

const DISPLAY_CLASSES = new Set([
  "block",
  "inline-block",
  "inline",
  "flex",
  "inline-flex",
  "grid",
  "inline-grid",
  "table",
  "inline-table",
  "table-caption",
  "table-cell",
  "table-column",
  "table-column-group",
  "table-footer-group",
  "table-header-group",
  "table-row-group",
  "table-row",
  "flow-root",
  "contents",
  "list-item",
  "hidden",
]);

const POSITION_CLASSES = new Set([
  "static",
  "fixed",
  "absolute",
  "relative",
  "sticky",
]);

const VISIBILITY_CLASSES = new Set(["visible", "invisible", "collapse"]);
const SR_CLASSES = new Set(["sr-only", "not-sr-only"]);
const TEXT_DECORATION_CLASSES = new Set([
  "underline",
  "overline",
  "line-through",
  "no-underline",
]);
const TEXT_TRANSFORM_CLASSES = new Set([
  "uppercase",
  "lowercase",
  "capitalize",
  "normal-case",
]);
const FONT_STYLE_CLASSES = new Set(["italic", "not-italic"]);
const FONT_SIZE_TOKENS = new Set([
  "xs",
  "sm",
  "base",
  "lg",
  "xl",
  "2xl",
  "3xl",
  "4xl",
  "5xl",
  "6xl",
  "7xl",
  "8xl",
  "9xl",
]);
const TEXT_ALIGN_TOKENS = new Set([
  "left",
  "center",
  "right",
  "justify",
  "start",
  "end",
]);
const TEXT_WRAP_TOKENS = new Set(["wrap", "nowrap", "balance", "pretty"]);
const TEXT_OVERFLOW_TOKENS = new Set(["ellipsis", "clip"]);
const FONT_WEIGHT_TOKENS = new Set([
  "thin",
  "extralight",
  "light",
  "normal",
  "medium",
  "semibold",
  "bold",
  "extrabold",
  "black",
]);
const BG_REPEAT_TOKENS = new Set([
  "repeat",
  "no-repeat",
  "repeat-x",
  "repeat-y",
  "repeat-round",
  "repeat-space",
]);
const BG_SIZE_TOKENS = new Set(["auto", "cover", "contain"]);
const BG_POSITION_TOKENS = new Set([
  "bottom",
  "center",
  "left",
  "left-bottom",
  "left-top",
  "right",
  "right-bottom",
  "right-top",
  "top",
]);
const BG_ATTACHMENT_TOKENS = new Set(["fixed", "local", "scroll"]);
const BORDER_STYLE_TOKENS = new Set([
  "solid",
  "dashed",
  "dotted",
  "double",
  "hidden",
  "none",
]);
const BORDER_WIDTH_TOKENS = new Set(["0", "2", "4", "8"]);
const BORDER_DIRS = new Set(["x", "y", "t", "r", "b", "l", "s", "e"]);
const RING_WIDTH_TOKENS = new Set(["0", "1", "2", "4", "8"]);
const OUTLINE_STYLE_TOKENS = new Set([
  "none",
  "hidden",
  "solid",
  "dashed",
  "dotted",
  "double",
]);
const SHADOW_SIZE_TOKENS = new Set([
  "2xs",
  "xs",
  "sm",
  "md",
  "lg",
  "xl",
  "2xl",
  "inner",
  "none",
  "card",
  "card-hover",
  "navbar",
]);
const ROUNDED_DIRS = new Set([
  "t",
  "r",
  "b",
  "l",
  "s",
  "e",
  "tl",
  "tr",
  "br",
  "bl",
  "ss",
  "se",
  "ee",
  "es",
]);
const FLEX_DIR_TOKENS = new Set(["row", "row-reverse", "col", "col-reverse"]);
const FLEX_WRAP_TOKENS = new Set(["wrap", "wrap-reverse", "nowrap"]);
const WORD_BREAK_TOKENS = new Set(["normal", "words", "all", "keep"]);

const SIMPLE_PREFIX_GROUPS: readonly (readonly [string, string])[] = [
  ["min-w-", "min-w"],
  ["max-w-", "max-w"],
  ["min-h-", "min-h"],
  ["max-h-", "max-h"],
  ["inset-x-", "inset-x"],
  ["inset-y-", "inset-y"],
  ["inset-", "inset"],
  ["top-", "top"],
  ["right-", "right"],
  ["bottom-", "bottom"],
  ["left-", "left"],
  ["start-", "start"],
  ["end-", "end"],
  ["gap-x-", "gap-x"],
  ["gap-y-", "gap-y"],
  ["gap-", "gap"],
  ["px-", "px"],
  ["py-", "py"],
  ["pt-", "pt"],
  ["pr-", "pr"],
  ["pb-", "pb"],
  ["pl-", "pl"],
  ["ps-", "ps"],
  ["pe-", "pe"],
  ["p-", "p"],
  ["mx-", "mx"],
  ["my-", "my"],
  ["mt-", "mt"],
  ["mr-", "mr"],
  ["mb-", "mb"],
  ["ml-", "ml"],
  ["ms-", "ms"],
  ["me-", "me"],
  ["m-", "m"],
  ["w-", "w"],
  ["h-", "h"],
  ["size-", "size"],
  ["z-", "z"],
  ["leading-", "leading"],
  ["tracking-", "tracking"],
  ["opacity-", "opacity"],
  ["items-", "items"],
  ["justify-", "justify"],
  ["self-", "self"],
  ["content-", "content"],
  ["place-items-", "place-items"],
  ["place-content-", "place-content"],
  ["place-self-", "place-self"],
  ["overflow-x-", "overflow-x"],
  ["overflow-y-", "overflow-y"],
  ["overflow-", "overflow"],
  ["overscroll-x-", "overscroll-x"],
  ["overscroll-y-", "overscroll-y"],
  ["overscroll-", "overscroll"],
  ["whitespace-", "whitespace"],
  ["pointer-events-", "pointer-events"],
  ["cursor-", "cursor"],
  ["select-", "select"],
  ["duration-", "duration"],
  ["ease-", "ease"],
  ["delay-", "delay"],
  ["animate-", "animate"],
  ["transition-", "transition"],
  ["grid-cols-", "grid-cols"],
  ["grid-rows-", "grid-rows"],
  ["col-span-", "col-span"],
  ["col-start-", "col-start"],
  ["col-end-", "col-end"],
  ["row-span-", "row-span"],
  ["row-start-", "row-start"],
  ["row-end-", "row-end"],
  ["aspect-", "aspect"],
  ["object-", "object"],
  ["order-", "order"],
  ["basis-", "basis"],
  ["translate-x-", "translate-x"],
  ["translate-y-", "translate-y"],
  ["scale-x-", "scale-x"],
  ["scale-y-", "scale-y"],
  ["scale-", "scale"],
  ["rotate-", "rotate"],
  ["origin-", "origin"],
  ["backdrop-blur-", "backdrop-blur"],
  ["blur-", "blur"],
  ["fill-", "fill"],
  ["stroke-", "stroke"],
  ["underline-offset-", "underline-offset"],
  ["decoration-", "decoration"],
  ["space-x-", "space-x"],
  ["space-y-", "space-y"],
  ["divide-x-", "divide-x"],
  ["divide-y-", "divide-y"],
];

function isArbitraryLength(value: string): boolean {
  if (!value.startsWith("[") || !value.endsWith("]")) {
    return false;
  }
  const inner = value.slice(1, -1);
  return (
    inner.startsWith("length:") ||
    /^-?(?:\d|\.\d)/.test(inner) ||
    inner.startsWith("calc(") ||
    inner.startsWith("min(") ||
    inner.startsWith("max(") ||
    inner.startsWith("clamp(")
  );
}

function splitVariantAndBase(token: string): {
  variantKey: string;
  base: string;
} {
  let bracketDepth = 0;
  let parenDepth = 0;
  let lastColon = -1;

  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[") bracketDepth++;
    else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === "(") parenDepth++;
    else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === ":" && bracketDepth === 0 && parenDepth === 0) {
      lastColon = i;
    }
  }

  const rawVariant = lastColon === -1 ? "" : token.slice(0, lastColon + 1);
  let base = lastColon === -1 ? token : token.slice(lastColon + 1);
  let important = false;

  if (base.startsWith("!")) {
    important = true;
    base = base.slice(1);
  } else if (base.endsWith("!")) {
    important = true;
    base = base.slice(0, -1);
  }

  return {
    variantKey: important ? `${rawVariant}!` : rawVariant,
    base,
  };
}

function getConflictGroup(rawBase: string): string | null {
  const base = rawBase.startsWith("-") ? rawBase.slice(1) : rawBase;

  if (DISPLAY_CLASSES.has(base)) return "display";
  if (POSITION_CLASSES.has(base)) return "position";
  if (VISIBILITY_CLASSES.has(base)) return "visibility";
  if (SR_CLASSES.has(base)) return "sr";
  if (TEXT_DECORATION_CLASSES.has(base)) return "text-decoration";
  if (TEXT_TRANSFORM_CLASSES.has(base)) return "text-transform";
  if (FONT_STYLE_CLASSES.has(base)) return "font-style";
  if (base === "truncate") return "truncate";
  if (base === "transition") return "transition";
  if (base === "shadow") return "shadow";
  if (base === "border") return "border-w";
  if (base === "ring") return "ring-w";
  if (base === "outline") return "outline-w";
  if (base === "rounded") return "rounded";
  if (base === "shrink" || base.startsWith("shrink-")) return "shrink";
  if (base === "grow" || base.startsWith("grow-")) return "grow";
  if (base === "blur") return "blur";
  if (base === "backdrop-blur") return "backdrop-blur";

  if (base.startsWith("text-")) {
    const rest = base.slice(5);
    if (TEXT_ALIGN_TOKENS.has(rest)) return "text-align";
    if (TEXT_WRAP_TOKENS.has(rest)) return "text-wrap";
    if (TEXT_OVERFLOW_TOKENS.has(rest)) return "text-overflow";
    const sizePart = rest.split("/")[0] ?? rest;
    if (FONT_SIZE_TOKENS.has(sizePart) || isArbitraryLength(sizePart)) {
      return "font-size";
    }
    return "text-color";
  }

  if (base.startsWith("bg-")) {
    const rest = base.slice(3);
    if (BG_REPEAT_TOKENS.has(rest)) return "bg-repeat";
    if (
      BG_SIZE_TOKENS.has(rest) ||
      rest.startsWith("[length:") ||
      rest.startsWith("[size:")
    ) {
      return "bg-size";
    }
    if (BG_POSITION_TOKENS.has(rest) || rest.startsWith("[position:")) {
      return "bg-position";
    }
    if (BG_ATTACHMENT_TOKENS.has(rest)) return "bg-attachment";
    if (rest.startsWith("clip-")) return "bg-clip";
    if (rest.startsWith("origin-")) return "bg-origin";
    if (
      rest === "none" ||
      rest.startsWith("gradient-") ||
      rest.startsWith("linear-") ||
      rest.startsWith("radial-") ||
      rest.startsWith("conic-") ||
      rest.startsWith("[url(") ||
      rest.startsWith("[image:")
    ) {
      return "bg-image";
    }
    return "bg-color";
  }

  if (base.startsWith("border-")) {
    const rest = base.slice(7);
    if (BORDER_STYLE_TOKENS.has(rest)) return "border-style";
    if (rest === "collapse" || rest === "separate") return "border-collapse";
    if (BORDER_WIDTH_TOKENS.has(rest) || isArbitraryLength(rest)) {
      return "border-w";
    }
    if (BORDER_DIRS.has(rest)) return `border-w-${rest}`;
    const dir = rest[0];
    if (rest.length > 2 && rest[1] === "-" && dir !== undefined && BORDER_DIRS.has(dir)) {
      const sub = rest.slice(2);
      if (BORDER_WIDTH_TOKENS.has(sub) || isArbitraryLength(sub)) {
        return `border-w-${dir}`;
      }
      return `border-color-${dir}`;
    }
    return "border-color";
  }

  if (base.startsWith("rounded-")) {
    const rest = base.slice(8);
    const dash = rest.indexOf("-");
    const maybeDir = dash === -1 ? rest : rest.slice(0, dash);
    if (ROUNDED_DIRS.has(maybeDir)) return `rounded-${maybeDir}`;
    return "rounded";
  }

  if (base.startsWith("font-")) {
    const rest = base.slice(5);
    if (FONT_WEIGHT_TOKENS.has(rest) || /^\[\d+\]$/.test(rest)) {
      return "font-weight";
    }
    return "font-family";
  }

  if (base.startsWith("shadow-")) {
    const rest = base.slice(7);
    if (
      SHADOW_SIZE_TOKENS.has(rest) ||
      (rest.startsWith("[") && !rest.startsWith("[color:"))
    ) {
      return "shadow";
    }
    return "shadow-color";
  }

  if (base.startsWith("ring-")) {
    const rest = base.slice(5);
    if (rest === "inset") return "ring-inset";
    if (RING_WIDTH_TOKENS.has(rest) || isArbitraryLength(rest)) {
      return "ring-w";
    }
    if (rest.startsWith("offset-")) {
      const offsetVal = rest.slice(7);
      if (RING_WIDTH_TOKENS.has(offsetVal) || isArbitraryLength(offsetVal)) {
        return "ring-offset-w";
      }
      return "ring-offset-color";
    }
    return "ring-color";
  }

  if (base.startsWith("outline-")) {
    const rest = base.slice(8);
    if (OUTLINE_STYLE_TOKENS.has(rest)) return "outline-style";
    if (rest.startsWith("offset-")) return "outline-offset";
    if (RING_WIDTH_TOKENS.has(rest) || isArbitraryLength(rest)) {
      return "outline-w";
    }
    return "outline-color";
  }

  if (base.startsWith("flex-")) {
    const rest = base.slice(5);
    if (FLEX_DIR_TOKENS.has(rest)) return "flex-direction";
    if (FLEX_WRAP_TOKENS.has(rest)) return "flex-wrap";
    return "flex";
  }

  if (base.startsWith("break-")) {
    const rest = base.slice(6);
    if (WORD_BREAK_TOKENS.has(rest)) return "word-break";
  }

  for (const [prefix, group] of SIMPLE_PREFIX_GROUPS) {
    if (base.startsWith(prefix)) {
      return group;
    }
  }

  return null;
}

function mergeTailwindClasses(classList: string): string {
  const tokens = classList.trim().split(/\s+/);
  if (tokens.length <= 1) {
    return tokens[0] ?? "";
  }

  const seenGroups = new Set<string>();
  const seenExact = new Set<string>();
  const result: string[] = [];

  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i];
    if (!token) continue;

    const { variantKey, base } = splitVariantAndBase(token);
    const group = getConflictGroup(base);

    if (group === null) {
      if (seenExact.has(token)) continue;
      seenExact.add(token);
      result.push(token);
      continue;
    }

    const key = `${variantKey}|${group}`;
    if (seenGroups.has(key)) continue;

    seenGroups.add(key);
    const overridden = OVERRIDES[group];
    if (overridden !== undefined) {
      for (const subGroup of overridden) {
        seenGroups.add(`${variantKey}|${subGroup}`);
      }
    }
    result.push(token);
  }

  return result.reverse().join(" ");
}

export function cn(...inputs: ClassValue[]): string {
  const joined = clsx(inputs);
  if (!joined) {
    return "";
  }
  return mergeTailwindClasses(joined);
}
