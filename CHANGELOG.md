# Changelog

## 1.0.4 — 2026-12-30

- Fixed: a formula in rich text (KaTeX) was pasted three times over. It is now one `$$…$$` formula, and a display formula gets a block of its own.
- Fixed: `2 * 3 * 4` and `a == b and c == d` turned into italics and highlights. Markers count only with text right inside them.
- Fixed: Undo left the pasted text in place when the empty block had a heading before the paste.
- Fixed: Wikipedia footnotes and links whose text is only a number no longer start automatic cleaning.

## 1.0.3 — 2026-12-30

- Fixed: a list directly inside another list was dropped from rich text.
- Fixed: rich text wrapped in a tag such as `<b>` or a custom element became one block. Headings, paragraphs and lists inside any tag are now separate blocks, and the words of paragraphs in a table cell stay apart.
- Fixed: “Remove citation markers” deleted ordinary text such as `grid[0][1]`. `[n]` is now changed only when a source with that number is known.
- Fixed: emoji such as 👨‍👩‍👧 and some Persian words were broken by removing the joiners inside them.

## 1.0.2 — 2026-12-30

- Fixed: numbered list items that end in a link were deleted when the answer had `[1]` citations, and citations could point to the wrong address. Only a source list at the end of the text is used now; a numbered one needs a heading such as “Sources”.
- Sources that nothing cites are kept instead of deleted.
- Fixed: a paste could disappear while a success message was shown. A paste with nothing to write, or without its block, is now left to Roam.
- Fixed: when writing failed halfway, the first blocks stayed and Undo removed the previous paste. A failed paste now removes what it wrote, and an undo that fails can be tried again.
- The Citations setting now also applies to citation links in rich text.
- Fixed: code blocks, paragraphs and line breaks inside lists, formulas over several lines, and subscripts in formulas.

## 1.0.1 — 2026-12-25

- Fixed: Undo and “Paste raw” keep what you did after the paste. A pasted block you edited or moved stays with everything under it; a block you added notes to stays, along with the blocks above it. The rest is removed.
- Fixed: web addresses are left alone. `#`, `::`, `_` and `==` inside a link no longer change. An address without `https://`, such as `example.com/page#3`, becomes a real link, because Roam would otherwise create a page called “3”.

## 1.0.0 — 2026-12-01

First release.

- **Citations that work.** `【4†source】`, `[^1^]`, `[1][2]` and reference-style links become superscript links to the sources (or inline links, or nothing).
- **Real structure.** Headings own the content under them, lists nest, code blocks keep their language, Markdown tables become Roam tables, `\(…\)` becomes `$$…$$`.
- **No junk pages.** `#1`, `C#` and `std::vector` no longer create pages or attributes.
- **Out of the way.** Only pastes with AI citation signals are cleaned automatically; Roam's own block copies, files and ordinary text are never touched. Undo and “Paste raw” are one click away.
