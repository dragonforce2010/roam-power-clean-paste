/**
 * AI-answer Markdown → a tree of Roam blocks: citations to links, tables to Roam tables,
 * LaTeX to $$…$$, inline Markdown to Roam syntax, stray #tags and :: neutralised.
 */
import { CITATION_LINK, hasCitationLinks, htmlToMarkdown } from "./html";

export type CitationMode = "superscript" | "inline" | "remove";

export interface CleanOptions {
  citations: CitationMode;
  protectTags: boolean;
}

export interface RoamNode {
  text: string;
  heading?: number;
  /** false = collapsed; Roam shows an expanded table's cell outline under the table. */
  open?: boolean;
  children: RoamNode[];
}

export interface CleanStats {
  citations: number;
  tables: number;
  math: number;
  protectedTags: number;
  blocks: number;
}

const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n: string) => n.replace(/\d/g, (d) => SUPERSCRIPT[Number(d)]);

interface Segment {
  code: boolean;
  lines: string[];
}

const FENCE = /^\s*(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const closes = (line: string, fence: string) => line.trim().length >= fence.length && [...line.trim()].every((char) => char === fence[0]);

/** Fenced code blocks (at any indentation, fences included) and the text between them. */
function segments(text: string): Segment[] {
  const out: Segment[] = [];
  let fence = "";
  for (const line of text.split("\n")) {
    const opens = fence ? null : FENCE.exec(line);
    if (opens || !out.length || (!fence && out[out.length - 1].code)) out.push({ code: !!opens, lines: [] });
    out[out.length - 1].lines.push(line);
    if (opens) fence = opens[1];
    else if (fence && closes(line, fence)) fence = "";
  }
  return out;
}

/** Applies `fn` to the text around fenced code blocks. */
const outsideFences = (text: string, fn: (text: string) => string): string =>
  segments(text)
    .map(({ code, lines }) => (code ? lines.join("\n") : fn(lines.join("\n"))))
    .join("\n");

export function normalize(text: string): string {
  const plain = text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B\u2060\uFEFF]/g, "")
    // Joiners hold emoji such as 👨‍👩‍👧 and Persian words together; next to a space or a Latin letter they are junk.
    .replace(/(?<![^\0-\x7F])[\u200C\u200D]+|[\u200C\u200D]+(?![^\0-\x7F])/g, "")
    .replace(/\u00A0/g, " ");
  return outsideFences(plain, (prose) => prose.replace(/^(\s*)\t+/gm, (_, lead: string) => lead.replace(/\t/g, "  ") + "  ").replace(/\n{3,}/g, "\n\n")).trim();
}

