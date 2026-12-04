# 译聊 X · FluentX（v0.6.0）

把网页版 X 私信（`x.com` / `twitter.com` 的 `/messages`、`/i/chat`、`/chat`）变成多语言边聊边学工具，同时支持 **Google Chrome** 与 **Microsoft Edge**。

支持东亚与东南亚主流语言双向组合：**简体中文 / English / 日本語 / 한국어 / ภาษาไทย / Tiếng Việt / Bahasa Indonesia**（自由选择「我的母语 / 界面语言」×「对方聊天语言 / 学习语言」）。

## 核心功能

- **原文优先、按需译文**：对方消息旁挂载小眼睛、朗读、解析、收藏；默认不展开译文，点开再看。
- **好听自然发音**：配置 DeepSeek API Key 时优先走 DeepSeek 神经网络自然发音（`stella`），离线/无 Key 自动降级为精选 Chrome/Edge 自然人声（含 Edge Microsoft Online Natural 多语种语音）。
- **语法解析 + 内联追问**：展开句型与常见表达后，可直接在卡片下方多轮追问语法点，无需切页面。
- **生词划词即查**：在私信中直接划选生词/短语即弹出音标、词性、释义与语境说明，支持朗读与一键收藏。
- **单条语音转写**：只捕获该条对方语音（严禁整页 `tabCapture`），先出原文转写再按需看译文。
- **回复互译与安全填入**：手动点击「翻译」才翻译，支持试听朗读、一键填入 X 输入框（**绝不自动发送**）。
- **`#标签` 分类收藏**：支持预设与自定义 `#标签`、关键词搜索和标签筛选，数据仅存本机 `chrome.storage.local`。

## 安装与加载方式（Chrome & Microsoft Edge 通用）

先克隆本仓库，或下载并解压 `dist/fluentx-v0.6.0.zip`，扩展目录为仓库根目录下的 `extension/`（内含 `manifest.json`）。

### Google Chrome
1. 地址栏打开 `chrome://extensions/`
2. 打开右上角 **Developer mode（开发者模式）**
3. 点击 **Load unpacked（加载已解压的扩展程序）**，选择本仓库中的 `extension/` 目录（已加载过直接点 **Reload（重新加载）**）
4. 刷新已打开的 X 私信页即可生效

### Microsoft Edge
1. 地址栏打开 `edge://extensions/`
2. 打开左侧或底部 **Developer mode（开发人员模式）**
3. 点击 **Load unpacked（加载解压缩的扩展）**，选择同一个 `extension/` 目录（或解压 `dist/fluentx-v0.6.0.zip` 后加载）
4. 打开扩展选项页填写你的 DeepSeek API Key（Edge 无 Chrome 内置翻译 API，填好顶部 DeepSeek Key 后翻译、解析、追问、查词、语音转写与自然朗读全部共用这一个 Key）
5. 刷新已打开的 X 私信页即可生效

## 本地自检命令

```bash
node tests/check-manifest.mjs
node tests/check-syntax.mjs
node tests/unit-tests.mjs
node tests/run-browser-fixture.mjs
```
