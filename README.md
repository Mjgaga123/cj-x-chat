<div align="center">

<img src="marketing/assets/x-logo.png" alt="译聊 X · FluentX" width="76" />

# 译聊 X · FluentX

**把 X (Twitter) 私信变成你的实战外语私教 —— 边和全球朋友聊天，边自然学外语。**

[![Version](https://img.shields.io/badge/version-0.6.0-1d9bf0?style=flat-square)](dist/fluentx-v0.6.0.zip)
[![Chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](#安装与加载chrome--microsoft-edge-通用)
[![Edge](https://img.shields.io/badge/Microsoft%20Edge-支持-0078D7?style=flat-square&logo=microsoftedge&logoColor=white)](#安装与加载chrome--microsoft-edge-通用)
[![Languages](https://img.shields.io/badge/支持语言-7%20国语言-10b981?style=flat-square)](#支持语言)
[![Privacy](https://img.shields.io/badge/隐私安全-本机存储%20%26%20BYOK-6366f1?style=flat-square)](#隐私与安全)

**简体中文** · [English](docs/README.en.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [ภาษาไทย](docs/README.th.md) · [Tiếng Việt](docs/README.vi.md) · [Bahasa Indonesia](docs/README.id.md)

</div>

---

## 为什么做 译聊 X · FluentX？

在 X (Twitter) 私信（`x.com/i/chat`、`x.com/messages`）上和外国朋友聊天，是最真实的语言实战场景——但俚语缩写、快速英语语音、以及频繁切窗口查词问 AI 很容易打断聊天体验。

**译聊 X · FluentX** 无感嵌入你的 X 私信页：默认先看原文、按需点开译文与语法解析、遇到生词直接划词即查、对方语音一键转文字，让每一次聊天都变成轻松的外语实战课。

<div align="center">
  <img src="marketing/xhs-cards/02-translate-lookup.png" alt="原文优先与生词划词即查" width="32%" />
  <img src="marketing/xhs-cards/03-grammar-qa.png" alt="语法解析与内联追问" width="32%" />
  <img src="marketing/xhs-cards/04-voice-tts.png" alt="单条语音转写与自然发音" width="32%" />
</div>

---

## 核心功能

| 功能 | 说明 |
| :--- | :--- |
| **原文优先 · 按需译文** | 对方消息默认不展开中文，点击气泡旁 **小眼睛** 按需显示/收起译文，保持阅读外语的习惯。 |
| **生词划词即查** | 在聊天中鼠标划选任意生词或短语，立刻弹出 **美式音标 / 词性 / 语境释义**，支持朗读与一键收藏。 |
| **语法解析 + 内联追问** | 点 **解析** 拆解句型与常见表达，有疑问直接在卡片下方 **多轮追问 AI**，无需离开聊天页。 |
| **单条语音转写** | 对方语音条旁点击 **转写语音**，只抓取该条语音转为文字（严禁整页录屏 `tabCapture`），再按需看译文。 |
| **好听自然发音** | 配置 DeepSeek Key 时优先走 **DeepSeek 神经网络自然发音（`stella`）**，离线自动降级为 Chrome / Edge 精选自然人声。 |
| **回复互译 · 安全填入** | 输入母语点 **翻译**，可先 **试听朗读**，满意再 **填入 X 输入框**（**绝不自动发送**）；悬浮面板支持自由拖动。 |
| **`#标签` 分类收藏** | 支持预设与自定义 `#标签` 归类、关键词搜索与一键筛选，100% 存储在你本机浏览器。 |

---

## 支持语言

可在设置页自由组合 **「我的母语 / 界面语言」×「对方聊天语言 / 学习语言」**：

| 语言 | 代码 | 界面与解析语言 | 消息识别与回复互译 | 语音与朗读 |
| :--- | :---: | :---: | :---: | :---: |
| **简体中文** | `zh` | ✅ | ✅ | ✅ |
| **English（英语）** | `en` | ✅ | ✅ | ✅ |
| **日本語（日语）** | `ja` | ✅ | ✅ | ✅ |
| **한국어（韩语）** | `ko` | ✅ | ✅ | ✅ |
| **ภาษาไทย（泰语）** | `th` | ✅ | ✅ | ✅ |
| **Tiếng Việt（越南语）** | `vi` | ✅ | ✅ | ✅ |
| **Bahasa Indonesia（印尼语）** | `id` | ✅ | ✅ | ✅ |

---

## 安装与加载（Chrome & Microsoft Edge 通用）

### 第一步 · 获取扩展文件
- **直接下载安装包**：下载 [`dist/fluentx-v0.6.0.zip`](dist/fluentx-v0.6.0.zip) 并解压；**或者**
- **克隆仓库**：
  ```bash
  git clone https://github.com/Mjgaga123/cj-x-chat.git
  ```
  扩展目录为仓库根目录下的 `extension/`（内含 `manifest.json`）。

### 第二步 · 加载到浏览器

#### Google Chrome
1. 地址栏打开 `chrome://extensions/`
2. 打开右上角 **Developer mode（开发者模式）**
3. 点击 **Load unpacked（加载已解压的扩展程序）**，选择 `extension/` 目录（或解压后的文件夹）
4. 刷新已打开的 X 私信页（`https://x.com/i/chat/...`）

#### Microsoft Edge
1. 地址栏打开 `edge://extensions/`
2. 打开左侧或底部 **Developer mode（开发人员模式）**
3. 点击 **Load unpacked（加载解压缩的扩展）**，选择同一个 `extension/` 目录
4. 打开扩展选项页填写你的 API Key（顶部一个 **DeepSeek API Key** 即可共用翻译、解析、追问、划词、语音转写与自然朗读）
5. 刷新已打开的 X 私信页

---

## 隐私与安全

- **自带 Key（BYOK）**：所有 API Key（DeepSeek / OpenAI / Groq / Deepgram / 自定义 OpenAI 兼容接口）和收藏数据均**仅保存在本机 `chrome.storage.local`**。
- **严格按需触发**：不后台抓取、不自动翻译；仅在你主动点击小眼睛、解析、追问、转写或划词时才发起对应请求。
- **绝不自动发送**：填入 X 输入框绝不模拟 Enter 或点击发送，始终由你确认后手动发出。

---

## 开发者本地自检

```bash
node tests/check-manifest.mjs
node tests/check-syntax.mjs
node tests/unit-tests.mjs
node tests/run-browser-fixture.mjs
```
