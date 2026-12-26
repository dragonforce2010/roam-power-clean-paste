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
        "  - Use **small batches** and [flow metrics](https://example.com/flow)[1](https://example.com/src).",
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
