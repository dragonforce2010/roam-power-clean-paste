import { describe, expect, it } from "vitest";
import { cleanPaste } from "../src/clean";
import { decide } from "../src/intercept";
import { insertNodes, pasteRaw, undoInsert } from "../src/writer";
import { FakeGraph } from "./shared/fake-graph";

const nodes = (text: string) => cleanPaste(text, "", { citations: "superscript", protectTags: true, preferHtml: true }).nodes;

describe("inserting (FR-9, FR-10, AC-4)", () => {
  it("reuses an empty target block, adds the rest after it, and undo restores everything", async () => {
    const g = new FakeGraph();
    const p = g.page("P", ["before", "", "after"]);
    const target = g.children(p)[1].uid;
    const record = await insertNodes(g, target, nodes("## Title\nIntro line\n- point\n\nTail paragraph\n\n# Next section"));
    expect(g.childTexts(p)).toEqual(["before", "Title", "Next section", "after"]);
    expect(g.block(target)?.heading).toBe(2);
    expect(g.childTexts(target)).toEqual(["Intro line", "point", "Tail paragraph"]);
    await undoInsert(g, record);
    expect(g.childTexts(p)).toEqual(["before", "", "after"]);
    expect(g.block(target)?.heading).toBeNull();
    expect(g.childTexts(target)).toEqual([]);
  });

  it("collapses table blocks so Roam shows only the table (seen in Roam)", async () => {
    // An expanded {{[[table]]}} block renders the table *and* its nested cell outline underneath.
    const g = new FakeGraph();
    const p = g.page("P", ["intro"]);
    await insertNodes(g, g.children(p)[0].uid, nodes("| A | B |\n|---|---|\n| 1 | 2 |"));
    const table = g.allBlocks().find((b) => b.string === "{{[[table]]}}")!;
    expect(table.open).toBe(false);
    expect(g.children(table.uid).every((c) => c.open)).toBe(true);
  });

  it("inserts after a non-empty target and keeps its text", async () => {
    const g = new FakeGraph();
    const p = g.page("P", ["my note", "after"]);
    const target = g.children(p)[0].uid;
    await insertNodes(g, target, nodes("one\n\ntwo"));
    expect(g.childTexts(p)).toEqual(["my note", "one", "two", "after"]);
  });

  it("paste raw replaces the cleaned blocks with the original text in one block (FR-2a)", async () => {
    const g = new FakeGraph();
    const p = g.page("P", [""]);
    const target = g.children(p)[0].uid;
    const raw = "Answer [^1^]\n\n[1]: https://x.org";
    const record = await insertNodes(g, target, nodes(raw));
    await pasteRaw(g, record, raw);
    expect(g.childTexts(p)).toEqual([raw]);
  });
});

describe("intercept decisions (AC-2, AC-6)", () => {
  const editor = () => {
    const area = document.createElement("textarea");
    area.className = "rm-block-input";
    area.id = "block-input-main-window-abcDEF123";
    return area;
  };
  const ai = "Roam is an outliner [^1^] with block references [^2^].\n\n[1]: https://roamresearch.com\n[2]: https://example.org";

  it("cleans a strong AI paste in the block editor", () => {
    expect(decide(editor(), { types: ["text/plain"], text: ai, html: "" }, true)).toEqual({ clean: true, uid: "abcDEF123" });
  });

  it("never intercepts Roam block copies, files, short text, other inputs, or when off", () => {
    expect(decide(editor(), { types: ["text/plain", "roam/blocks"], text: ai, html: "" }, true).clean).toBe(false);
    expect(decide(editor(), { types: ["Files", "text/plain"], text: ai, html: "" }, true).clean).toBe(false);
    expect(decide(editor(), { types: ["text/plain"], text: "short [^1^]", html: "" }, true).clean).toBe(false);
    expect(decide(editor(), { types: ["text/plain"], text: `${ai} ((abcDEF123))`, html: "" }, true).clean).toBe(false);
    expect(decide(document.createElement("input"), { types: ["text/plain"], text: ai, html: "" }, true).clean).toBe(false);
    expect(decide(editor(), { types: ["text/plain"], text: "A perfectly normal paragraph that someone copied from an email message.", html: "" }, true).clean).toBe(false);
    expect(decide(editor(), { types: ["text/plain"], text: ai, html: "" }, false).clean).toBe(false);
  });
});
