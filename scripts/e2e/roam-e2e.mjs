// Real-Roam E2E for Clean Paste (run: scripts/e2e/run.sh clean-paste). TEST graph only.
const SLUG = "clean-paste";
const PREFIX = "cpa";
const API = "roamCleanPaste";

const COPILOT = `## Why outliners help

Roam Research is an outliner for networked thought [^1^]. It supports block references [^2^] and is the #1 tool for C# fans.

Links: https://example.com/page#3 and [setup](https://example.com/a_b#2-setup) and example.org/page#4 stay as they are.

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
  const junkPages = () => page.evaluate(() => window.roamAlphaAPI.q('[:find ?t :where [?p :node/title ?t] [(contains? #{"1" "C" "C#" "3" "4" "2-setup"} ?t)]]').flat());
  const pagesBefore = await junkPages();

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
  c.check("web addresses keep their # (Depot PR #1580)", kids.includes("Links: https://example.com/page#3 and [setup](https://example.com/a_b#2-setup) and [example.org/page#4](https://example.org/page#4) stay as they are."), kids);
  const pagesAfter = await junkPages();
  c.check("no page named 1 / C# / 3 / 4 was created (AC-3)", pagesAfter.length === pagesBefore.length, { pagesBefore, pagesAfter });
  const hrefs = await page.evaluate(() => [...document.querySelectorAll(".roam-article a[href*='example.']")].map((a) => a.getAttribute("href")));
  c.check("Roam renders the links with their full address", hrefs.includes("https://example.com/page#3") && hrefs.includes("https://example.com/a_b#2-setup") && hrefs.includes("https://example.org/page#4"), hrefs);
  const rendered = await H.waitFor(page, () => !!document.querySelector(".roam-article .roam-table, .roam-article table") && !!document.querySelector(".roam-article .rm-heading-level-2, .roam-article h2"), undefined, 10000);
  c.check("Roam renders the heading and the table (AC-5, AC-8)", rendered);
  if (mediaDir) await page.screenshot({ path: `${mediaDir}/e2e-cleaned.png` });

  await page.evaluate((api) => window[api].undo(), API);
  await page.waitForTimeout(1500);
  const after = await page.evaluate((uid) => window.roamAlphaAPI.pull("[:block/string {:block/children [:block/uid]}]", [":block/uid", uid]), target);
  c.check("Undo restores the empty block with no leftovers (AC-4)", after[":block/string"] === "" && !(after[":block/children"] ?? []).length, after);

  // Depot PR #1580: Undo deleted notes added under the pasted blocks.
  await page.evaluate(([api, uid, text]) => window[api].insert(uid, text), [API, target, "## Focus blocks\n- Pick one task\n- Set a timer\n- Take a break\n\n## Sources\nExample guide"]);
  await page.waitForTimeout(1500);
  const outline = () => page.evaluate((uid) => {
    const text = (b) => [b[":block/string"], ...(b[":block/children"] ?? []).sort((x, y) => x[":block/order"] - y[":block/order"]).map(text)];
    return text(window.roamAlphaAPI.pull("[:block/string :block/order {:block/children ...}]", [":block/uid", uid]));
  }, target);
  const noteUid = await page.evaluate(async (uid) => {
    const api = window.roamAlphaAPI;
    const timer = api.pull("[{:block/children [:block/uid :block/string]}]", [":block/uid", uid])[":block/children"].find((b) => b[":block/string"] === "Set a timer")[":block/uid"];
    const note = api.util.generateUID();
    await api.data.block.create({ location: { "parent-uid": timer, order: 0 }, block: { uid: note, string: "" } });
    return note;
  }, target);
  await page.waitForTimeout(800);
  await page.click(`[id$="${noteUid}"]`, { label: "focus the new note" });
  await H.waitFor(page, (uid) => document.activeElement?.id.endsWith(uid), noteUid, 5000);
  await page.keyboard.type("my own note");
  await page.evaluate((api) => window[api].undo(), API); // still in the editor: the note is not saved yet
  await page.waitForTimeout(800);
  const toast = await page.evaluate(() => document.querySelector(".cpa-toast")?.textContent ?? "no toast");
  if (mediaDir) await H.lightAndDark(page, `${mediaDir}/e2e-undo-kept`);
  const kept = await outline();
  c.check("Undo keeps a note added after the paste and the blocks above it, and removes the rest (PR #1580)", JSON.stringify(kept) === JSON.stringify(["Focus blocks", ["Set a timer", ["my own note"]]]), kept);
  c.check("Undo says that changed blocks were kept", /except for the blocks|已保留/.test(toast), toast);
  const siblings = await page.evaluate((uid) => window.roamAlphaAPI.pull("[{:block/children [:block/string]}]", [":block/uid", uid])[":block/children"].map((b) => b[":block/string"]), demo.uid);
  c.check("Undo removed the untouched section after the target", !siblings.includes("Sources"), siblings);
  // Depot PR #1580, second review: lists, uncited sources, code in lists and formulas survive.
  const LISTS = `Pick a tool[1] first.

