/**
 * AI-answer Markdown → a tree of Roam blocks: citations to links, tables to Roam tables,
 * LaTeX to $$…$$, inline Markdown to Roam syntax, stray #tags and :: neutralised.
 */
import { htmlToMarkdown } from "./html";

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

export function normalize(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/^(\s*)\t+/gm, (_, lead: string) => lead.replace(/\t/g, "  ") + "  ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Strong signals that the text is an AI answer whose citations Roam would mangle. */
export function hasAiSignals(text: string, html = ""): boolean {
  if (/【\d+†[^】]*】/.test(text)) return true;
  if (/\[\^\d+\^\]/.test(text)) return true;
  if (/^\s*\[\d+\]:\s*https?:\/\//m.test(text)) return true;
  const markers = text.match(/\[\d+\](?!\()/g)?.length ?? 0;
  if (markers >= 2 && /^\s*(?:\d+\.|\[\d+\]|-)\s+.*https?:\/\//m.test(text)) return true;
  if (/<sup[^>]*>\s*<a[^>]+href="https?:/i.test(html) || /<a[^>]+href="https?:[^"]*"[^>]*>\s*\[?\d+\]?\s*<\/a>/i.test(html)) return true;
  return false;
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

/** Splits text into code and prose segments so rules never touch code. */
function mapProse(text: string, fn: (prose: string) => string): string {
  const parts = text.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts.map((part, i) => (i % 2 === 1 ? part : fn(part))).join("");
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

export function cleanMarkdown(input: string, options: CleanOptions, stats: CleanStats): string {
  let text = normalize(input);
  const sources = new Map<string, Source>();

  // Reference definitions: "[1]: https://url "Title"" (Copilot/Bing, Markdown).
  text = text.replace(/^\s*\[(\d+)\]:\s*(https?:\/\/\S+)(?:\s+"([^"]*)")?\s*$/gm, (_, n: string, url: string, title?: string) => {
    sources.set(n, { url, title: title || domain(url) });
    return "";
  });
  // Trailing source lists: "1. Title — https://url" or "[1] https://url".
  text = text.replace(/^\s*(?:\[(\d+)\]|(\d+)\.)\s+(?:\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(.*?)\s*[-—:]?\s*(https?:\/\/\S+))\s*$/gm, (line, a?: string, b?: string, linkText?: string, linkUrl?: string, plain?: string, plainUrl?: string) => {
    const n = a ?? b ?? "";
    const url = linkUrl ?? plainUrl ?? "";
    if (!n || !url || !/\[\d+\]|\[\^\d+\^?\]|【\d+/.test(text)) return line;
    sources.set(n, { url, title: (linkText ?? plain ?? "").trim() || domain(url) });
    return "";
  });
  text = text.replace(/^\s*(Sources|References|Citations|Learn more|来源|参考资料)\s*:?\s*$/gim, "");

  const cite = (n: string, label?: string): string => {
    const source = sources.get(n);
    stats.citations++;
    if (options.citations === "remove") return "";
    if (!source) return label ? ` (${label})` : `[${n}]`;
    if (options.citations === "inline") return ` ([${source.title}](${source.url}))`;
    return `[${sup(n)}](${source.url})`;
  };

  text = mapProse(text, (prose) =>
    prose
      // ChatGPT: 【4†source】 / 【4:0†Title】
      .replace(/\s?【(\d+)(?::\d+)?†([^】]*)】/g, (_, n: string, label: string) => cite(n, label && label !== "source" ? label : undefined))
      // Bing/Copilot: [^1^]  Markdown footnotes: [^1]
      .replace(/\s?\[\^(\d+)\^?\]/g, (_, n: string) => cite(n))
      // reference-style links [text][1]
      .replace(/\[([^\]]+)\]\[(\d+)\]/g, (match, label: string, n: string) => {
        if (/^\d+$/.test(label)) return match; // "[1][2]" is a pair of citation markers
        const source = sources.get(n);
        return source ? `[${label}](${source.url})` : match;
      })
      // Perplexity/Gemini: [1][2] right after words (not links)
      .replace(/(\S)\s?((?:\[\d+\])+)(?!\()/g, (match, before: string, group: string) => {
        if (!sources.size && !/\[\d+\]\[\d+\]/.test(group)) return match;
        const ns = group.match(/\d+/g) ?? [];
        return before + ns.map((n) => cite(n)).join("");
      }),
  );

  // Inline math → Roam $$…$$
  text = mapProse(text, (prose) =>
    prose
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => {
        stats.math++;
        return `$$${m.trim()}$$`;
      })
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, m: string) => {
        stats.math++;
        return `$$${m.trim()}$$`;
      })
      .replace(/(?<!\$)\$(?!\$)([^$\n]*\\[a-zA-Z][^$\n]*)(?<!\$)\$(?!\$)/g, (_, m: string) => {
        stats.math++;
        return `$$${m.trim()}$$`;
      }),
  );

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
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

/** Converts inline Markdown to Roam's inline syntax. */
export function toRoamInline(text: string): string {
  return mapText(text, (prose) =>
    prose
      .replace(/(?<![*\w])\*(?!\*)([^*\n]+?)\*(?!\*)/g, "__$1__")
      .replace(/(?<![_\w])_(?!_)([^_\n]+?)_(?!_)/g, "__$1__")
      .replace(/==([^=\n]+)==/g, "^^$1^^"),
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
    const fence = /^```([\w+-]*)\s*$/.exec(line);
    if (fence) {
      const body: string[] = [];
      while (++i < lines.length && !/^\s*```\s*$/.test(lines[i])) body.push(lines[i].slice(Math.min(indent, lines[i].length - lines[i].trimStart().length)));
      out.push({ indent, kind: "code", text: `\`\`\`${fence[1]}\n${body.join("\n")}\n\`\`\`` });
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
