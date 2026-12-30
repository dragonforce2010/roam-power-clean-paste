import { describe, expect, it } from "vitest";
import { cleanPaste, hasAiSignals, outline, type CleanOptions } from "../src/clean";

const opts: CleanOptions & { preferHtml: boolean } = { citations: "superscript", protectTags: true, preferHtml: true };
const run = (text: string, html = "", o: Partial<typeof opts> = {}) => cleanPaste(text, html, { ...opts, ...o });

// Fictional samples written in the style of each product's copy output.
const CHATGPT = `## Quick answer

The **Pomodoro technique** uses 25-minute focus blocks【3†source】 followed by short breaks【5:0†Cirillo 2006】.

### How to start
1. Pick *one* task
2. Set a timer
   - Phone timers work
3. Work until it rings

\`\`\`python
for i in range(4):
    focus(25)
\`\`\``;

const COPILOT = `Roam Research is an outliner for networked thought [^1^]. It supports block references [^2^] and daily notes.

[1]: https://roamresearch.com/ "Roam Research"
[2]: https://example.org/roam-guide "A Roam guide"`;

const PERPLEXITY = `Spaced repetition improves long-term retention[1][2]. Interleaving also helps[2].

Sources
[1] Learning science review https://example.edu/retention
[2] https://example.org/interleaving`;

const CLAUDE = `# Comparing outliners

| Tool | Price | Offline |
|------|-------|---------|
| Roam | $15 | No |
| Logseq | Free | Yes |

The growth rate is \\(r = \\frac{\\Delta n}{n}\\) and the total cost is $5 and $10 respectively. Euler: $e^{i\\pi} + 1 = 0$.

- [ ] Try the trial
- [x] Read the docs
> Note: prices change.`;

describe("detecting AI citations (FR-2, AC-2)", () => {
  it("flags ChatGPT, Copilot, Perplexity and HTML citations", () => {
    expect(hasAiSignals(CHATGPT)).toBe(true);
    expect(hasAiSignals(COPILOT)).toBe(true);
    expect(hasAiSignals(PERPLEXITY)).toBe(true);
    expect(hasAiSignals("plain", '<p>Text<sup><a href="https://x.org">1</a></sup></p>')).toBe(true);
  });

  it("leaves ordinary text, lists and code alone", () => {
    expect(hasAiSignals("Buy milk and call Ann about the [1] item")).toBe(false);
    expect(hasAiSignals("## Notes\n- one\n- two")).toBe(false);
    expect(hasAiSignals("arr[0] + arr[1] in code")).toBe(false);
  });
});