1. Read the [setup guide](https://example.com/setup)
2. Install it from https://example.com/install
   \`\`\`sh
   npm install
   \`\`\`
3. Relax

\\[
\\hat{x}_{i} + \\hat{y}_{j}
= z
\\]

Sources
[1] Tool overview https://example.org/tools
[2] Extra reading https://example.org/extra`;
  const second = await H.demoPage(page, { title: "Clean Paste Lists", plugin: "Clean Paste", demo: "lists, sources, code and math", blocks: [""] });
  await page.evaluate((uid) => window.roamAlphaAPI.ui.mainWindow.openPage({ page: { uid } }), second.uid);
  await H.waitFor(page, (t) => document.querySelector(".roam-article .rm-title-display")?.textContent === t, "Clean Paste Lists", 8000);
  await page.evaluate(([api, uid, text]) => window[api].insert(uid, text), [API, second.uids[""], LISTS]);
  await page.waitForTimeout(1500);
  const onPage = () => page.evaluate((uid) => {
    const text = (b) => [b[":block/string"], ...(b[":block/children"] ?? []).sort((x, y) => x[":block/order"] - y[":block/order"]).map(text)];
    return text(window.roamAlphaAPI.pull("[:block/string :block/order {:block/children ...}]", [":block/uid", uid])).slice(4);
  }, second.uid);
  const lists = await onPage();
  c.check("list items, code in a list, a formula and an uncited source survive the paste (PR #1580)", JSON.stringify(lists) === JSON.stringify([
    ["Pick a tool[¹](https://example.org/tools) first."],
    ["Read the [setup guide](https://example.com/setup)"],
    ["Install it from https://example.com/install", ["```sh\nnpm install\n```"]],
    ["Relax"],
    ["$$\\hat{x}_{i} + \\hat{y}_{j} = z$$"],
    ["Sources"],
    ["[2] Extra reading https://example.org/extra"],
  ]), lists);
  const formula = await H.waitFor(page, () => !!document.querySelector(".roam-article .katex") && !document.querySelector(".roam-article .katex-error"), undefined, 8000);
  c.check("Roam renders the formula (PR #1580)", formula);
  if (mediaDir) await H.lightAndDark(page, `${mediaDir}/e2e-lists`);
  // A write that fails halfway (the third block) leaves nothing behind.
  const failed = await page.evaluate(async ([api, uid, text]) => {
    const block = window.roamAlphaAPI.data.block;
    const create = block.create;
    let calls = 0;
    let patched;
    try {
      block.create = (...args) => (++calls === 3 ? Promise.reject(new Error("simulated failure")) : create(...args));
      patched = block.create !== create;
      await window[api].insert(uid, text);
    } finally {
      block.create = create;
    }
    await new Promise((r) => setTimeout(r, 600));
    return { patched, calls, toast: document.querySelector(".cpa-toast")?.textContent ?? "" };
  }, [API, second.uids[""], LISTS]);
  const afterFailure = await onPage();
  c.check("a paste that fails halfway leaves nothing behind (PR #1580)", failed.patched && failed.calls === 3 && /simulated failure/.test(failed.toast) && JSON.stringify(afterFailure) === JSON.stringify(lists), { failed, afterFailure });
  if (mediaDir) await H.lightAndDark(page, `${mediaDir}/e2e-failed`);
  await page.evaluate((api) => window[api].undo(), API);
  await page.waitForTimeout(1000);
  const undone = await onPage();
  c.check("Undo after a failed paste removes the paste before it (PR #1580)", JSON.stringify(undone) === JSON.stringify([[""]]), undone);

  // Depot PR #1580, third review: a list directly in a list, block content in an unknown tag, [n] without a source.
  const RICH = `<b style="font-weight:normal"><h3>Trip plan</h3><p>Read grid[0][1] first \u{1F468}\u200D\u{1F469}\u200D\u{1F467}</p><ul><li>one</li><ul><li>nested</li></ul><li>two</li></ul></b>`;
  await page.evaluate(([api, uid, html]) => window[api].insert(uid, "", html), [API, second.uids[""], RICH]);
  await page.waitForTimeout(1500);
  const rich = await onPage();
  c.check("nested lists, wrapped rich text, grid[0][1] and joined emoji survive (PR #1580)", JSON.stringify(rich) === JSON.stringify([["Trip plan", ["Read grid[0][1] first \u{1F468}\u200D\u{1F469}\u200D\u{1F467}"], ["one", ["nested"]], ["two"]]]), rich);
  if (mediaDir) await H.lightAndDark(page, `${mediaDir}/e2e-rich-text`);
  await page.evaluate((api) => window[api].undo(), API);
  await page.waitForTimeout(800);
  // Depot PR #1580, approval notes: KaTeX once, operators stay text, Undo with a heading.
  const katex = (tex, seen) => `<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>${seen}</mi></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">${seen}</span></span>`;
  const MATH = `<p>The rate ${katex("r = \\frac{1}{n}", "r=1n")} falls, 2 * 3 * 4 is 24, and a == b and c == d.</p><p>Total:<span class="katex-display">${katex("\\sum_{i} z_{i}", "z")}</span></p>`;
  const block = second.uids[""];
  const heading = () => page.evaluate((uid) => window.roamAlphaAPI.pull("[:block/heading]", [":block/uid", uid])?.[":block/heading"] || 0, block);
  await page.evaluate((uid) => window.roamAlphaAPI.data.block.update({ block: { uid, string: "", heading: 2 } }), block);
  await page.waitForTimeout(500);
  const headingBefore = await heading();
  await page.evaluate(([api, uid, html]) => window[api].insert(uid, "", html), [API, block, MATH]);
  await page.waitForTimeout(1500);
  const math = await onPage();
  c.check("KaTeX becomes one formula each, and * and == between spaces stay text (PR #1580)", JSON.stringify(math) === JSON.stringify([["The rate $$r = \\frac{1}{n}$$ falls, 2 * 3 * 4 is 24, and a == b and c == d."], ["Total:"], ["$$\\sum_{i} z_{i}$$"]]), math);
  const formulas = await H.waitFor(page, () => document.querySelectorAll(".roam-article .katex").length >= 2 && !document.querySelector(".roam-article .katex-error"), undefined, 8000);
  c.check("Roam renders both formulas (PR #1580)", formulas);
  const headingPasted = await heading();
  if (mediaDir) await H.lightAndDark(page, `${mediaDir}/e2e-math`);
  await page.evaluate((api) => window[api].undo(), API);
  await page.waitForTimeout(1000);
  const headingAfter = await heading();
  const emptied = await onPage();
  c.check("Undo restores an empty block that had a heading (PR #1580)", headingBefore === 2 && headingPasted === 0 && headingAfter === 2 && JSON.stringify(emptied) === JSON.stringify([[""]]), { headingBefore, headingPasted, headingAfter, emptied });
  await page.evaluate((uid) => window.roamAlphaAPI.ui.mainWindow.openPage({ page: { uid } }), demo.uid);
  await H.waitFor(page, (uid) => !!document.querySelector(`[id$="${uid}"]`), target, 8000);

  await page.click(`[id$="${target}"]`, { label: "focus a block for the ordinary paste" }).catch(() => undefined);
  await page.waitForTimeout(500);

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
  // Roam handles rich text itself (and prevents the default), so look at whether the event reaches its editor.
  const reachesRoam = (link) => page.evaluate((link) => {
    const area = document.querySelector(".roam-article textarea.rm-block-input");
    if (!area) return "no editor";
    let reached = false;
    area.addEventListener("paste", (event) => ((reached = true), event.stopImmediatePropagation()), { once: true, capture: true });
    const dt = new DataTransfer();
    dt.setData("text/plain", "An outliner[1] is a tool for writing nested notes, see issue 42.");
    dt.setData("text/html", `<p>An outliner<sup><a href="${link}">[1]</a></sup> is a tool for writing nested notes, see issue <a href="https://example.com/issues/42">42</a>.</p>`);
    area.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    return reached;
  }, link);
  const footnote = await reachesRoam("https://en.wikipedia.org/wiki/Outliner#cite_note-1");
  c.check("a paste with a footnote and a linked number is left to Roam (PR #1580)", footnote === true, footnote);
  const cited = await reachesRoam("https://example.org/outliners");
  await page.waitForTimeout(1500);
  c.check("the same paste with a linked citation is cleaned (PR #1580)", cited === false, cited);
  await page.evaluate((api) => window[api].undo(), API);
  await page.waitForTimeout(800);
  await page.keyboard.press("Escape");

  await H.teardownChecks(page, c, { slug: SLUG, prefix: PREFIX, apiName: API, expectedRoots: 1 });
}
