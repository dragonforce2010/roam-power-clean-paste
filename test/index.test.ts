import { afterEach, beforeEach, describe, expect, it } from "vitest";
import extension from "../src/index";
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
    const editor = document.body.appendChild(document.createElement("textarea"));
    editor.className = "rm-block-input";
    editor.id = "block-input-main-window-abcDEF123";
    const ordinary = pasteEvent(editor, "Just a normal sentence that is long enough to count here.");
    expect(ordinary.defaultPrevented).toBe(false);
    const ai = pasteEvent(editor, "Roam is an outliner [^1^] with refs [^2^].\n\n[1]: https://roamresearch.com\n[2]: https://example.org");
    expect(ai.defaultPrevented).toBe(true);
    extension.onunload();
    expect(pasteEvent(editor, "Roam is an outliner [^1^] with refs [^2^].\n\n[1]: https://roamresearch.com\n[2]: https://example.org").defaultPrevented).toBe(false);
  });
});