/** Strong signals that the text is an AI answer whose citations Roam would mangle. */
export function hasAiSignals(text: string, html = ""): boolean {
  if (/【\d+†[^】]*】/.test(text)) return true;
  if (/\[\^\d+\^\]/.test(text)) return true;
  if (/^\s*\[\d+\]:\s*https?:\/\//m.test(text)) return true;
  const markers = text.match(/\[\d+\](?!\()/g)?.length ?? 0;
  if (markers >= 2 && /^\s*(?:\d+\.|\[\d+\]|-)\s+.*https?:\/\//m.test(text)) return true;
  return hasCitationLinks(html);
}

interface Source {
  url: string;
  title: string;
}

const domain = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

const INLINE_CODE = /(`[^`\n]+`)/g;
/** Inline code and `$$math$$` (which has no blank line). */
const PROTECTED = /(`[^`\n]+`|\$\$(?:[^$\n]|\n(?!\s*\n))+\$\$)/g;

/** Runs `fn` on the prose only, so rules never touch code or math. */
function mapProse(text: string, fn: (prose: string) => string, protect = PROTECTED): string {
  return outsideFences(text, (chunk) =>
    chunk
      .split(protect)
      .map((part, i) => (i % 2 === 1 ? part : fn(part)))
      .join(""),
  );
}

// Web addresses: with a scheme (balanced parentheses belong to them), or "example.com/page".
const URL_CHAR = String.raw`[^\s()<>\[\]{}|"，。；：！？、（）【】「」“”‘’]`;
const URL_PATTERN = new RegExp(String.raw`(?:https?:\/\/|(?<![\w@.-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/)(?:${URL_CHAR}|\(${URL_CHAR}*\))*(?<![*_=.,;:!?])`, "gi");

/**
 * Roam reads "example.com/page#3" (no https://) as text plus a tag, which creates the page "3".
 * As a Markdown link the address stays the same, works, and makes no page (seen in Roam).
 */
function linkBareAddresses(text: string): string {
  return mapProse(text, (prose) =>
    prose.replace(URL_PATTERN, (url, offset: number) => {
      const inLink = prose.slice(0, offset).endsWith("](") || /^[^[\]\n]*\]\(/.test(prose.slice(offset + url.length));
      return /^https?:/i.test(url) || inLink || !/#[\w-]/.test(url) ? url : `[${url}](https://${url})`;
    }),
  );
}

/** Like mapProse, but `fn` sees a placeholder for each web address, so no rule can change a link. */
function mapText(text: string, fn: (prose: string) => string): string {
  return mapProse(text, (prose) => {
    const urls: string[] = [];
    const masked = prose.replace(URL_PATTERN, (url) => `\uE000${urls.push(url) - 1}`);
    return fn(masked).replace(/\uE000(\d+)/g, (match, i: string) => urls[Number(i)] ?? match);
  });
}

const DEFINITION = /^\s*\[\^?(\d+)\^?\]:\s*(https?:\/\/\S+)(?:\s+"([^"]*)")?\s*$/;
const SOURCE_LINE = /^\s*(?:\[(\d+)\]|(\d+)\.)\s+(?:\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(.*?)\s*[-—–:]?\s*(https?:\/\/\S+))\s*$/;
const SOURCES_HEADING = /^\s*(?:#{1,6}\s+)?(?:\*\*|__)?\s*(?:Sources|References|Citations|Learn more|来源|参考资料)\s*[:：]?\s*(?:\*\*|__)?\s*[:：]?\s*$/i;

/**
 * Finds where the citation numbers point: reference definitions (`[1]: https://url "Title"`,
 * Copilot/Bing and Markdown) and a source list at the very end of the text. A numbered list counts
 * as sources only under a heading such as "Sources"; otherwise it is the answer's own list.
 *
 * Source lines are set aside, not deleted: `restore` puts back those that nothing cited.
 */
function takeSources(input: string): { text: string; sources: Map<string, Source>; restore: (text: string, cited: Set<string>) => string } {
  const sources = new Map<string, Source>();
  const lines = segments(input).flatMap(({ code, lines: all }) => all.map((text) => ({ code, text })));
  const held = new Map<number, string>(); // line index → citation number
  const hold = (index: number, n: string, url: string, title?: string) => {
    if (sources.has(n)) return;
    sources.set(n, { url, title: title?.trim() || domain(url) });
    held.set(index, n);
  };
  lines.forEach(({ code, text }, index) => {
    const match = code ? null : DEFINITION.exec(text);
    if (match) hold(index, match[1], match[2], match[3]);
  });

  const tail: { index: number; match: RegExpExecArray | null }[] = [];
  let at = lines.length - 1;
  for (; at >= 0 && !lines[at].code; at--) {
    if (!lines[at].text.trim()) continue;
    const match = held.has(at) ? null : SOURCE_LINE.exec(lines[at].text);
    // "2. Set a timer [1](https://…)" is an item with a link in it, not a source.
    if (!held.has(at) && (!match || match[5]?.includes("]("))) break;
    tail.unshift({ index: at, match });
  }
  const heading = tail.length && at >= 0 && !lines[at].code && SOURCES_HEADING.test(lines[at].text) ? at : -1;
  for (const { index, match } of tail) if (match && (match[1] || heading >= 0)) hold(index, match[1] ?? match[2], match[4] ?? match[6], match[3] ?? match[5]);

  const mark = (index: number) => `\uE001${index}\uE001`;
  return {
    text: lines.map(({ text }, index) => (held.has(index) || index === heading ? mark(index) : text)).join("\n"),
    sources,
    restore: (text, cited) => {
      const gone = (index: number) => held.has(index) && cited.has(held.get(index)!);
      return text.replace(/\uE001(\d+)\uE001/g, (_, i: string) => {
        const index = Number(i);
        return (index === heading ? tail.every((line) => gone(line.index)) : gone(index)) ? "" : lines[index].text;
      });
    },
  };
}

const oneLine = (math: string) => `$$${math.trim().replace(/\s*\n\s*/g, " ")}$$`;

/** LaTeX → Roam's $$…$$ on one line; a line break would split the formula into two blocks. */
function convertMath(text: string, stats: CleanStats): string {
  const convert = (_: string, math: string) => {
    stats.math++;
    return oneLine(math);
  };
  const joined = mapProse(text, (prose) => prose.replace(/\$\$((?:[^$\n]|\n(?!\s*\n))+)\$\$/g, (_, math: string) => oneLine(math)), INLINE_CODE);
  return mapProse(joined, (prose) =>
    prose
      .replace(/\\\[([\s\S]+?)\\\]/g, convert)
      .replace(/\\\(([\s\S]+?)\\\)/g, convert)
      .replace(/(?<!\$)\$(?!\$)([^$\n]*\\[a-zA-Z][^$\n]*)(?<!\$)\$(?!\$)/g, convert),
  );
}

export function cleanMarkdown(input: string, options: CleanOptions, stats: CleanStats): string {
  const { text: body, sources, restore } = takeSources(normalize(input));
  const cited = new Set<string>();

  const render = (n: string, source: Source | undefined, label?: string): string => {
    stats.citations++;
    if (options.citations === "remove") return "";
    if (!source) return label ? ` (${label})` : `[${n}]`;
    if (options.citations === "inline") return ` ([${source.title}](${source.url}))`;
    return `[${sup(n)}](${source.url})`;
  };
  const cite = (n: string, label?: string): string => {
    cited.add(n);
    return render(n, sources.get(n), label);
  };

  // Math first: "x[1]" inside a formula is not a citation.
  let text = convertMath(body, stats);
  // Citation links from rich text (html.ts) carry their own address.
  text = text.replace(CITATION_LINK, (_, n: string, url: string) => render(n, { url, title: domain(url) }));
  text = mapProse(text, (prose) =>
    prose
      // ChatGPT: 【4†source】 / 【4:0†Title】
      .replace(/[^\S\n]?【(\d+)(?::\d+)?†([^】]*)】/g, (_, n: string, label: string) => cite(n, label && label !== "source" ? label : undefined))
      // Bing/Copilot: [^1^]
      .replace(/[^\S\n]?\[\^(\d+)\^\]/g, (_, n: string) => cite(n))
      // Markdown footnotes: [^1]
      .replace(/[^\S\n]?\[\^(\d+)\]/g, (match, n: string) => (sources.has(n) ? cite(n) : match))
      // reference-style links [text][1]
      .replace(/\[([^\]]+)\]\[(\d+)\]/g, (match, label: string, n: string) => {
        if (/^\d+$/.test(label)) return match; // "[1][2]" is a pair of citation markers
        const source = sources.get(n);
        if (!source) return match;
        cited.add(n);
        return `[${label}](${source.url})`;
      })
      // Perplexity/Gemini: [1][2] right after words (not links). Only numbers of known sources: grid[0][1] is text.
      .replace(/(\S)[^\S\n]?((?:\[\d+\])+)(?!\()/g, (match, before: string, group: string) => {
        const ns: string[] = group.match(/\d+/g) ?? [];
        if (!ns.some((n) => sources.has(n)) || ns.includes("0")) return match;
        return before + ns.map((n) => (sources.has(n) ? cite(n) : `[${n}]`)).join("");
      }),
  );
  text = restore(text, cited);

  if (options.protectTags) {
    text = mapText(linkBareAddresses(text), (prose) =>
      prose
        .replace(/(^|[^#])#(?=\d)/gm, (_, before: string) => {
          stats.protectedTags++;
          return `${before}＃`;
        })
        .replace(/([A-Za-z+])#(?=[\s,.;:)]|$)/gm, (_, letter: string) => {
          stats.protectedTags++;
          return `${letter}＃`;
        })
        .replace(/(\S)::(?=\S)/g, (_, before: string) => {
          stats.protectedTags++;
          return `${before}：:`;
        }),
    );
  }
  return outsideFences(text, (prose) => prose.replace(/\n{3,}/g, "\n\n")).trim();
}

/** Converts inline Markdown to Roam's inline syntax. A marker with a space inside it, as in "2 * 3 * 4", is an operator. */
export function toRoamInline(text: string): string {
  return mapText(text, (prose) =>
    prose
      .replace(/(?<![*\w])\*(?![*\s])([^*\n]*[^*\s])\*(?!\*)/g, "__$1__")
      .replace(/(?<![_\w])_(?![_\s])([^_\n]*[^_\s])_(?!_)/g, "__$1__")
      // "a==b and c==d" compares: a highlight has no letters right outside both ends.
      .replace(/(?<!=)==(?![=\s])([^=\n]*[^=\s])==(?!=)/g, (match, inner: string, at: number, all: string) => (/\w/.test(all[at - 1] ?? "") && /\w/.test(all[at + match.length] ?? "") ? match : `^^${inner}^^`)),
  );
}

interface Line {
  indent: number;
  kind: "heading" | "item" | "para" | "code" | "table" | "quote";
  text: string;
  heading?: number;
  rows?: string[][];
}

function splitRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function lex(markdown: string, stats: CleanStats): Line[] {
  const lines = markdown.split("\n");
  const out: Line[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;
    const indent = raw.length - raw.trimStart().length;
    const line = raw.trim();
    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      while (++i < lines.length && !closes(lines[i], fence[1])) body.push(lines[i].slice(Math.min(indent, lines[i].length - lines[i].trimStart().length)));
      out.push({ indent, kind: "code", text: `\`\`\`${fence[2]}\n${body.join("\n")}\n\`\`\`` });
      continue;
    }
    if (/^\|.*\|$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
      const rows = [splitRow(line)];
      i++;
      while (i + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[i + 1])) rows.push(splitRow(lines[++i]));
      stats.tables++;
      out.push({ indent, kind: "table", text: "{{[[table]]}}", rows });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      out.push({ indent, kind: "heading", text: heading[2].replace(/\s+#+\s*$/, ""), heading: Math.min(heading[1].length, 3) });
      continue;
    }
    const item = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      const task = /^\[( |x|X)\]\s+(.*)$/.exec(item[1]);
      out.push({ indent, kind: "item", text: task ? `${task[1] === " " ? "{{[[TODO]]}}" : "{{[[DONE]]}}"} ${task[2]}` : item[1] });
      continue;
    }
    if (/^>\s?/.test(line)) {
      out.push({ indent, kind: "quote", text: `> ${line.replace(/^>\s?/, "")}` });
      continue;
    }
    out.push({ indent, kind: "para", text: line });
  }
  return out;
}

function tableNode(rows: string[][]): RoamNode {
  const row = (cells: string[]): RoamNode => {
    const [first, ...rest] = cells;
    const node: RoamNode = { text: toRoamInline(first || " "), children: [] };
    if (rest.length) node.children.push(row(rest));
    return node;
  };
  return { text: "{{[[table]]}}", open: false, children: rows.map(row) };
}

/** Builds the block tree: headings own what follows them; list items nest by indentation. */
export function toRoamTree(markdown: string, stats: CleanStats): RoamNode[] {
  const roots: RoamNode[] = [];
  const headingStack: { level: number; node: RoamNode }[] = [];
  let listStack: { indent: number; node: RoamNode }[] = [];
  const container = () => (headingStack.length ? headingStack[headingStack.length - 1].node.children : roots);
  for (const line of lex(markdown, stats)) {
    if (line.kind === "heading") {
      listStack = [];
      const level = line.heading ?? 1;
      while (headingStack.length && headingStack[headingStack.length - 1].level >= level) headingStack.pop();
      const node: RoamNode = { text: toRoamInline(line.text), heading: level, children: [] };
      container().push(node);
      headingStack.push({ level, node });
      continue;
    }
    const node: RoamNode = line.kind === "table" ? tableNode(line.rows ?? []) : { text: line.kind === "code" ? line.text : toRoamInline(line.text), children: [] };
    if (line.kind === "item") {
      while (listStack.length && listStack[listStack.length - 1].indent >= line.indent) listStack.pop();
      (listStack.length ? listStack[listStack.length - 1].node.children : container()).push(node);
      listStack.push({ indent: line.indent, node });
    } else {
      // Belongs to the nearest item it is indented under, which may not be the last one.
      while (line.indent > 0 && listStack.length && listStack[listStack.length - 1].indent >= line.indent) listStack.pop();
      const parent = line.indent > 0 && listStack.length ? listStack[listStack.length - 1].node.children : container();
      parent.push(node);
      if (line.indent === 0) listStack = [];
    }
  }
  const count = (nodes: RoamNode[]): number => nodes.reduce((n, x) => n + 1 + count(x.children), 0);
  stats.blocks = count(roots);
  return roots;
}

export interface CleanResult {
  markdown: string;
  nodes: RoamNode[];
  stats: CleanStats;
}

export function cleanPaste(text: string, html: string, options: CleanOptions & { preferHtml: boolean }): CleanResult {
  const stats: CleanStats = { citations: 0, tables: 0, math: 0, protectedTags: 0, blocks: 0 };
  const source = options.preferHtml && html.trim() ? htmlOrText(html, text) : text;
  const markdown = cleanMarkdown(source, options, stats);
  return { markdown, nodes: toRoamTree(markdown, stats), stats };
}

function htmlOrText(html: string, text: string): string {
  try {
    const converted = htmlToMarkdown(html);
    return converted.trim() ? converted : text;
  } catch {
    return text;
  }
}

/** Serializes a tree back to an indented outline (for the preview). */
export function outline(nodes: RoamNode[], depth = 0): string {
  return nodes
    .map((n) => {
      const prefix = n.heading ? `${"#".repeat(n.heading)} ` : "";
      const own = `${"  ".repeat(depth)}- ${prefix}${n.text.replace(/\n/g, `\n${"  ".repeat(depth + 1)}`)}`;
      return n.children.length ? `${own}\n${outline(n.children, depth + 1)}` : own;
    })
    .join("\n");
}
