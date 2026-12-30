/**
 * Clean Paste — Roam Depot entry point.
 */
import React from "react";
import { registerPalette, registerSlash } from "./core/commands";
import { listen, mountReact } from "./core/dom";
import { roamGraph } from "./core/graph";
import { fill, resolveLanguage } from "./core/i18n";
import { startInstance, stopInstance } from "./core/lifecycle";
import { SettingsStore } from "./core/settings-store";
import { StyleSlots } from "./core/style-slots";
import { Toaster, toastCss } from "./core/toast";
import { cleanPaste, type CleanResult } from "./clean";
import { decide } from "./intercept";
import { SCHEMA } from "./settings";
import { STRINGS } from "./strings";
import type { OnloadArgs } from "./types";
import { PreviewController, PreviewDialog } from "./ui/PreviewDialog";
import { settingsCss } from "./ui/settings-panel";
import { SettingsTab } from "./ui/SettingsTab";
import css from "./ui/styles.css";
import { InsertError, insertNodes, pasteRaw, undoInsert, type InsertRecord } from "./writer";

export const VERSION = "1.0.2";
const INSTANCE = "__roamCleanPaste";
const API_NAME = "roamCleanPaste";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function onload({ extensionAPI }: OnloadArgs) {
  const lifecycle = startInstance(INSTANCE, "Clean Paste");
  const slots = new StyleSlots("cpa");
  lifecycle.track("style slots", () => slots.removeAll());
  slots.set("ui", css + toastCss("cpa") + settingsCss("cpa"));

  const store = new SettingsStore(extensionAPI, SCHEMA, "Clean Paste");
  const t = () => STRINGS[resolveLanguage(store.get("language"))];
  const graph = roamGraph();
  const toaster = new Toaster("cpa", lifecycle);
  const preview = new PreviewController();
  mountReact(lifecycle, "dialog", document.body.appendChild(document.createElement("div")), React.createElement(PreviewDialog, { controller: preview, t }), "data-cpa-root");

  let last: InsertRecord | null = null;
  const options = () => ({ citations: store.get("citations"), protectTags: store.get("protectTags"), preferHtml: store.get("preferHtml") });

  // Leave Roam's editor first so it cannot write the old text back over ours, and so that
  // text being typed is saved before Undo looks for changes.
  const leaveEditor = async () => {
    const active = document.activeElement;
    if (active instanceof HTMLTextAreaElement && active.classList.contains("rm-block-input")) {
      active.blur();
      await sleep(350);
    }
  };

  const write = async (targetUid: string, result: CleanResult, raw: string) => {
    const s = t();
    if (!result.nodes.length) {
      toaster.show({ message: s.empty, intent: "warning" });
      return null;
    }
    try {
      await leaveEditor();
      const record = await insertNodes(graph, targetUid, result.nodes);
      last = record;
      toaster.show({
        message: fill(s.cleaned, { citations: result.stats.citations, tables: result.stats.tables, tags: result.stats.protectedTags }),
        intent: "success",
        timeoutMs: 8000,
        actions: [
          { label: s.undo, run: () => undo() },
          {
            label: s.raw,
            run: async () => {
              await leaveEditor();
              await attempt(record, async () => {
                if (await pasteRaw(graph, record, raw)) showUndone(true);
              });
            },
          },
        ],
      });
      return record;
    } catch (error) {
      // Undo must reach the leftovers of this paste, not the paste before it.
      const left = error instanceof InsertError ? error.left : null;
      if (left) last = left;
      showFailed(error, left ? s.failedPartly : s.failedClean);
      return null;
    }
  };

  const showFailed = (error: unknown, hint: string) => {
    const s = t();
    toaster.show({ message: `${fill(s.failed, { error: error instanceof Error ? error.message : String(error) })} ${hint}`, intent: "danger", timeoutMs: 12_000, actions: last && hint === s.failedPartly ? [{ label: s.undo, run: () => undo() }] : [] });
  };

  /** Runs an undo step; when it fails, `record` stays the one to undo, so it can be tried again. */
  const attempt = async (record: InsertRecord, run: () => Promise<void>) => {
    if (last === record) last = null;
    try {
      await run();
    } catch (error) {
      last = record;
      showFailed(error, t().failedPartly);
    }
  };

  const showUndone = (kept: boolean) => toaster.show(kept ? { message: t().undoneKept, timeoutMs: 6000 } : { message: t().undone, timeoutMs: 2500 });
  const undo = async () => {
    const record = last;
    if (!record) return;
    await leaveEditor();
    await attempt(record, async () => showUndone(await undoInsert(graph, record)));
  };

  // Automatic cleaning of AI pastes inside the block editor (capture phase: before Roam).
  listen(
    lifecycle,
    document,
    "paste",
    (event) => {
      const data = event.clipboardData;
      const decision = decide(event.target, data ? { types: [...data.types], text: data.getData("text/plain"), html: data.getData("text/html") } : null, store.get("auto"));
      if (!decision.clean || !data) return;
      // Take the paste over only when it can be written; otherwise Roam pastes it as usual.
      const text = data.getData("text/plain");
      let result: CleanResult;
      try {
        result = cleanPaste(text, data.getData("text/html"), options());
        if (!result.nodes.length || !graph.block(decision.uid)?.parentUid) return;
      } catch (error) {
        console.warn(`Clean Paste: left this paste to Roam: ${String(error)}`);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      void write(decision.uid, result, text);
    },
    { capture: true },
  );

  const readClipboard = async (): Promise<{ text: string; html: string } | null> => {
    try {
      const items = await navigator.clipboard.read();
      let text = "";
      let html = "";
      for (const item of items) {
        if (item.types.includes("text/html")) html = await (await item.getType("text/html")).text();
        if (item.types.includes("text/plain")) text = await (await item.getType("text/plain")).text();
      }
      if (text || html) return { text, html };
    } catch {
      // permission denied or unsupported: fall through to the paste box
    }
    return preview.pasteBox();
  };

  const targetBlock = async (preferred?: string): Promise<string | null> => {
    const uid = preferred ?? window.roamAlphaAPI?.ui.getFocusedBlock()?.["block-uid"];
    if (uid && graph.block(uid)) return uid;
    const open = await window.roamAlphaAPI?.ui.mainWindow.getOpenPageOrBlockUid();
    return open ? graph.createBlock(open, "last", { string: "" }) : null;
  };

  const explicit = async (preferredTarget?: string) => {
    const s = t();
    const data = await readClipboard();
    if (!data || !(data.text || data.html).trim()) {
      if (data) toaster.show({ message: s.empty, intent: "warning" });
      return;
    }
    const result = cleanPaste(data.text, data.html, options());
    if (!result.nodes.length) {
      toaster.show({ message: s.empty, intent: "warning" });
      return;
    }
    if (!(await preview.preview(result))) return;
    const target = await targetBlock(preferredTarget);
    if (!target) {
      toaster.show({ message: s.noTarget, intent: "warning" });
      return;
    }
    await write(target, result, data.text);
  };

  registerPalette(extensionAPI, lifecycle, [
    { label: "Clean Paste: Paste clipboard (cleaned)", run: () => explicit() },
    { label: "Clean Paste: Undo last clean paste", run: () => undo() },
  ]);
  registerSlash(extensionAPI, lifecycle, [
    {
      label: "Clean paste",
      run: (context) => {
        void explicit(context["block-uid"]);
        return "";
      },
    },
  ]);

  void extensionAPI.settings.panel?.create({
    tabTitle: "Roam Power Clean Paste",
    settings: [{ id: "cpa-panel", name: "Roam Power Clean Paste", action: { type: "reactComponent", component: () => React.createElement(SettingsTab, { store, t }) } }],
  });

  const publicApi = {
    version: VERSION,
    clean: (text: string, html = "") => cleanPaste(text, html, options()),
    insert: async (targetUid: string, text: string, html = "") => write(targetUid, cleanPaste(text, html, options()), text),
    undo,
  };
  (window as unknown as Record<string, unknown>)[API_NAME] = publicApi;
  lifecycle.track("public api", () => delete (window as unknown as Record<string, unknown>)[API_NAME]);
}

function onunload() {
  stopInstance(INSTANCE);
}

export default { onload, onunload };
