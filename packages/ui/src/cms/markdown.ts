/**
 * Markdown subset parser for CMS content (MORE-06).
 *
 * Why a small parser and not a library: the CMS body columns (DATA-10) only need headings,
 * paragraphs, lists, emphasis, links and images. react-native-markdown-display, the usual
 * React Native choice, is barely maintained, pulls in markdown-it (about 100 KB minified
 * with its dependencies) and styles output outside our theme tokens, and keeping HTML out
 * depends on its configuration. This parser has no dependencies and no HTML path at all:
 * it only produces the typed nodes below, and anything it does not understand (HTML tags,
 * entities, tables, autolinks, reference links) stays literal text.
 *
 * Supported blocks: ATX headings (# to ######, levels 4 to 6 render as level 3), paragraphs,
 * bullet (- * +) and ordered (1. or 1)) lists with nesting, blockquotes, thematic breaks
 * (--- *** ___) and fenced code blocks (shown as literal text).
 * Supported inline: **strong** / __strong__, *em* / _em_, `code`, [links](url "title"),
 * ![images](url), backslash escapes, and hard line breaks (two trailing spaces or a
 * trailing backslash). Soft line breaks become a space.
 *
 * The parser does not judge URLs: CmsContent classifies every link and image with
 * classifyLink before it becomes pressable or loads anything.
 */

export type MdInline =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: MdInline[] }
  | { type: 'em'; children: MdInline[] }
  | { type: 'link'; href: string; children: MdInline[] }
  | { type: 'image'; src: string; alt: string }
  | { type: 'break' };

export type MdHeadingLevel = 1 | 2 | 3;

export type MdBlock =
  | { type: 'heading'; level: MdHeadingLevel; children: MdInline[] }
  | { type: 'paragraph'; children: MdInline[] }
  | { type: 'list'; ordered: boolean; start: number; items: MdBlock[][] }
  | { type: 'blockquote'; children: MdBlock[] }
  | { type: 'rule' }
  | { type: 'code'; value: string };

/** Deeper nesting (lists in quotes in lists ...) is flattened to paragraphs. */
const MAX_BLOCK_DEPTH = 6;
/** Deeper emphasis nesting stays literal text, which bounds recursion on hostile input. */
const MAX_INLINE_DEPTH = 8;

const HEADING_OPEN = /^ {0,3}(#{1,6})(?=[ \t]|$)/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const QUOTE = /^ {0,3}> ?(.*)$/;
const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+(.*))?$/;
const BLANK = /^[ \t]*$/;
const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;
/** Longest link destination or title scanned, which bounds the work per `[`. */
const MAX_LINK_SCAN = 2000;
/**
 * After this many `[...]` that turn out not to be links, the rest of the source stops
 * trying, so hostile input cannot multiply MAX_LINK_SCAN by its length. Real content never
 * gets close.
 */
const MAX_LINK_FAILURES = 200;

interface ListMarker {
  ordered: boolean;
  /** The bullet character or the ordered delimiter: a new list starts when it changes. */
  delimiter: string;
  start: number;
  /** Columns from the line start to the item content. */
  contentIndent: number;
  firstLine: string;
}

/** Parses Markdown into typed blocks. Never throws; unknown syntax becomes text. */
export function parseMarkdown(source: string): MdBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  return parseBlocks(lines, 0);
}

function listMarker(line: string): ListMarker | null {
  const match = LIST_ITEM.exec(line);
  if (!match) {
    return null;
  }
  const [, indent, marker, rest = '', content = ''] = match;
  // A bullet line that is also a thematic break (* * *) is a break.
  if (RULE.test(line)) {
    return null;
  }
  const ordered = /\d/.test(marker);
  const padding = rest.length - content.length;
  return {
    ordered,
    delimiter: ordered ? marker.slice(-1) : marker,
    start: ordered ? Number.parseInt(marker, 10) : 1,
    // More than 4 spaces after the marker means indented content: count only one.
    contentIndent: indent.length + marker.length + (padding > 4 || content === '' ? 1 : padding),
    firstLine: content,
  };
}

