/**
 * Clipboard HTML → Markdown. AI chat apps put rich HTML on the clipboard; its <a> tags
 * carry the citation links exactly, which plain text often loses.
 */
const BLOCKS = new Set(["P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER"]);

function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ");
  if (!(node instanceof Element)) return "";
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
      return text ? `[${text}](${href})` : href;
    }
    case "SUP": {
      const link = node.querySelector("a[href^='http']");
      const n = (node.textContent ?? "").replace(/[^\d]/g, "");
      if (link && n) return `[${n}](${link.getAttribute("href")})`;
      return inner();
    }
    case "SCRIPT":
    case "STYLE":
    case "BUTTON":
    case "svg":
      return "";
    default:
      return inner();
  }
}

function list(element: Element, depth: number): string[] {
  const ordered = element.tagName === "OL";
  const lines: string[] = [];
  let index = Number(element.getAttribute("start") ?? 1);
  for (const item of element.children) {
    if (item.tagName !== "LI") continue;
    const nested = [...item.children].filter((c) => c.tagName === "UL" || c.tagName === "OL");
    const text = [...item.childNodes]
      .filter((c) => !(c instanceof Element && (c.tagName === "UL" || c.tagName === "OL")))
      .map((c) => (c instanceof Element && BLOCKS.has(c.tagName) ? inline(c) : inline(c)))
      .join("")
      .trim();
    const checkbox = item.querySelector<HTMLInputElement>(":scope > input[type=checkbox]");
    const marker = ordered ? `${index++}. ` : "- ";
    lines.push(`${"  ".repeat(depth)}${marker}${checkbox ? (checkbox.checked ? "[x] " : "[ ] ") : ""}${text}`);
    for (const child of nested) lines.push(...list(child, depth + 1));
  }
  return lines;
}

function table(element: Element): string[] {
  const rows = [...element.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("th, td")].map((cell) => inline(cell).trim().replace(/\|/g, "\\|")));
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
      out.push(`${"#".repeat(Number(tag[1]))} ${inline(node).trim()}`, "");
    } else if (tag === "UL" || tag === "OL") {
      flush();
      out.push(...list(node, 0), "");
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
    } else if (BLOCKS.has(tag)) {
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
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