describe("cleaning samples (AC-1)", () => {
  it("ChatGPT: headings own their content, markers become links or labels, code kept", () => {
    const result = run(CHATGPT);
    expect(outline(result.nodes)).toBe(
      [
        "- ## Quick answer",
        "  - The **Pomodoro technique** uses 25-minute focus blocks[3] followed by short breaks (Cirillo 2006).",
        "  - ### How to start",
        "    - Pick __one__ task",
        "    - Set a timer",
        "      - Phone timers work",
        "    - Work until it rings",
        "    - ```python",
        "      for i in range(4):",
        "          focus(25)",
        "      ```",
      ].join("\n"),
    );
    expect(result.stats.citations).toBe(2);
  });

  it("Copilot: [^n^] markers become superscript links from the reference definitions", () => {
    const result = run(COPILOT);
    expect(outline(result.nodes)).toBe("- Roam Research is an outliner for networked thought[¹](https://roamresearch.com/). It supports block references[²](https://example.org/roam-guide) and daily notes.");
    expect(run(COPILOT, "", { citations: "inline" }).nodes[0].text).toContain("thought ([Roam Research](https://roamresearch.com/))");
    expect(run(COPILOT, "", { citations: "remove" }).nodes[0].text).toBe("Roam Research is an outliner for networked thought. It supports block references and daily notes.");
  });

  it("Perplexity: [1][2] markers resolve against the trailing source list", () => {
    const result = run(PERPLEXITY);
    expect(result.nodes.map((n) => n.text)).toEqual([
      "Spaced repetition improves long-term retention[¹](https://example.edu/retention)[²](https://example.org/interleaving). Interleaving also helps[²](https://example.org/interleaving).",
    ]);
  });

  it("Claude: tables become Roam tables, LaTeX becomes $$…$$, money stays, tasks and quotes convert", () => {
    const result = run(CLAUDE);
    const tree = outline(result.nodes);
    expect(tree).toContain("- # Comparing outliners\n  - {{[[table]]}}\n    - Tool\n      - Price\n        - Offline\n    - Roam\n      - $15\n        - No");
    expect(tree).toContain("$$r = \\frac{\\Delta n}{n}$$");
    expect(tree).toContain("total cost is $5 and $10 respectively");
    expect(tree).toContain("$$e^{i\\pi} + 1 = 0$$");
    expect(tree).toContain("- {{[[TODO]]}} Try the trial");
    expect(tree).toContain("- {{[[DONE]]}} Read the docs");
    expect(tree).toContain("- > Note: prices change.");
    expect(result.stats).toMatchObject({ tables: 1, math: 2 });
  });

  it("Gemini HTML: prefers the clipboard HTML and keeps its links (FR-5)", () => {
    const html = `<h2>Summary</h2><p>Use <b>small batches</b> and <a href="https://example.com/flow">flow metrics</a><sup><a href="https://example.com/src">1</a></sup>.</p><ul><li>Limit WIP<ul><li>3 items</li></ul></li><li>Review weekly</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`;
    const result = run("Summary Use small batches and flow metrics 1.", html);
    expect(outline(result.nodes)).toBe(
      [
        "- ## Summary",
        "  - Use **small batches** and [flow metrics](https://example.com/flow)[¹](https://example.com/src).",
        "  - Limit WIP",
        "    - 3 items",
        "  - Review weekly",
        "  - {{[[table]]}}",
        "    - A",
        "      - B",
        "    - 1",
        "      - 2",
      ].join("\n"),
    );
  });
});

describe("protecting the graph (FR-8, AC-3, AC-10)", () => {
  it("neutralises #numbers, C#-style tags and :: without touching headings or code", () => {
    const result = run("#1 priority is C# and F#, see issue #42.\nstd::vector is fine in `std::vector` and `#1`\n## Real heading");
    const tree = outline(result.nodes);
    expect(tree).toContain("＃1 priority is C＃ and F＃, see issue ＃42.");
    expect(tree).toContain("std：:vector is fine in `std::vector` and `#1`");
    expect(tree).toContain("- ## Real heading");
    expect(result.stats.protectedTags).toBe(5);
    expect(run("#1 priority", "", { protectTags: false }).nodes[0].text).toBe("#1 priority");
  });

  // Regression, Depot PR #1580: the junk-page protection rewrote "#" inside web addresses.
  it("leaves web addresses alone", () => {
    const links = [
      "https://example.com/page#3",
      "[guide](https://example.com/a_(b)#2-setup)",
      "[guide](example.com/page#3)",
      "[example.com/page#3](https://example.com/page#3)",
      "example.com/page",
      "https://example.com/std::vector#1",
      "https://example.com/_draft_/x?a==b==c",
    ];
    const result = run(links.map((link) => `See ${link} now`).join("\n\n"));
    expect(result.nodes.map((n) => n.text)).toEqual(links.map((link) => `See ${link} now`));
    expect(result.stats.protectedTags).toBe(0);
  });

  // Seen in Roam: a bare "example.org/page#4" is not a link there, and creates the page "4".
  it("turns an address without https:// into a link when its # would create a page", () => {
    expect(run("See example.com/page#3, or example.com/docs#setup.").nodes[0].text).toBe("See [example.com/page#3](https://example.com/page#3), or [example.com/docs#setup](https://example.com/docs#setup).");
    expect(run("See example.com/page#3", "", { protectTags: false }).nodes[0].text).toBe("See example.com/page#3");
  });

  it("does not take table borders or component braces for part of an address", () => {
    const table = run("|Link|Lang|\n|---|---|\n|example.com/page#3|C# |").nodes[0].children[1];
    expect([table.text, table.children[0].text]).toEqual(["[example.com/page#3](https://example.com/page#3)", "C＃"]);
    expect(run("{{[[iframe]]: example.com/page#3}}").nodes[0].text).toMatch(/\}\}$/);
  });

  it("still protects text around a web address, and keeps formatting that spans one", () => {
    const text = run("#1 (https://example.com/p#1), then #2 and [issue #4](https://example.com/i#4)\n\n*see https://example.com/p#1 first*\n\n参见 https://example.com/p#1，#5 优先").nodes.map((n) => n.text);
    expect(text[0]).toBe("＃1 (https://example.com/p#1), then ＃2 and [issue ＃4](https://example.com/i#4)");
    expect(text[1]).toBe("__see https://example.com/p#1 first__");
    expect(text[2]).toBe("参见 https://example.com/p#1，＃5 优先");
  });

  it("removes zero-width characters and normalises mixed indentation", () => {
    const result = run("- a​b\n\t- tab child\n    - four-space grandchild");
    expect(outline(result.nodes)).toBe("- ab\n  - tab child\n    - four-space grandchild");
  });
});