/** An ATX heading's level and text (closing #s removed), or null. Regex-free tail handling. */
function headingAt(line: string): { level: MdHeadingLevel; text: string } | null {
  const open = HEADING_OPEN.exec(line);
  if (!open) {
    return null;
  }
  let text = line.slice(open[0].length).trim();
  // Optional closing sequence: spaces then only #s (`## Title ##`).
  let end = text.length;
  while (end > 0 && text[end - 1] === '#') {
    end -= 1;
  }
  if (end < text.length && (end === 0 || text[end - 1] === ' ' || text[end - 1] === '\t')) {
    text = text.slice(0, end).trimEnd();
  }
  return { level: Math.min(open[1].length, 3) as MdHeadingLevel, text };
}

function startsBlock(line: string): boolean {
  return (
    HEADING_OPEN.test(line) ||
    RULE.test(line) ||
    FENCE.test(line) ||
    QUOTE.test(line) ||
    listMarker(line) !== null
  );
}

function leadingSpaces(line: string): number {
  return line.length - line.trimStart().length;
}

function parseBlocks(lines: string[], depth: number): MdBlock[] {
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (BLANK.test(line)) {
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const body: string[] = [];
      i += 1;
      while (
        i < lines.length &&
        !new RegExp(`^ {0,3}${marker[0]}{${marker.length},}[ \\t]*$`).test(lines[i])
      ) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence (or end of input)
      blocks.push({ type: 'code', value: body.join('\n') });
      continue;
    }

    const heading = headingAt(line);
    if (heading) {
      // An empty heading (`#`) would be an empty header for screen readers: drop it.
      if (heading.text !== '') {
        blocks.push({
          type: 'heading',
          level: heading.level,
          children: parseInline(heading.text),
        });
      }
      i += 1;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      i += 1;
      continue;
    }

    if (depth < MAX_BLOCK_DEPTH && QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        body.push((QUOTE.exec(lines[i]) as RegExpExecArray)[1]);
        i += 1;
      }
      blocks.push({ type: 'blockquote', children: parseBlocks(body, depth + 1) });
      continue;
    }

    const first = depth < MAX_BLOCK_DEPTH ? listMarker(line) : null;
    if (first) {
      const items: MdBlock[][] = [];
      let marker: ListMarker | null = first;
      while (marker && marker.ordered === first.ordered && marker.delimiter === first.delimiter) {
        const body = [marker.firstLine];
        const indent = marker.contentIndent;
        i += 1;
        while (i < lines.length) {
          const next = lines[i];
          if (BLANK.test(next)) {
            // A blank line continues the item only when indented content follows it.
            let ahead = i + 1;
            while (ahead < lines.length && BLANK.test(lines[ahead])) {
              ahead += 1;
            }
            if (ahead < lines.length && leadingSpaces(lines[ahead]) >= indent) {
              body.push('');
              i += 1;
              continue;
            }
            break;
          }
          if (leadingSpaces(next) >= indent) {
            body.push(next.slice(indent));
            i += 1;
            continue;
          }
          // Lazy continuation of the item's paragraph.
          if (!startsBlock(next) && !BLANK.test(body[body.length - 1])) {
            body.push(next.trimStart());
            i += 1;
            continue;
          }
          break;
        }
        items.push(parseBlocks(body, depth + 1));

        // Blank lines between items keep the list going.
        let ahead = i;
        while (ahead < lines.length && BLANK.test(lines[ahead])) {
          ahead += 1;
        }
        marker = ahead < lines.length ? listMarker(lines[ahead]) : null;
        if (marker && marker.ordered === first.ordered && marker.delimiter === first.delimiter) {
          i = ahead;
        }
      }
      blocks.push({ type: 'list', ordered: first.ordered, start: first.start, items });
      continue;
    }

    // Paragraph: runs until a blank line or the start of another block.
    const body: string[] = [line.trimStart()];
    i += 1;
    while (i < lines.length && !BLANK.test(lines[i]) && !startsBlock(lines[i])) {
      body.push(lines[i].trimStart());
      i += 1;
    }
    blocks.push({ type: 'paragraph', children: parseInline(body.join('\n').trimEnd()) });
  }

  return blocks;
}

/** Parses inline Markdown. Exported for tests. */
export function parseInline(source: string): MdInline[] {
  return new InlineParser(source).parse(0, source.length, 0, true);
}

