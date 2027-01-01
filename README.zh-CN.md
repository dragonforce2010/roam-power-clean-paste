# Roam Power Clean Paste 干净粘贴

**从 ChatGPT、Claude、Gemini、Perplexity 粘贴，不再一团糟。标题有层级，表格和公式能渲染，引用变成链接，#1 和 C# 也不再生成垃圾页面。**

![Roam Power Clean Paste](https://raw.githubusercontent.com/dragonforce2010/roam-power-clean-paste/main/docs/media/market.gif)

- ✨ **照常粘贴就行。** 带引用的 AI 回答会当场清理好。
- 🔗 **`【4†source】` 变成真正的链接。**
- ↩️ **不满意？** 撤销和原样粘贴都只要点一下。

▶ **[在 YouTube 看演示](https://youtu.be/YEZlBG-1zyQ)** · [50 秒看完 10 个 Roam Power 插件](https://youtu.be/i9vgICCSAX0)

[English](https://github.com/dragonforce2010/roam-power-clean-paste/blob/main/README.md)

## 细节

- **引用可以点。** `【4†source】`、`[^1^]`、`[1][2]` 和参考式链接变成指向来源的上标链接（或行内链接，或删除）。
- **真正的结构。** 标题统领其下内容、列表正确嵌套、代码块保留语言、Markdown 表格变成 Roam 表格、`\(…\)` 变成 `$$…$$`。
- **不再生成垃圾页面。** `#1`、`C#`、`std::vector` 不再生成页面或属性，网址保持原样。
- **不打扰。** 只有带 AI 引用特征的粘贴才会自动清洗；Roam 自己的块复制、文件和普通文本永远不受影响。撤销和“按原文粘贴”一键可达；粘贴后你改过或补充过的块，撤销时会保留。

## 安装

1. 在 Roam 左侧栏打开 **Roam Depot**。
2. 搜索 **Roam Power Clean Paste**，点击 **Install**。
3. 设置位于 **Settings → Roam Power Clean Paste**。

## 使用

1. 复制 AI 回答，照常粘贴到块里——带引用时会自动清洗。
2. 其它情况输入 `/Clean paste` 或运行 **Clean Paste: Paste clipboard (cleaned)**，预览后插入。

![Roam Power Clean Paste](https://raw.githubusercontent.com/dragonforce2010/roam-power-clean-paste/main/docs/media/hero.png)

## 命令

- Clean Paste: Paste clipboard (cleaned)
- Clean Paste: Undo last clean paste
- Slash command: Clean paste

## 设置

- 粘贴带引用的 AI 回答时自动清洗
- 引用：上标链接 / 行内链接 / 删除
- 防止生成垃圾页面
- 优先使用剪贴板富文本
- 界面语言

## 隐私与数据

清洗在本地完成，不联网，不保留剪贴板内容。

## 已知限制

- 浏览器可能禁止命令直接读取剪贴板，此时会弹出粘贴框。

## 质量

使用 Roam 自带的 React 与 Blueprint（不打包 UI 框架），提供 English 与简体中文界面，适配明暗主题。禁用后它添加的一切都会被移除。经过单元测试与真实 Roam graph 中的端到端测试。

## 许可

MIT © 2026 Michael Zhang (dragonforce2010)