// Roam Depot PR #1580, second review: the source-list rule ran on the whole answer and deleted content.
describe("source lists never eat content (#1580)", () => {
  const texts = (text: string, o: Partial<typeof opts> = {}) => run(text, "", o).nodes.map((n) => n.text);

  it("keeps numbered items that end in a link or a linked citation", () => {
    const answer = [
      "Pick a tool[1] and start[2].",
      "",
      "1. Read the [setup guide](https://example.com/setup)",
      "2. Install it from https://example.com/install",
      "3. Take breaks [2](https://example.com/breaks)",
      "",
      "Then review weekly.",
      "",
      "Sources",
      "[1] Tool overview https://example.org/tools",
      "[2] https://example.org/start",
    ].join("\n");
    expect(texts(answer)).toEqual([
      "Pick a tool[¹](https://example.org/tools) and start[²](https://example.org/start).",
      "Read the [setup guide](https://example.com/setup)",
      "Install it from https://example.com/install",
      "Take breaks [2](https://example.com/breaks)",
      "Then review weekly.",
    ]);
  });

  it("does not take a numbered list at the end for sources without a heading", () => {
    expect(texts("Do this[1]:\n\n1. Install from https://example.com/a\n2. Run https://example.com/b")).toEqual(["Do this[1]:", "Install from https://example.com/a", "Run https://example.com/b"]);
  });

  it("uses a numbered list at the end under a Sources heading, whatever the heading looks like", () => {
    for (const heading of ["Sources", "**Sources:**", "## References", "参考资料："]) expect(texts(`Fact[1][2].\n\n${heading}\n1. [One](https://example.org/1)\n2. Two — https://example.org/2`)).toEqual(["Fact[¹](https://example.org/1)[²](https://example.org/2)."]);
  });

  it("keeps sources that are not cited, with their heading", () => {
    expect(texts("Fact[1].\n\nSources\n[1] One https://example.org/1\n[2] Two https://example.org/2")).toEqual(["Fact[¹](https://example.org/1).", "Sources", "[2] Two https://example.org/2"]);
    expect(texts('Fact [^1^].\n\n[1]: https://example.org/1\n[2]: https://example.org/2 "Two"')).toEqual(["Fact[¹](https://example.org/1).", '[2]: https://example.org/2 "Two"']);
    expect(texts("[1]: https://example.org/1\n[2]: https://example.org/2")).toEqual(["[1]: https://example.org/1", "[2]: https://example.org/2"]);
  });

  it("reference definitions win over a list that reuses their numbers", () => {
    const answer = "Fact[1].\n\n[1]: https://example.org/right\n\nReferences\n1. [Other](https://example.org/wrong)";
    expect(texts(answer)).toEqual(["Fact[¹](https://example.org/right).", "References", "[Other](https://example.org/wrong)"]);
  });

  it("keeps a line that only says Sources in the middle, sources without a link, and code", () => {
    expect(texts("Sources\n\nThe river has two[1][2].\n\n[1] A printed atlas, 1998\n[2] Map https://example.org/map")).toEqual(["Sources", "The river has two[1][²](https://example.org/map).", "[1] A printed atlas, 1998"]);
    const code = "```\n[1]: https://example.org/in-code\n```";
    expect(texts(`Fact[1][2].\n\n${code}`)).toEqual(["Fact[1][2].", code]);
  });
});