/**
 * Inline parser. Every lookup that searches ahead (closing delimiters, closing brackets,
 * closing backtick runs) is precomputed or memoised over the whole source, so hostile input
 * such as thousands of unclosed `*` or `[` parses in linear or n log n time.
 */
class InlineParser {
  /** Valid closers per delimiter (`*`, `**`, `_`, `__`), ascending. */
  private readonly closers = new Map<string, Closers>();
  /** Matching `]` for each `[` (absent when unmatched). */
  private brackets: Map<number, number> | null = null;
  /** Per backtick-run length, the position from which no closing run exists. */
  private readonly noCodeCloseFrom = new Map<number, number>();
  /** Link attempts that scanned a destination and failed (see MAX_LINK_FAILURES). */
  private linkFailures = 0;

  constructor(private readonly src: string) {}

  /** Parses src[from, to). Links are not allowed inside links (or image alt text). */
  parse(from: number, to: number, depth: number, allowLinks: boolean): MdInline[] {
    const out: MdInline[] = [];
    const src = this.src;
    let text = '';
    const flush = (): void => {
      if (text) {
        const last = out[out.length - 1];
        if (last && last.type === 'text') {
          last.value += text;
        } else {
          out.push({ type: 'text', value: text });
        }
        text = '';
      }
    };
    const push = (node: MdInline): void => {
      flush();
      out.push(node);
    };

    let i = from;
    while (i < to) {
      const ch = src[i];

      if (ch === '\\') {
        const next = src[i + 1];
        if (i + 1 < to && next === '\n') {
          push({ type: 'break' });
          i += 2;
          continue;
        }
        if (i + 1 < to && ASCII_PUNCTUATION.test(next)) {
          text += next;
          i += 2;
          continue;
        }
        text += ch;
        i += 1;
        continue;
      }

      if (ch === '\n') {
        // Two or more trailing spaces make a hard break; otherwise a soft break is a space.
        // Only the trailing spaces are inspected, so long paragraphs stay linear.
        let end = text.length;
        while (end > 0 && text[end - 1] === ' ') {
          end -= 1;
        }
        const trailing = text.length - end;
        text = text.slice(0, end);
        if (trailing >= 2) {
          push({ type: 'break' });
        } else {
          text += ' ';
        }
        i += 1;
        continue;
      }

      if (ch === '`') {
        let run = 1;
        while (i + run < to && src[i + run] === '`') {
          run += 1;
        }
        const fence = '`'.repeat(run);
        const close = this.codeCloseAt(i + run, run);
        if (close !== -1 && close + run <= to) {
          let value = src.slice(i + run, close).replace(/\n/g, ' ');
          if (/^ .*[^ ].* $/.test(value)) {
            value = value.slice(1, -1);
          }
          push({ type: 'code', value });
          i = close + run;
          continue;
        }
        text += fence;
        i += run;
        continue;
      }

      // Images are allowed inside link labels ([![logo](...)](...)), where they show their alt.
      // Depth-limited, because images nest inside alt text and link labels.
      if (ch === '!' && src[i + 1] === '[' && depth < MAX_INLINE_DEPTH) {
        const parsed = this.linkAt(i + 1, to);
        if (parsed) {
          push({
            type: 'image',
            src: parsed.href,
            alt: this.plain(parsed.labelFrom, parsed.labelTo, depth + 1),
          });
          i = parsed.end;
          continue;
        }
        // Not an image, so `[` at the same place is not a link either (same label and
        // destination): skip both characters rather than trying again.
        text += '![';
        i += 2;
        continue;
      }

      if (ch === '[' && allowLinks && depth < MAX_INLINE_DEPTH) {
        const parsed = this.linkAt(i, to);
        if (parsed) {
          push({
            type: 'link',
            href: parsed.href,
            children: this.parse(parsed.labelFrom, parsed.labelTo, depth + 1, false),
          });
          i = parsed.end;
          continue;
        }
      }

      if ((ch === '*' || ch === '_') && depth < MAX_INLINE_DEPTH) {
        const emphasis = this.emphasisAt(i, to, depth, allowLinks);
        if (emphasis) {
          push(emphasis.node);
          i = emphasis.end;
          continue;
        }
        // Skip the whole delimiter run so a long run is not rescanned character by character.
        let run = 1;
        while (i + run < to && src[i + run] === ch) {
          run += 1;
        }
        text += ch.repeat(run);
        i += run;
        continue;
      }

      text += ch;
      i += 1;
    }

    flush();
    return out;
  }

