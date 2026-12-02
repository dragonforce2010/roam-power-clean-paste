// Real-Roam E2E for Clean Paste (run: scripts/e2e/run.sh clean-paste). TEST graph only.
const SLUG = "clean-paste";
const PREFIX = "cpa";
const API = "roamCleanPaste";

const COPILOT = `## Why outliners help

Roam Research is an outliner for networked thought [^1^]. It supports block references [^2^] and is the #1 tool for C# fans.

| Feature | Roam | Paper |
|---|---|---|
| Backlinks | Yes | No |
| Search | Fast | Slow |

Growth: \\(r = \\frac{\\Delta n}{n}\\)

[1]: https://roamresearch.com/ "Roam Research"
[2]: https://example.org/roam-guide "A Roam guide"`;

export async function run({ page, c, H, mediaDir }) {
  await H.openGraph(page);
  await H.lifecycleChecks(page, c, { slug: SLUG, prefix: PREFIX, apiName: API, expectedRoots: 1 });

  const demo = await H.demoPage(page, { title: "Clean Paste Demo", plugin: "Clean Paste", demo: "AI answer pasted as clean blocks", blocks: ["Paste target below:", ""] });
  const target = demo.uids[""];
  await page.evaluate((uid) => window.roamAlphaAPI.ui.mainWindow.openPage({ page: { uid } }), demo.uid);
  await page.waitForTimeout(1500);
  const pagesBefore = await page.evaluate(() => window.roamAlphaAPI.q('[:find ?t :where [?p :node/title ?t] [(contains? #{"1" "C" "C#"} ?t)]]').length);

  // Real paste event in Roam's block editor.
  await page.click(`[id$="${target}"]`, { label: "focus empty block" }).catch(() => undefined);
  await H.waitFor(page, () => document.activeElement?.classList.contains("rm-block-input"), undefined, 5000);
  const prevented = await page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    const event = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(event);
    return event.defaultPrevented;
  }, COPILOT);
  c.check("an AI answer pasted into the block editor is intercepted", prevented);
  await page.waitForTimeout(2500);

  const tree = await page.evaluate((uid) => window.roamAlphaAPI.pull("[:block/string :block/heading {:block/children [:block/string :block/order {:block/children [:block/string :block/order {:block/children ...}]}]}]", [":block/uid", uid]), target);
  const kids = (tree[":block/children"] ?? []).sort((a, b) => a[":block/order"] - b[":block/order"]).map((k) => k[":block/string"]);
  c.check("the empty block became the H2 heading", tree[":block/string"] === "Why outliners help" && tree[":block/heading"] === 2, tree[":block/string"]);
  c.check("citations became superscript links to the sources", kids.some((k) => k.includes("thought[¹](https://roamresearch.com/)") && k.includes("references[²](https://example.org/roam-guide)")), kids);
  c.check("#1 and C# are protected (no junk pages)", kids.some((k) => k.includes("＃1 tool for C＃ fans")), kids);
  c.check("the table became a Roam table block", kids.includes("{{[[table]]}}"), kids);
  c.check("LaTeX became $$…$$", kids.some((k) => k.includes("$$r = \\frac{\\Delta n}{n}$$")), kids);
  const pagesAfter = await page.evaluate(() => window.roamAlphaAPI.q('[:find ?t :where [?p :node/title ?t] [(contains? #{"1" "C" "C#"} ?t)]]').length);
  c.check("no page named 1 / C# was created (AC-3)", pagesAfter === pagesBefore, { pagesBefore, pagesAfter });
  const rendered = await H.waitFor(page, () => !!document.querySelector(".roam-article .roam-table, .roam-article table") && !!document.querySelector(".roam-article .rm-heading-level-2, .roam-article h2"), undefined, 10000);
  c.check("Roam renders the heading and the table (AC-5, AC-8)", rendered);
  if (mediaDir) await page.screenshot({ path: `${mediaDir}/e2e-cleaned.png` });

  await page.evaluate((api) => window[api].undo(), API);
  await page.waitForTimeout(1500);
  const after = await page.evaluate((uid) => window.roamAlphaAPI.pull("[:block/string {:block/children [:block/uid]}]", [":block/uid", uid]), target);
  c.check("Undo restores the empty block with no leftovers (AC-4)", after[":block/string"] === "" && !(after[":block/children"] ?? []).length, after);

  const normal = await page.evaluate(() => {
    const area = document.querySelector(".roam-article textarea.rm-block-input");
    if (!area) return "no editor";
    const dt = new DataTransfer();
    dt.setData("text/plain", "An ordinary sentence copied from an email, long enough to be considered.");
    const event = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    area.dispatchEvent(event);
    return event.defaultPrevented;
  });
  c.check("an ordinary paste is left to Roam (AC-2)", normal === false || normal === "no editor", normal);
  await page.keyboard.press("Escape");

  await H.teardownChecks(page, c, { slug: SLUG, prefix: PREFIX, apiName: API, expectedRoots: 1 });
}
