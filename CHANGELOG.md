# Changelog

## 1.0.1 — 2026-12-25

- Fixed: Undo and “Paste raw” keep what you did after the paste. A pasted block you edited or moved stays with everything under it; a block you added notes to stays, along with the blocks above it. The rest is removed.
- Fixed: web addresses are left alone. `#`, `::`, `_` and `==` inside a link no longer change. An address without `https://`, such as `example.com/page#3`, becomes a real link, because Roam would otherwise create a page called “3”.

## 1.0.0 — 2026-12-01

First release.

- **Citations that work.** `【4†source】`, `[^1^]`, `[1][2]` and reference-style links become superscript links to the sources (or inline links, or nothing).
- **Real structure.** Headings own the content under them, lists nest, code blocks keep their language, Markdown tables become Roam tables, `\(…\)` becomes `$$…$$`.
- **No junk pages.** `#1`, `C#` and `std::vector` no longer create pages or attributes.
- **Out of the way.** Only pastes with AI citation signals are cleaned automatically; Roam's own block copies, files and ordinary text are never touched. Undo and “Paste raw” are one click away.