describe("rich text and blocks inside lists (#1580)", () => {
  const CITED = `<p>Plain fact<sup><a href="https://example.com/a">1</a><a href="https://example.com/b">2</a></sup>, <a href="https://example.com/c">[3]</a> in <a href="https://example.com/2024">2024</a>.</p>`;

  it("applies the Citations setting to rich-text citations, not to ordinary links", () => {
    const text = (citations: CleanOptions["citations"]) => run("x", CITED, { citations }).nodes[0].text;
    expect(text("superscript")).toBe("Plain fact[¹](https://example.com/a)[²](https://example.com/b),[³](https://example.com/c) in [2024](https://example.com/2024).");
    expect(text("inline")).toBe("Plain fact ([example.com](https://example.com/a)) ([example.com](https://example.com/b)), ([example.com](https://example.com/c)) in [2024](https://example.com/2024).");
    expect(text("remove")).toBe("Plain fact, in [2024](https://example.com/2024).");
    expect(run("x", CITED).stats.citations).toBe(3);
  });

  it("keeps code blocks, paragraphs and line breaks inside HTML list items", () => {
    const html = `<ol><li><p>Install it:</p><pre><code class="language-sh">if x; then\n  npm i\n\nfi\n</code></pre><p>Then restart.</p></li><li>One<br>two<ul><li>sub</li></ul></li></ol><p>Done</p>`;
    expect(outline(run("x", html).nodes)).toBe(["- Install it:", "  - ```sh", "    if x; then", "      npm i", "    ", "    fi", "    ```", "  - Then restart.", "- One", "  - two", "  - sub", "- Done"].join("\n"));
  });

  it("keeps code blocks inside Markdown lists, with tabs, blank lines and any language name", () => {
    const text = "1. Build:\n\n   ```c++ title=\"a b\"\n   all:\n   \tcc x[1]\n\n\n   \tcc $$y\n   ```\n   and run\n2. Test\n   - deep\n   after deep";
    const nodes = run(text).nodes;
    expect(nodes.map((n) => n.text)).toEqual(["Build:", "Test"]);
    expect(nodes[0].children.map((n) => n.text)).toEqual(["```c++\nall:\n\tcc x[1]\n\n\n\tcc $$y\n```", "and run"]);
    expect(nodes[1].children.map((n) => n.text)).toEqual(["deep", "after deep"]);
  });

  it("puts multi-line math on one line and leaves subscripts alone", () => {
    const nodes = run("Total:\n\\[\n\\hat{x}_{i} + \\hat{y}_{j}\n= a_1 * b_2 * c[1]\n\\]\n\n$$\n\\sum_{i} z_{i}\n$$\n\nInline \\(\\bar{a}_{1} \\bar{b}_{2}\\) and _emphasis_.").nodes;
    expect(nodes.map((n) => n.text)).toEqual(["Total:", "$$\\hat{x}_{i} + \\hat{y}_{j} = a_1 * b_2 * c[1]$$", "$$\\sum_{i} z_{i}$$", "Inline $$\\bar{a}_{1} \\bar{b}_{2}$$ and __emphasis__."]);
  });
});