  /** Plain text of a label (for image alt text): inline markup is dropped. */
  private plain(from: number, to: number, depth: number): string {
    return flatten(this.parse(from, to, depth, false));
  }

  /** `[label](destination "title")` starting at the `[` at `open`. */
  private linkAt(
    open: number,
    to: number
  ): { labelFrom: number; labelTo: number; href: string; end: number } | null {
    const src = this.src;
    const close = this.matchingBracket(open);
    if (
      close === undefined ||
      close + 1 >= to ||
      src[close + 1] !== '(' ||
      this.linkFailures >= MAX_LINK_FAILURES
    ) {
      return null;
    }
    const link = this.destinationAt(close + 2, to);
    if (!link) {
      this.linkFailures += 1;
      return null;
    }
    return { labelFrom: open + 1, labelTo: close, href: link.href, end: link.end };
  }

  /** `destination "title")` starting just after `](`. */
  private destinationAt(start: number, to: number): { href: string; end: number } | null {
    const src = this.src;

    let j = start;
    while (j < to && (src[j] === ' ' || src[j] === '\n')) {
      j += 1;
    }
    const destFrom = j;
    const destLimit = Math.min(to, destFrom + MAX_LINK_SCAN);
    let parens = 0;
    while (j < destLimit) {
      const c = src[j];
      if (c === '\\' && j + 1 < to) {
        j += 2;
        continue;
      }
      if (c === ' ' || c === '\n' || c === '<' || c === '>') {
        break;
      }
      if (c === '(') {
        parens += 1;
      } else if (c === ')') {
        if (parens === 0) {
          break;
        }
        parens -= 1;
      }
      j += 1;
    }
    const href = src.slice(destFrom, j).replace(/\\([!-/:-@[-`{-~])/g, '$1');

    while (j < to && (src[j] === ' ' || src[j] === '\n')) {
      j += 1;
    }
    const quote = src[j];
    if (quote === '"' || quote === "'") {
      const titleLimit = Math.min(to, j + 1 + MAX_LINK_SCAN);
      let end = j + 1;
      while (end < titleLimit && src[end] !== quote) {
        end += 1;
      }
      if (end >= titleLimit) {
        return null;
      }
      j = end + 1;
      while (j < to && (src[j] === ' ' || src[j] === '\n')) {
        j += 1;
      }
    }
    if (j >= to || src[j] !== ')') {
      return null;
    }
    return { href, end: j + 1 };
  }

  /** `*em*`, `**strong**` (or with `_`) starting at `at`. */
  private emphasisAt(
    at: number,
    to: number,
    depth: number,
    allowLinks: boolean
  ): { node: MdInline; end: number } | null {
    const src = this.src;
    const ch = src[at];
    let run = 1;
    while (at + run < to && src[at + run] === ch) {
      run += 1;
    }
    // Intraword underscores (snake_case) are never emphasis.
    if (ch === '_' && at > 0 && /[A-Za-z0-9]/.test(src[at - 1])) {
      return null;
    }
    for (const size of run >= 2 ? [2, 1] : [1]) {
      const from = at + size;
      if (from >= to || /\s/.test(src[from])) {
        continue;
      }
      // The closer is in the first closing run after the opener's run. A run of 3+ offers
      // two closers (its end, and its start for the inner one of `***x***`): take the
      // rightmost that fits in this range.
      const closers = this.closersFor(ch, size);
      const first = lowerBound(closers.runStarts, at + run);
      let close: number | undefined;
      for (
        let k = first;
        k < closers.positions.length && closers.runStarts[k] === closers.runStarts[first];
        k += 1
      ) {
        if (closers.positions[k] > from && closers.positions[k] + size <= to) {
          close = closers.positions[k];
        }
      }
      if (close !== undefined) {
        const children = this.parse(from, close, depth + 1, allowLinks);
        return {
          node: size === 2 ? { type: 'strong', children } : { type: 'em', children },
          end: close + size,
        };
      }
    }
    return null;
  }

  /**
   * Where `ch` repeated `size` times can close emphasis, computed once per delimiter.
   *
   * Each closing run contributes its last `size` characters, and a run of 3+ also its first
   * ones (for the inner closer). For a `***` run starting at s: size 2 gives [s, s + 1],
   * size 1 gives [s, s + 2]. So `***Note:***`, `**bold *italic***` and `*italic **bold***`
   * close cleanly. A run of exactly two closes only strong (so `*a **b** c*` keeps its
   * strong), a single only em. The run must follow a non-space character (right-flanking).
   * `runStarts[k]` is the start of the run that `positions[k]` belongs to.
   */
  private closersFor(ch: string, size: number): Closers {
    const key = ch.repeat(size);
    const cached = this.closers.get(key);
    if (cached) {
      return cached;
    }
    const src = this.src;
    const closers: Closers = { positions: [], runStarts: [] };
    let start = 0;
    while (start < src.length) {
      if (src[start] !== ch) {
        start += 1;
        continue;
      }
      let end = start + 1;
      while (end < src.length && src[end] === ch) {
        end += 1;
      }
      const length = end - start;
      const before = src[start - 1];
      const valid =
        start > 0 &&
        !/\s/.test(before) &&
        before !== '\\' &&
        (size === 1 ? length !== 2 : length >= 2) &&
        // Intraword underscores (snake_case) never close emphasis.
        !(ch === '_' && /[A-Za-z0-9]/.test(src[end] ?? ''));
      if (valid) {
        if (length >= 3) {
          // The inner closer of `***x***` (and `**a *b***`) uses the start of the run.
          closers.positions.push(start);
          closers.runStarts.push(start);
        }
        closers.positions.push(end - size);
        closers.runStarts.push(start);
      }
      start = end;
    }
    this.closers.set(key, closers);
    return closers;
  }

  /** The `]` matching the `[` at `open`, skipping escapes and code spans. Computed once. */
  private matchingBracket(open: number): number | undefined {
    if (!this.brackets) {
      const src = this.src;
      const matches = new Map<number, number>();
      const stack: number[] = [];
      let j = 0;
      while (j < src.length) {
        const c = src[j];
        if (c === '\\') {
          j += 2;
          continue;
        }
        if (c === '`') {
          // Brackets inside code spans do not count.
          let run = 1;
          while (src[j + run] === '`') {
            run += 1;
          }
          const close = this.codeCloseAt(j + run, run);
          j = close === -1 ? j + run : close + run;
          continue;
        }
        if (c === '[') {
          stack.push(j);
        } else if (c === ']' && stack.length > 0) {
          matches.set(stack.pop() as number, j);
        } else if (c === '\n' && src[j + 1] === '\n') {
          // Labels never span paragraphs (inline source has no blank lines, but be safe).
          stack.length = 0;
        }
        j += 1;
      }
      this.brackets = matches;
    }
    return this.brackets.get(open);
  }

  /**
   * Start of the next backtick run of exactly `run` characters at or after `from`, or -1.
   * A failed search is remembered, so later runs of the same length do not rescan.
   */
  private codeCloseAt(from: number, run: number): number {
    const src = this.src;
    const noneFrom = this.noCodeCloseFrom.get(run);
    if (noneFrom !== undefined && from >= noneFrom) {
      return -1;
    }
    let j = from;
    while (j < src.length) {
      if (src[j] !== '`') {
        j += 1;
        continue;
      }
      let length = 1;
      while (src[j + length] === '`') {
        length += 1;
      }
      if (length === run) {
        return j;
      }
      j += length;
    }
    this.noCodeCloseFrom.set(run, Math.min(noneFrom ?? from, from));
    return -1;
  }
}

/** Closing delimiter positions, with the start of the run each one ends, both ascending. */
interface Closers {
  positions: number[];
  runStarts: number[];
}

/** Index of the first value in ascending `sorted` that is >= `min` (binary search). */
function lowerBound(sorted: number[], min: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] < min) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

/** Plain text of inline nodes, for accessibility labels and alt text. */
export function flatten(nodes: MdInline[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
        case 'code':
          return node.value;
        case 'image':
          return node.alt;
        case 'break':
          return ' ';
        default:
          return flatten(node.children);
      }
    })
    .join('');
}
