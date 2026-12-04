<div align="center">

<img src="../marketing/assets/x-logo.png" alt="FluentX" width="76" />

# 译聊 X · FluentX

**把 X (Twitter) 私信变成你的实战外语私教 —— 边和全球朋友聊天，边自然学外语。**

[![Version](https://img.shields.io/badge/version-0.6.0-1d9bf0?style=flat-square)](../dist/fluentx-v0.6.0.zip)
[![Chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](#安装与加载chrome--microsoft-edge-通用)
[![Edge](https://img.shields.io/badge/Microsoft%20Edge-支持-0078D7?style=flat-square&logo=microsoftedge&logoColor=white)](#安装与加载chrome--microsoft-edge-通用)
[![Languages](https://img.shields.io/badge/支持语言-7%20国语言-10b981?style=flat-square)](#支持语言)

[English](../README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [ภาษาไทย](README.th.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md)

</div>

---

## 核心功能

- **原文优先、按需译文**：对方消息默认不展开译文，点小眼睛才显示/收起中文，保持外语阅读习惯。
- **生词划词即查**：在私信里直接鼠标划选陌生单词或短语，秒出音标、词性、语境释义，支持朗读与一键收藏。
- **语法解析 + 内联追问**：点「解析」拆解句型与常见表达，有疑问直接在卡片下方多轮追问 AI，无需切页面。
- **单条语音转写**：只捕获当前这一条对方语音转成文字（严禁整页录屏 `tabCapture`），再按需展开译文。
- **好听自然发音**：配置 DeepSeek Key 时优先走 DeepSeek 神经网络自然发音（`stella`），离线自动降级为 Chrome/Edge 精选自然人声。
- **回复互译与安全填入**：手动点击「翻译」才翻译，可试听朗读、一键填入 X 输入框（**绝不自动发送**）；面板支持自由拖动。
- **`#标签` 分类收藏**：支持预设与自定义 `#标签`、关键词搜索与标签筛选，仅存本机 `chrome.storage.local`。

## 支持语言

可在设置页自由组合 **「我的母语 / 界面语言」×「对方聊天语言 / 学习语言」**：
**简体中文 / English / 日本語 / 한국어 / ภาษาไทย / Tiếng Việt / Bahasa Indonesia**

## 安装与加载（Chrome & Microsoft Edge 通用）

1. **下载安装包**：下载 [`dist/fluentx-v0.6.0.zip`](../dist/fluentx-v0.6.0.zip) 并解压（或 `git clone https://github.com/Mjgaga123/cj-x-chat.git` 使用其中的 `extension/` 目录）。
2. **Google Chrome**：打开 `chrome://extensions/` → 开启右上角 **开发者模式** → 点击 **加载已解压的扩展程序** → 选择解压后的目录 → 刷新 X 私信页。
3. **Microsoft Edge**：打开 `edge://extensions/` → 开启 **开发人员模式** → 点击 **加载解压缩的扩展** → 选择同一目录 → 在扩展设置页填入你的 DeepSeek API Key → 刷新 X 私信页。

## 隐私与安全

- 所有 API Key（DeepSeek / OpenAI / Groq / Deepgram / 自定义）和收藏数据均**仅保存在本机浏览器**。
- 绝不自动发送任何私信，填入输入框后需自行检查并手动发送。