// Depot PR #1580, third review: nested lists were dropped, wrapped HTML became one block, and
// "Remove citation markers" deleted ordinary text.
describe("third review (#1580)", () => {
  const html = (source: string) => outline(cleanPaste("", source, { citations: "superscript", protectTags: true, preferHtml: true }).nodes);
  const text = (source: string, citations: "superscript" | "inline" | "remove" = "remove") => outline(cleanPaste(source, "", { citations, protectTags: true, preferHtml: true }).nodes);

  it("keeps a list that sits directly inside a list", () => {
    expect(html("<ul><li>one</li><ul><li>nested</li><ul><li>deep</li></ul></ul><li>two</li></ul>")).toBe("- one\n  - nested\n    - deep\n- two");
    expect(html("<ol><li>one</li><ol><li>a</li><li>b</li></ol><li>two</li></ol>")).toBe("- one\n  - a\n  - b\n- two");
    expect(html("<ul><ul><li>only nested</li></ul><li>after</li></ul>")).toBe("- only nested\n- after");
    expect(html("<ul><div><li>wrapped</li></div><p>loose</p></ul>")).toBe("- wrapped\n- loose");
  });

  it("splits block content inside a tag it does not know into blocks", () => {
    const inside = "<h2>Plan</h2><p>First.</p><p>Second.</p><ul><li>a</li><li>b</li></ul>";
    const expected = "- ## Plan\n  - First.\n  - Second.\n  - a\n  - b";
    for (const [open, close] of [["<b style='font-weight:normal'>", "</b>"], ["<my-answer>", "</my-answer>"], ["<span><font>", "</font></span>"], ["<details>", "</details>"]]) expect(html(`${open}${inside}${close}`)).toBe(expected);
    expect(html("before <my-tag>inline</my-tag> after <b>bold</b>")).toBe("- before inline after **bold**");
    expect(html("<li>one</li><li>two</li>")).toBe("- one\n- two");
    expect(html("<button><div>Copy</div></button><p>text</p>")).toBe("- text");
  });

  it("keeps the address of a link around blocks", () => {
    expect(html("<a href='https://a.io/x'><h3>Title</h3></a>")).toBe("- [Title](https://a.io/x)");
    expect(html("<a href='https://a.io/x'><h3>Title</h3><p>Summary</p></a>")).toBe("- ### Title\n  - Summary\n  - https://a.io/x");
  });

  it("keeps the words of paragraphs apart in table cells", () => {
    expect(html("<table><tr><th>A</th><th>B</th></tr><tr><td><p>one</p><p>two</p></td><td>x<br>y</td></tr></table>")).toContain("- one two\n    - x y");
  });

  it("removes [n] only when a source with that number is known", () => {
    expect(text("Read grid[0][1] and rows[2][3].")).toBe("- Read grid[0][1] and rows[2][3].");
    expect(text("Read [^1] in the pattern.")).toBe("- Read [^1] in the pattern.");
    const sources = "\n\n[1]: https://a.io/x\n[2]: https://b.io/y";
    expect(text(`Fact[1][2]. Read grid[0][1], see[7].${sources}`)).toBe("- Fact. Read grid[0][1], see[7].");
    expect(text("Fact[^1].\n\n[^1]: https://a.io/x")).toBe("- Fact.");
    expect(text(`Read grid[0][1].${sources}`, "superscript")).toContain("- Read grid[0][1].");
  });

  it("keeps joiners in emoji and Persian words, and drops stray ones", () => {
    expect(text("Family 👨‍👩‍👧 ❤️‍🔥 می‌خواهم")).toBe("- Family 👨‍👩‍👧 ❤️‍🔥 می‌خواهم");
    expect(text("a\u200Db \u200Cword\u200D end")).toBe("- ab word end");
  });
});

