/**
 * Clipboard HTML → Markdown. AI chat apps put rich HTML on the clipboard; its <a> tags
 * carry the citation links exactly, which plain text often loses.
 */
const BLOCKS = new Set(["P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE", "NAV", "FIGURE", "FIGCAPTION", "DETAILS", "SUMMARY", "DL", "DT", "DD", "ADDRESS", "LI"]);
const BLOCK_CONTENT = [...BLOCKS, "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "PRE", "TABLE", "BLOCKQUOTE", "HR", ".katex-display"].join(",");
/** Never opened up as blocks: dropped by `inline`, or meaningful as one piece. */
const ATOMIC = new Set(["SCRIPT", "STYLE", "BUTTON", "svg", "CODE", "SUP"]);

/** The TeX of a KaTeX or MathML formula. The rest of it is the same formula again, drawn for the screen. */
const texOf = (element: Element) => (element.matches(".katex, math") ? (element.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.replace(/\s+/g, " ").trim() ?? "") : "");

/** A numbered citation with its address, for clean.ts to write in the chosen citation style. */
export const CITATION_LINK = /[^\S\n]?\uE002(\d+)\uE002([^\uE002]*)\uE002/g;

function citation(label: string | null, href: string | null): string | null {
  const n = /^\s*\[?(\d+)\]?\s*$/.exec(label ?? "")?.[1];
  return n && href && /^https?:/.test(href) ? `\uE002${n}\uE002${href}\uE002` : null;
}

/**
 * Whether rich text has citations that link to their source: a superscript number or "[1]". A link
 * to a numbered anchor (Wikipedia's "#cite_note-1", "#fn:1") is a footnote of an ordinary page.
 */
export function hasCitationLinks(html: string): boolean {
  if (!/<a[^>]+href="https?:/i.test(html)) return false;
  return [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("a[href]")].some((link) => {
    const label = link.textContent?.trim() ?? "";
    const href = link.getAttribute("href") ?? "";
    return (!!link.closest("sup") || /^\[\d+\]$/.test(label)) && !!citation(label, href) && !/#[^=]*\d$/.test(href);
  });
}

function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ");
  if (!(node instanceof Element)) return "";
  const tex = texOf(node);
  if (tex) return `\\(${tex}\\)`;
  const tag = node.tagName;
  const inner = () => [...node.childNodes].map(inline).join("");
  switch (tag) {
    case "STRONG":
    case "B": {
      const text = inner().trim();
      return text ? `**${text}**` : "";
    }
    case "EM":
    case "I": {
      const text = inner().trim();
      return text ? `*${text}*` : "";
    }
    case "S":
    case "DEL":
      return `~~${inner().trim()}~~`;
    case "MARK":
      return `==${inner().trim()}==`;
    case "CODE":
      return `\`${node.textContent ?? ""}\``;
    case "BR":
      return "\n";
    case "IMG": {
      const src = node.getAttribute("src") ?? "";
      return /^https?:/.test(src) ? `![${node.getAttribute("alt") ?? ""}](${src})` : "";
    }
    case "A": {
      const href = node.getAttribute("href") ?? "";
      const text = inner().trim();
      if (!/^https?:|^mailto:/.test(href)) return text;
      if (/^\[\d+\]$/.test(text)) return citation(text, href) ?? "";
      return text ? `[${text}](${href})` : href;
    }
    case "SUP": {
      const links = [...node.querySelectorAll("a[href^='http']")].map((a) => citation(a.textContent, a.getAttribute("href")));
      return links.length && links.every(Boolean) ? links.join("") : inner();
    }
    case "SCRIPT":
    case "STYLE":
    case "BUTTON":
    case "svg":
      return "";
    default:
      return BLOCKS.has(tag) ? ` ${inner()} ` : inner(); // in a table cell or a heading, paragraphs stay apart
  }
}

/**
 * Each item's content is a small document of its own: the first paragraph follows the marker, the
 * rest is indented under it. A list directly inside a list belongs under the item before it.
 */
function list(element: Element): string[] {
  const ordered = element.tagName === "OL";
  const lines: string[] = [];
  let index = Number(element.getAttribute("start") ?? 1);
  const add = (item: Element) => {
    if (item.tagName === "UL" || item.tagName === "OL") {
      lines.push(...list(item).map((line) => `  ${line}`));
      return;
    }
    if (item.tagName !== "LI" && item.querySelector("li")) {
      for (const child of item.children) add(child); // items inside a wrapper
      return;
    }
    const content = (item.tagName === "LI" || BLOCKS.has(item.tagName) ? blocks(item) : [inline(item).trim()]).join("\n").replace(/\n+$/, "").split("\n");
    if (item.tagName !== "LI" && !content.join("").trim()) return;
    const checkbox = item.querySelector<HTMLInputElement>(":scope > input[type=checkbox]");
    const marker = `${ordered ? `${index++}.` : "-"} ${checkbox ? (checkbox.checked ? "[x] " : "[ ] ") : ""}`;
    const startsWithText = !/^(```|\||#{1,6} |> |- |\d+\. )/.test(content[0]);
    if (startsWithText) lines.push(`${marker}${content.shift()}`);
    lines.push(...content.map((line) => `  ${line}`));
  };
  for (const item of element.children) add(item);
  return lines;
}

function table(element: Element): string[] {
  const rows = [...element.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("th, td")].map((cell) => inline(cell).replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")));
  if (!rows.length) return [];
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array.from({ length: width - r.length }, () => "")];
  return [`| ${pad(rows[0]).join(" | ")} |`, `| ${Array.from({ length: width }, () => "---").join(" | ")} |`, ...rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`)];
}

function blocks(parent: Element): string[] {
  const out: string[] = [];
  let paragraph = "";
  const flush = () => {
    if (paragraph.trim()) out.push(paragraph.trim(), "");
    paragraph = "";
  };
  for (const node of parent.childNodes) {
    if (!(node instanceof Element)) {
      paragraph += inline(node);
      continue;
    }
    const tag = node.tagName;
    if (/^H[1-6]$/.test(tag)) {
      flush();
      out.push(`${"#".repeat(Number(tag[1]))} ${inline(node).replace(/\s+/g, " ").trim()}`, "");
    } else if (tag === "UL" || tag === "OL") {
      flush();
      out.push(...list(node), "");
    } else if (tag === "PRE") {
      flush();
      const code = node.querySelector("code");
      const lang = /language-([\w+-]+)/.exec(code?.className ?? node.className)?.[1] ?? "";
      out.push(`\`\`\`${lang}`, (code ?? node).textContent?.replace(/\n$/, "") ?? "", "```", "");
    } else if (tag === "TABLE") {
      flush();
      out.push(...table(node), "");
    } else if (tag === "BLOCKQUOTE") {
      flush();
      out.push(...blocks(node).filter(Boolean).map((line) => `> ${line}`), "");
    } else if (tag === "HR") {
      flush();
    } else if (tag === "A" && node.querySelector(BLOCK_CONTENT)) {
      // A link around one block stays a link; around several, the address follows them.
      const content = blocks(node);
      if (content.filter(Boolean).length < 2) paragraph += inline(node);
      else {
        flush();
        const href = node.getAttribute("href") ?? "";
        out.push(...content, ...(/^https?:|^mailto:/.test(href) ? [href, ""] : []));
      }
    } else if (BLOCKS.has(tag) || node.matches(".katex-display") || (!ATOMIC.has(tag) && node.querySelector(BLOCK_CONTENT))) {
      flush();
      out.push(...blocks(node));
    } else paragraph += inline(node);
  }
  flush();
  return out;
}

export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return blocks(doc.body)
    .join("\n")
    .trim();
}
