/**
 * Parses plain Notion text that contains raw LaTeX math (explicit `$...$` / `$$...$$`,
 * standalone equations, or inline bare LaTeX such as `P \neq NP`, `O(n \log n)`,
 * `v: \mathbb{N} \rightarrow \mathbb{R}`, `\kappa`, etc.) into alternating text & math segments.
 */

const LATEX_CMD_RE =
  /\\(?:text|textbf|textit|textrm|mathrm|mathbf|mathbb|mathcal|mathfrak|mathsf|operatorname|frac|dfrac|tfrac|sqrt|sum|prod|int|lim|log|ln|exp|sin|cos|tan|min|max|arg|Pr|pmod|bmod|mod|implies|iff|Rightarrow|Leftarrow|Leftrightarrow|rightarrow|leftarrow|leftrightarrow|mapsto|to|in|notin|subset|subseteq|supset|supseteq|cup|cap|setminus|emptyset|forall|exists|neg|lnot|land|lor|wedge|vee|neq|ne|leq|le|geq|ge|approx|equiv|sim|cong|propto|cdot|cdots|ldots|dots|times|pm|mp|oplus|otimes|circ|parallel|mid|vert|left|right|middle|quad|qquad|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|hat|bar|tilde|vec|overline|underline|widehat|widetilde|binom|choose|Big|big|Bigg|bigg|,|;|:|!|\{|\})/;

const STRIPPED_START_RE =
  /^(\s*)(text|frac|forall|exists|mathbb|mathcal|mathbf|mathrm|mathfrak|mathsf|operatorname)(?=[\s{])/;

const ENGLISH_STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "because", "between", "both",
  "but", "by", "can", "cannot", "construct", "correctly", "decides", "define",
  "defined", "definitions", "distinguishing", "does", "domain", "element",
  "elements", "equal", "equals", "every", "exactly", "execution", "exist",
  "exists", "family", "faster", "follows", "for", "form", "from", "function",
  "functions", "games", "general", "given", "goal", "group", "groups", "grow",
  "hard", "hardness", "has", "have", "holds", "if", "implication", "implies",
  "implicitly", "in", "independent", "input", "intractable", "inversion",
  "inverts", "is", "it", "known", "language", "large", "let", "logically",
  "mapping", "must", "negligible", "no", "non", "not", "of", "on", "one",
  "only", "operations", "or", "order", "outputs", "over", "pair", "paired",
  "parameter", "parameterized", "polynomial", "possesses", "prefix",
  "preimage", "probability", "problem", "problems", "process", "provably",
  "prove", "proving", "random", "real", "recovers", "reduction", "relative",
  "reliably", "remains", "requires", "requiring", "reverse", "run", "runs",
  "satisfying", "search", "secure", "security", "show", "since", "size",
  "solved", "solving", "specific", "speeds", "standard", "succeeds", "success",
  "such", "sufficiently", "superpolynomial", "takes", "targeting", "than",
  "that", "the", "theorem", "there", "this", "thus", "time", "to", "true",
  "two", "uniform", "up", "using", "valid", "verified", "via", "we", "when",
  "whenever", "where", "which", "while", "with", "world", "also", "all",
  "any", "assume", "assumes", "assumption", "best", "bit", "breaks", "brute",
  "candidate", "computable", "computational", "computes", "computing",
  "consequently", "constrained", "contrapositive", "cyclic", "decision",
  "decisional", "decryption", "efficient", "efficiently", "equivalent",
  "exponentiation", "force", "formally", "generic", "infeasibility", "its",
  "joint", "modulus", "power", "probabilistic", "quantifies", "reciprocal",
  "resources", "respect", "adversaries", "adversary", "algorithm", "algorithms",
  "advantage", "bijection", "distribution", "distributions", "generators",
  "instance", "instances", "solutions", "witness",
]);

const KNOWN_MATH_WORDS = new Set([
  "Adv", "NP", "OWF", "CRHF", "DLOG", "CDH", "DDH", "PPT", "SampleX",
  "Exp", "Pr", "poly", "negl", "log", "ln", "exp", "mod", "sin", "cos",
  "tan", "min", "max", "det", "dim", "ker", "gcd", "lcm", "sign",
]);