// Depot PR #1580, approval notes: KaTeX pasted three times over, operators became formatting, and
// footnotes or numbers with a link started automatic cleaning.
describe("approval notes (#1580)", () => {
  const html = (source: string) => outline(run("", source).nodes);
  const text = (source: string) => outline(run(source).nodes);
  const katex = (tex: string, seen: string) =>
    `<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>${seen}</mi></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base"><span class="mord">${seen}</span></span></span></span>`;
  const display = (tex: string, seen: string) => `<span class="katex-display">${katex(tex, seen)}</span>`;

  it("pastes a KaTeX formula once, from its TeX", () => {
    const result = run("", `<p>Rate ${katex("r = \\frac{1}{n}", "r=1n")} per step.</p>`);
    expect(outline(result.nodes)).toBe("- Rate $$r = \\frac{1}{n}$$ per step.");
    expect(result.stats.math).toBe(1);
    expect(html(`<ul><li><b>${katex("a &lt; b_1 * c_2", "a<b")}</b></li></ul>`)).toBe("- **$$a < b_1 * c_2$$**");
    expect(html(`<table><tr><th>F</th></tr><tr><td>${katex("|x| + \\|y\\|", "x")}</td></tr></table>`)).toContain("- $$|x| + \\|y\\|$$");
    expect(html(`<p>Bare <math><semantics><mi>x</mi><annotation encoding="application/x-tex">x^2</annotation></semantics></math></p>`)).toBe("- Bare $$x^2$$");
  });

  it("gives a display formula a block of its own", () => {
    expect(html(`<p>Total:${display("\\sum_i\n  z_i", "z")}where z is known.</p>`)).toBe("- Total:\n- $$\\sum_i z_i$$\n- where z is known.");
    expect(html(`<div><span>Total:${display("x", "x")}</span></div>`)).toBe("- Total:\n- $$x$$");
  });

  it("keeps what it can of a formula without TeX", () => {
    expect(html(`<p>Rate <span class="katex"><span class="katex-html">r=1</span></span></p>`)).toBe("- Rate r=1");
  });

  it("formats only markers with text right inside them", () => {
    for (const plain of ["2 * 3 * 4", "a == b and c == d", "a==b and c==d", "a === b === c", "a===b===c", "x _ y _ z", "*p + *q", "5 *3 * 2"]) expect(text(plain)).toBe(`- ${plain}`);
    expect(text("*one* and *two words*, _three_, ==four== and ==five six==.")).toBe("- __one__ and __two words__, __three__, ^^four^^ and ^^five six^^.");
    expect(text("*a* 2 * 3 (==b==) 重点==中文==内容")).toBe("- __a__ 2 * 3 (^^b^^) 重点^^中文^^内容");
    expect(html("<p>pre<mark>fix</mark> <i>x</i></p>")).toBe("- pre^^fix^^ __x__");
  });

  it("does not take footnotes or numbers with a link for AI citations", () => {
    const wiki = (n: number) => `<sup id="cite_ref-${n}" class="reference"><a href="https://en.wikipedia.org/wiki/Outliner#cite_note-Smith-${n}"><span class="cite-bracket">[</span>${n}<span class="cite-bracket">]</span></a></sup>`;
    expect(hasAiSignals("An outliner[1] is a tool.[2]", `<p>An outliner${wiki(1)} is a tool.${wiki(2)}</p>`)).toBe(false);
    expect(hasAiSignals("Note 1", '<p>Note<sup><a href="https://example.com/post#fn:1">1</a></sup></p>')).toBe(false);
    expect(hasAiSignals("Issue 42", '<p>Issue <a href="https://example.com/issues/42">42</a> from <a href="https://example.com/2024">2024</a></p>')).toBe(false);
    expect(hasAiSignals("Tool", '<p>Tool<sup><a href="https://example.com/legal">TM</a></sup></p>')).toBe(false);
  });

  it("still finds linked citations", () => {
    for (const link of ['<sup><a href="https://a.io/x">1</a></sup>', '<sup class="c"><span><a class="d" href="https://a.io/x"><span>12</span></a></span></sup>', '<a href="https://a.io/x">[3]</a>', '<sup><a href="https://a.io/x#:~:text=since%202024">1</a></sup>', '<sup><a href="https://a.io/x.pdf#page=12">1</a></sup>', '<sup><a href="https://a.io/x#results">1</a></sup>'])
      expect(hasAiSignals("Fact", `<p>Fact${link}</p>`)).toBe(true);
  });
});
