# Roam Power Clean Paste

**Paste answers from ChatGPT, Claude, Gemini, Copilot or Perplexity and get clean Roam blocks: real headings and nesting, citations as links, tables and math that render — and no junk pages.**

![Roam Power Clean Paste](docs/media/hero.png)

▶ **[Watch the demo on YouTube](https://youtu.be/YEZlBG-1zyQ)** · [All 10 Roam Power plugins in 50 seconds](https://youtu.be/i9vgICCSAX0)

[简体中文说明](README.zh-CN.md)

## Why

- **Citations that work.** `【4†source】`, `[^1^]`, `[1][2]` and reference-style links become superscript links to the sources (or inline links, or nothing).
- **Real structure.** Headings own the content under them, lists nest, code blocks keep their language, Markdown tables become Roam tables, `\(…\)` becomes `$$…$$`.
- **No junk pages.** `#1`, `C#` and `std::vector` no longer create pages or attributes, and web addresses are left as they are.
- **Out of the way.** Only pastes with AI citation signals are cleaned automatically; Roam's own block copies, files and ordinary text are never touched. Undo and “Paste raw” are one click away, and Undo keeps blocks you have edited or added notes to since.

## Install

1. In Roam, open **Roam Depot** from the left sidebar.
2. Search for **Roam Power Clean Paste** and click **Install**.
3. Settings live under **Settings → Roam Power Clean Paste**.

## Using it

1. Copy an AI answer and paste it into a block as usual — it is cleaned automatically when it has citations.
2. For anything else, type `/Clean paste` or run **Clean Paste: Paste clipboard (cleaned)** to preview and insert.

![demo](docs/media/demo.gif)

## Commands

- Clean Paste: Paste clipboard (cleaned)
- Clean Paste: Undo last clean paste
- Slash command: Clean paste

## Settings

- Clean automatically when pasting an AI answer with citations
- Citations: superscript links / inline links / remove
- Protect against junk pages
- Prefer the clipboard's rich text
- Language

## Privacy and data

Cleaning happens locally; nothing is sent anywhere and the clipboard is not kept.

## Known limitations

- Browsers may block direct clipboard reading for the command; a paste box then appears.

## Quality

Built with Roam's own React and Blueprint (no bundled UI framework), English and 简体中文 interface, light and dark themes. Everything it adds is removed when you disable it. Tested with unit tests and an end-to-end suite in a real Roam graph.

## License

MIT © 2026 Michael Zhang (dragonforce2010)