function restoreStrippedLeadingBackslash(text) {
  const m = text.match(STRIPPED_START_RE);
  if (!m) return text;
  const cmd = m[2];
  const rest = text.slice(m[0].length);
  // Only restore when followed by `{` (e.g. text{...}, frac{...}, mathcal{A})
  // or when the line genuinely contains LaTeX syntax elsewhere.
  if (rest.startsWith("{") || LATEX_CMD_RE.test(text) || /[_^]\{/.test(text)) {
    return `${m[1]}\\${cmd}${rest}`;
  }
  return text;
}

/**
 * Strips `\text{...}` / `\mathrm{...}` / `\operatorname{...}` blocks (handling nested braces)
 * so we can inspect whether the remaining string contains English prose.
 */
function stripTextCommands(str) {
  let out = "";
  let i = 0;
  while (i < str.length) {
    const rest = str.slice(i);
    const m = rest.match(/^\\(?:text|textbf|textit|textrm|mathrm|operatorname)\{/);
    if (m) {
      i += m[0].length;
      let depth = 1;
      while (i < str.length && depth > 0) {
        if (str[i] === "{") depth++;
        else if (str[i] === "}") depth--;
        i++;
      }
      out += " ";
    } else {
      out += str[i];
      i++;
    }
  }
  return out;
}

/**
 * Checks if an entire trimmed string is a standalone math formula.
 */
export function isStandaloneMath(rawText) {
  if (!rawText) return false;
  const trimmed = restoreStrippedLeadingBackslash(rawText).trim();
  if (!trimmed) return false;

  const hasLatex = LATEX_CMD_RE.test(trimmed);
  const hasPowerOrSub = /^[A-Za-z0-9()]+[_^]\{[^{}]+\}$/.test(trimmed);
  if (!hasLatex && !hasPowerOrSub) return false;

  // Strip \text{...} and LaTeX commands, then check if English prose words remain
  const withoutTextCmds = stripTextCommands(trimmed);
  const withoutCmds = withoutTextCmds.replace(/\\[a-zA-Z]+/g, " ");
  const words = withoutCmds.match(/[A-Za-z]{2,}/g) || [];

  let proseWordCount = 0;
  for (const w of words) {
    if (KNOWN_MATH_WORDS.has(w)) continue;
    if (ENGLISH_STOPWORDS.has(w.toLowerCase())) {
      proseWordCount++;
    } else if (/^[a-z]{4,}$/.test(w)) {
      proseWordCount++;
    }
  }

  return proseWordCount === 0;
}

/**
 * Consumes a balanced brace `{...}` group starting at `start`.
 */
function consumeBraced(str, start) {
  if (str[start] !== "{") return start;
  let i = start + 1;
  let depth = 1;
  while (i < str.length && depth > 0) {
    if (str[i] === "\\" && i + 1 < str.length) {
      i += 2;
      continue;
    }
    if (str[i] === "{") depth++;
    else if (str[i] === "}") depth--;
    i++;
  }
  return i;
}

/**
 * Tokenizes a prose string containing bare LaTeX commands into ordered tokens
 * so we can greedily cluster contiguous math tokens around LaTeX anchors.
 */
function tokenizeForMath(str) {
  const tokens = [];
  let i = 0;

  while (i < str.length) {
    const ch = str[i];

    // Whitespace (including non-breaking space \u00a0)
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < str.length && /\s/.test(str[j])) j++;
      tokens.push({ kind: "ws", text: str.slice(i, j), start: i, end: j });
      i = j;
      continue;
    }

    // LaTeX command: \cmd plus any immediate {arg}{arg} or [arg]
    if (ch === "\\") {
      let j = i + 1;
      if (j < str.length && /[a-zA-Z]/.test(str[j])) {
        while (j < str.length && /[a-zA-Z]/.test(str[j])) j++;
        // Attach immediate braced arguments (e.g. \frac{a}{b}, \text{foo}, \mathbb{N})
        while (j < str.length && str[j] === "{") {
          j = consumeBraced(str, j);
        }
      } else if (j < str.length) {
        j += 1; // escaped symbol like \{, \}, \,, \;
      }
      tokens.push({ kind: "latex", text: str.slice(i, j), start: i, end: j });
      i = j;
      continue;
    }

    // Braced group {...} (e.g. after ^ or _)
    if (ch === "{") {
      const j = consumeBraced(str, i);
      tokens.push({ kind: "brace", text: str.slice(i, j), start: i, end: j });
      i = j;
      continue;
    }

    // Script operators ^ or _
    if (ch === "^" || ch === "_") {
      tokens.push({ kind: "script", text: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    // Two-character math operators :=, !=, <=, >=
    const two = str.slice(i, i + 2);
    if (two === ":=" || two === "!=" || two === "<=" || two === ">=") {
      tokens.push({ kind: "op", text: two, start: i, end: i + 2 });
      i += 2;
      continue;
    }

    // Single-character math operators / delimiters
    if ("=+-*/<>|()[]'.,;:".includes(ch)) {
      const kind =
        "=+-*/<>|".includes(ch)
          ? "op"
          : "()[]".includes(ch)
          ? "delim"
          : ch === "'"
          ? "prime"
          : "punct";
      tokens.push({ kind, text: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    // Word or number
    if (/[A-Za-z0-9]/.test(ch)) {
      let j = i + 1;
      while (j < str.length && /[A-Za-z0-9]/.test(str[j])) j++;
      const word = str.slice(i, j);
      const isNumber = /^[0-9]+$/.test(word);
      tokens.push({
        kind: isNumber ? "num" : "word",
        text: word,
        start: i,
        end: j,
      });
      i = j;
      continue;
    }

    // Other punctuation / characters
    tokens.push({ kind: "other", text: ch, start: i, end: i + 1 });
    i += 1;
  }

  return tokens;
}

function isMathWord(word, nextToken, prevToken) {
  if (KNOWN_MATH_WORDS.has(word)) return true;
  // Single-letter math variable (exclude English "a"/"I" unless adjacent to script/op/latex)
  if (word.length === 1) {
    if (word === "a" || word === "A" || word === "I") {
      return (
        nextToken?.kind === "script" ||
        nextToken?.kind === "op" ||
        nextToken?.kind === "prime" ||
        prevToken?.kind === "script" ||
        prevToken?.kind === "op"
      );
    }
    return true;
  }
  // Short 2-letter uppercase math tokens like NP, xy (only if attached to script/op/latex)
  if (/^[a-z]{2}$/.test(word) && !ENGLISH_STOPWORDS.has(word)) {
    return (
      prevToken?.kind === "script" ||
      nextToken?.kind === "script" ||
      prevToken?.kind === "op" ||
      nextToken?.kind === "op"
    );
  }
  return false;
}

function isTokenMathCompatible(tokens, idx, direction) {
  const tok = tokens[idx];
  if (!tok) return false;

  if (
    tok.kind === "latex" ||
    tok.kind === "brace" ||
    tok.kind === "script" ||
    tok.kind === "op" ||
    tok.kind === "num"
  ) {
    return true;
  }

  if (tok.kind === "prime") {
    // Exclude English possessive `'s` (e.g. `\mathcal{A}'s`)
    const next = tokens[idx + 1];
    if (next?.kind === "word" && next.text === "s") return false;
    return true;
  }

  if (tok.kind === "delim") {
    // Allow (), [] inside expressions; balancing happens after span expansion
    return true;
  }

  if (tok.kind === "punct") {
    // Allow `,` or `:` inside expressions ONLY if the next non-ws token is math-like
    if (tok.text === "," || tok.text === ":") {
      const step = direction === "left" ? -1 : 1;
      let k = idx + step;
      while (tokens[k]?.kind === "ws") k += step;
      const neighbor = tokens[k];
      if (!neighbor) return false;
      if (
        neighbor.kind === "latex" ||
        neighbor.kind === "script" ||
        neighbor.kind === "op" ||
        neighbor.kind === "num" ||
        neighbor.kind === "delim"
      ) {
        return true;
      }
      if (neighbor.kind === "word") {
        // e.g. "v: \mathbb{N}" or "x, y \leftarrow"
        return isMathWord(neighbor.text, tokens[k + 1], tokens[k - 1]);
      }
    }
    return false;
  }

  if (tok.kind === "word") {
    // Allow `Adv` or `f` or `g` immediately followed by `_` or `^` or `(`
    if (tokens[idx + 1]?.kind === "script") return true;
    if (tokens[idx - 1]?.kind === "script") return true;
    return isMathWord(tok.text, tokens[idx + 1], tokens[idx - 1]);
  }

  return false;
}

/**
 * Trims stray outer punctuation, whitespace, or unbalanced delimiters from a detected math span.
 */
function trimMathSpan(str, start, end) {
  let s = start;
  let e = end;

  while (s < e && /\s/.test(str[s])) s++;
  while (e > s && /\s/.test(str[e - 1])) e--;

  // Trim trailing sentence punctuation
  while (e > s && /[.,;:]/.test(str[e - 1])) e--;
  // Trim leading stray punctuation
  while (s < e && /[.,;:]/.test(str[s])) s++;

  // Balance outer parentheses & square brackets
  const pairs = [
    ["(", ")"],
    ["[", "]"],
  ];
  let changed = true;
  while (changed && s < e) {
    changed = false;
    for (const [open, close] of pairs) {
      let depth = 0;
      let minDepth = 0;
      for (let k = s; k < e; k++) {
        if (str[k] === "\\" && k + 1 < e) {
          k++;
          continue;
        }
        if (str[k] === open) depth++;
        else if (str[k] === close) {
          depth--;
          if (depth < minDepth) minDepth = depth;
        }
      }
      if (minDepth < 0 && str[e - 1] === close) {
        e--;
        changed = true;
      } else if (minDepth < 0 && str[s] === close) {
        s++;
        changed = true;
      } else if (depth > 0 && str[e - 1] === open) {
        e--;
        changed = true;
      } else if (depth > 0 && str[s] === open) {
        s++;
        changed = true;
      }
    }
    while (s < e && /\s/.test(str[s])) s++;
    while (e > s && /\s/.test(str[e - 1])) e--;
    while (e > s && /[.,;:]/.test(str[e - 1])) e--;
  }

  return [s, e];
}

function splitBareLatex(str) {
  if (!LATEX_CMD_RE.test(str) && !/[_^]\{/.test(str)) {
    return [{ type: "text", value: str }];
  }

  const tokens = tokenizeForMath(str);
  const anchors = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (
      (t.kind === "latex" && LATEX_CMD_RE.test(t.text)) ||
      (t.kind === "script" && tokens[i + 1]?.kind === "brace")
    ) {
      anchors.push(i);
    }
  }

  if (anchors.length === 0) {
    return [{ type: "text", value: str }];
  }

  // Expand each anchor left and right across adjacent math tokens
  const ranges = [];
  for (const anchor of anchors) {
    let left = anchor;
    while (left > 0) {
      let prev = left - 1;
      // Don't cross sentence boundaries like `. `
      if (tokens[prev].kind === "ws") {
        // Non-breaking space in Notion often separates bold/inline prose from formulas
        if (tokens[prev].text.includes("\u00a0")) break;
        if (prev - 1 >= 0 && isTokenMathCompatible(tokens, prev - 1, "left")) {
          // Guard against jumping across a lone English "in" / "is" or opening sentence paren
          const candidate = tokens[prev - 1];
          if (candidate.kind === "delim" && (candidate.text === "(" || candidate.text === "[")) {
            break;
          }
          left = prev - 1;
          continue;
        }
        break;
      }
      if (isTokenMathCompatible(tokens, prev, "left")) {
        left = prev;
      } else {
        break;
      }
    }

    let right = anchor;
    while (right < tokens.length - 1) {
      let next = right + 1;
      if (tokens[next].kind === "ws") {
        if (tokens[next].text.includes("\u00a0")) break;
        if (
          next + 1 < tokens.length &&
          isTokenMathCompatible(tokens, next + 1, "right")
        ) {
          const candidate = tokens[next + 1];
          if (candidate.kind === "delim" && (candidate.text === ")" || candidate.text === "]")) {
            break;
          }
          // Don't swallow a trailing standalone English word/number unless followed by math
          if (
            candidate.kind === "word" &&
            candidate.text.length === 1 &&
            !tokens[next + 2]
          ) {
            right = next + 1;
            continue;
          }
          right = next + 1;
          continue;
        }
        break;
      }
      if (isTokenMathCompatible(tokens, next, "right")) {
        right = next;
      } else {
        break;
      }
    }

    const startChar = tokens[left].start;
    const endChar = tokens[right].end;
    const [s, e] = trimMathSpan(str, startChar, endChar);
    if (e > s) {
      ranges.push([s, e]);
    }
  }

  // Merge overlapping or whitespace-only-separated ranges
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, e] of ranges) {
    if (merged.length === 0) {
      merged.push([s, e]);
      continue;
    }
    const last = merged[merged.length - 1];
    const gap = str.slice(last[1], s);
    if (s <= last[1] || /^[\s=+-/*<>:,|()]*$/.test(gap)) {
      if (gap.includes(".") || gap.includes("\u00a0")) {
        merged.push([s, e]);
      } else {
        last[1] = Math.max(last[1], e);
      }
    } else {
      merged.push([s, e]);
    }
  }

  const segments = [];
  let cursor = 0;
  for (const [rawS, rawE] of merged) {
    const [s, e] = trimMathSpan(str, rawS, rawE);
    if (s > cursor) {
      segments.push({ type: "text", value: str.slice(cursor, s) });
    }
    if (e > s) {
      segments.push({ type: "math", display: false, value: str.slice(s, e) });
    }
    cursor = e;
  }
  if (cursor < str.length) {
    segments.push({ type: "text", value: str.slice(cursor) });
  }

  return segments;
}

/**
 * Splits a plain text string into `{ type: "text" | "math", value, display? }` segments.
 */
export function parseMathSegments(rawText) {
  if (!rawText || typeof rawText !== "string") {
    return [{ type: "text", value: rawText || "" }];
  }

  const normalized = restoreStrippedLeadingBackslash(rawText);

  // 1. Explicit $$...$$ and $...$ math delimiters
  if (normalized.includes("$")) {
    const out = [];
    const dollarRe = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
    let lastIdx = 0;
    let match;
    let foundDollarMath = false;

    while ((match = dollarRe.exec(normalized)) !== null) {
      const isDisplay = match[1] !== undefined;
      const expr = (match[1] ?? match[2]).trim();
      // Skip currency like "$100"
      if (!isDisplay && /^\d[\d,.\s]*$/.test(expr)) continue;
      foundDollarMath = true;
      if (match.index > lastIdx) {
        out.push(...splitBareLatex(normalized.slice(lastIdx, match.index)));
      }
      out.push({ type: "math", display: isDisplay, value: expr });
      lastIdx = match.index + match[0].length;
    }

    if (foundDollarMath) {
      if (lastIdx < normalized.length) {
        out.push(...splitBareLatex(normalized.slice(lastIdx)));
      }
      return out;
    }
  }

  // 2. Standalone full-segment formula (e.g. table cell or single equation line)
  if (isStandaloneMath(normalized)) {
    const leadWs = normalized.match(/^\s*/)[0];
    const trailWs = normalized.match(/\s*$/)[0];
    let core = normalized.trim();
    let trailingPunct = "";
    if (/[.;]$/.test(core) && !/\\;$/.test(core)) {
      trailingPunct = core.slice(-1);
      core = core.slice(0, -1);
    }
    const result = [];
    if (leadWs) result.push({ type: "text", value: leadWs });
    result.push({ type: "math", display: false, value: core });
    if (trailingPunct || trailWs) {
      result.push({ type: "text", value: `${trailingPunct}${trailWs}` });
    }
    return result;
  }

  // 3. Inline bare LaTeX inside prose
  return splitBareLatex(normalized);
}

/**
 * Checks whether an entire paragraph block's rich_text represents a single display equation.
 */
export function extractStandaloneEquationFromRichText(richText = []) {
  if (!Array.isArray(richText) || richText.length !== 1) return null;
  const item = richText[0];
  if (!item || item.type !== "text" || item.href) return null;
  const ann = item.annotations || {};
  if (ann.code || ann.strikethrough) return null;
  const raw = item.plain_text || "";
  if (!isStandaloneMath(raw)) return null;
  const expr = restoreStrippedLeadingBackslash(raw).trim();
  // Only promote to display-mode block equation when it looks like a substantial equation
  if (expr.length >= 12 && (/:=|\\implies|\\Pr|\\forall|\\frac|=/.test(expr))) {
    return expr;
  }
  return null;
}
