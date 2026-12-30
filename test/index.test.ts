import { afterEach, beforeEach, describe, expect, it } from "vitest";
import extension from "../src/index";
import { FakeGraph } from "./shared/fake-graph";
import { fakeRoam, flush, resetDom, roamShell } from "./shared/fake-roam";

beforeEach(() => {
  resetDom();
  roamShell();
});
afterEach(() => extension.onunload());

function pasteEvent(target: EventTarget, text: string, types = ["text/plain"]) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, "clipboardData", { value: { types, getData: (type: string) => (type === "text/plain" ? text : "") } });
  target.dispatchEvent(event);
  return event;
}

const AI = "Roam is an outliner [^1^] with refs [^2^].\n\n[1]: https://roamresearch.com\n[2]: https://example.org";

/** Backs the fake Roam with an in-memory graph and an open, focused block; returns the page uid and the editor. */
function editing(g: FakeGraph, text = "") {
  const page = g.page("P", [text]);
  const uid = "abcDEF123";
  g.nodes.set(uid, { ...g.nodes.get(g.children(page)[0].uid)!, uid });
  g.nodes.get(page)!.children = [uid];
  const roam = window.roamAlphaAPI as unknown as { pull: unknown; data: { block: Record<string, unknown> } };
  roam.pull = (_: string, [, id]: [string, string]) => {
    const b = g.block(id);
    return b && { ":block/uid": id, ":block/string": b.string, ":block/order": b.order, ":block/open": b.open, ":block/_children": [{ ":block/uid": b.parentUid }], ":block/children": b.childUids.map((child, order) => ({ ":block/uid": child, ":block/order": order })) };
  };
  type Write = { block: { uid: string; string: string }; location: { "parent-uid": string; order: number | "last" } };
  roam.data.block = {
    create: ({ block, location }: Write) => g.createBlock(location["parent-uid"], location.order, block),
    update: ({ block }: Write) => g.updateBlock(block.uid, block),
    delete: ({ block }: Write) => g.deleteBlock(block.uid),
  };
  const editor = document.body.appendChild(document.createElement("textarea"));
  editor.className = "rm-block-input";
  editor.id = `block-input-main-window-${uid}`;
  return { page, editor };
}
const wait = () => new Promise((resolve) => setTimeout(resolve, 30));
const toast = () => document.querySelector(".cpa-toast");
const toastButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".cpa-toast button")].find((b) => b.textContent === label);

describe("lifecycle and paste interception", () => {
  it("registers once and cleans up completely", async () => {
    const roam = fakeRoam();
    extension.onload(roam.args);
    extension.onload(roam.args);
    await flush();
    expect(document.querySelectorAll("[data-cpa-root]")).toHaveLength(1);
    expect(roam.commands.size).toBe(2);
    expect(roam.slash.has("Clean paste")).toBe(true);
    extension.onunload();
    expect(document.querySelectorAll("[data-cpa-root], style[data-cpa-style]")).toHaveLength(0);
    expect(roam.commands.size + roam.slash.size).toBe(0);
  });

  it("intercepts an AI paste in the block editor and leaves ordinary pastes to Roam", async () => {
    const roam = fakeRoam();
    extension.onload(roam.args);
    const { editor } = editing(new FakeGraph());
    const ordinary = pasteEvent(editor, "Just a normal sentence that is long enough to count here.");
    expect(ordinary.defaultPrevented).toBe(false);
    const ai = pasteEvent(editor, AI);
    expect(ai.defaultPrevented).toBe(true);
    extension.onunload();
    expect(pasteEvent(editor, AI).defaultPrevented).toBe(false);
  });

  // Roam Depot PR #1580, second review: a paste of source lines only was swallowed and reported as a success.
  it("never swallows a paste it has nothing to write for (#1580)", async () => {
    const roam = fakeRoam({ "cpa-citations": "remove" });
    extension.onload(roam.args);
    const g = new FakeGraph();
    const { page, editor } = editing(g);
    expect(pasteEvent(editor, "[^1^] [^2^] [^3^] [^4^] [^5^] [^6^] [^7^] [^8^] [^9^]").defaultPrevented).toBe(false); // nothing is left after cleaning
    expect(pasteEvent(editor, "[1]: https://example.org/first\n[2]: https://example.org/second").defaultPrevented).toBe(true);
    await wait();
    expect(g.childTexts(page)).toEqual(["[1]: https://example.org/first", "[2]: https://example.org/second"]);
    editor.id = "block-input-main-window-missing00";
    expect(pasteEvent(editor, AI).defaultPrevented).toBe(false); // the block is gone
  });

  it("a failed paste leaves nothing behind and keeps Undo for the paste before it (#1580)", async () => {
    extension.onload(fakeRoam({ "cpa-language": "en" }).args);
    const g = new FakeGraph();
    const { page, editor } = editing(g, "my note");
    pasteEvent(editor, `First\n\n${AI}`);
    await wait();
    const afterFirst = g.childTexts(page);
    expect(afterFirst).toHaveLength(3);
    const create = g.createBlock.bind(g);
    let calls = 0;
    g.createBlock = async (...args) => {
      if (++calls === 2) throw new Error("offline");
      return create(...args);
    };
    pasteEvent(editor, `Second\n\n${AI}`);
    await wait();
    expect(g.childTexts(page)).toEqual(afterFirst);
    expect(toast()?.textContent).toContain("offline. Nothing was changed");
    await (window as unknown as { roamCleanPaste: { undo: () => Promise<void> } }).roamCleanPaste.undo();
    expect(g.childTexts(page)).toEqual(["my note"]);
  });

  it("Undo can be tried again when it fails, also for the leftovers of a failed paste (#1580)", async () => {
    extension.onload(fakeRoam({ "cpa-language": "en" }).args);
    const g = new FakeGraph();
    const { page, editor } = editing(g, "my note");
    const [create, remove] = [g.createBlock.bind(g), g.deleteBlock.bind(g)];
    let calls = 0;
    g.createBlock = async (...args) => {
      if (++calls === 2) throw new Error("offline");
      return create(...args);
    };
    g.deleteBlock = async () => {
      throw new Error("still offline");
    };
    pasteEvent(editor, `Second\n\n${AI}`);
    await wait();
    expect(g.childTexts(page)).toEqual(["my note", "Second"]);
    toastButton("Undo")!.click();
    await wait();
    expect(toast()?.textContent).toContain("still offline. Some pasted blocks are still there");
    g.deleteBlock = remove;
    toastButton("Undo")!.click();
    await wait();
    expect(g.childTexts(page)).toEqual(["my note"]);
  });
});
