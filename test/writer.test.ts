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

// Regression, Depot PR #1580: Undo deleted notes added under the pasted blocks.
describe("undo keeps what was changed after the paste", () => {
  const ANSWER = "## Title\n- one\n  - deep\n- two\n\n# Next\nbody";
  const setup = async (first = "") => {
    const g = new FakeGraph();
    const p = g.page("P", [first, "after"]);
    const target = g.children(p)[0].uid;
    const record = await insertNodes(g, target, nodes(ANSWER));
    const find = (text: string) => g.allBlocks().find((b) => b.string === text)!.uid;
    return { g, p, target, record, find };
  };

  it("keeps an added note and the blocks above it, and removes the rest", async () => {
    const { g, p, target, record, find } = await setup();
    await g.createBlock(find("one"), "last", { string: "my note" });
    expect(await undoInsert(g, record)).toBe(true);
    expect(g.childTexts(p)).toEqual(["Title", "after"]);
    expect(g.childTexts(target)).toEqual(["one"]);
    expect(g.childTexts(find("one"))).toEqual(["my note"]);
  });

  it("keeps an edited block with everything under it", async () => {
    const { g, p, target, record, find } = await setup("my text");
    await g.updateBlock(find("one"), { string: "one, edited" });
    expect(await undoInsert(g, record)).toBe(true);
    expect(g.childTexts(p)).toEqual(["my text", "Title", "after"]);
    expect(g.childTexts(find("Title"))).toEqual(["one, edited"]);
    expect(g.childTexts(find("one, edited"))).toEqual(["deep"]);
    expect(g.block(target)?.string).toBe("my text");
  });

  it("keeps a moved block, wherever it went", async () => {
    const { g, p, record, find } = await setup();
    await g.moveBlock(find("one"), find("Next"), "last");
    expect(await undoInsert(g, record)).toBe(true);
    expect(g.childTexts(p)).toEqual(["", "Next", "after"]);
    expect(g.childTexts(find("Next"))).toEqual(["one"]);
    expect(g.childTexts(find("one"))).toEqual(["deep"]);
  });

  it("does not empty the target block after it was edited", async () => {
    const { g, target, record } = await setup();
    await g.updateBlock(target, { string: "Title, edited" });
    expect(await undoInsert(g, record)).toBe(true);
    expect(g.block(target)?.string).toBe("Title, edited");
    expect(g.childTexts(target)).toEqual(["one", "two"]);
  });

  it("ignores blocks already deleted, and children the target had before the paste", async () => {
    const g = new FakeGraph();
    const p = g.page("P", ["", ["old child"]]);
    const target = g.children(p)[0].uid;
    const record = await insertNodes(g, target, nodes("## Title\n- one\n- two"));
    await g.deleteBlock(g.allBlocks().find((b) => b.string === "one")!.uid);
    expect(await undoInsert(g, record)).toBe(false);
    expect(g.childTexts(p)).toEqual([""]);
    expect(g.childTexts(target)).toEqual(["old child"]);
  });

  it("paste raw never overwrites an edited target", async () => {
    const { g, p, target, record } = await setup();
    await g.updateBlock(target, { string: "Title, edited" });
    await pasteRaw(g, record, "RAW");
    expect(g.childTexts(p)).toEqual(["Title, edited", "RAW", "after"]);

    const other = await setup("my text");
    await other.g.updateBlock(other.target, { string: "my text, edited" });
    await pasteRaw(other.g, other.record, "RAW");
    expect(other.g.childTexts(other.p)).toEqual(["my text, edited RAW", "after"]);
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
