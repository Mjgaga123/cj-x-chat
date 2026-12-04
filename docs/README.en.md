<div align="center">

<img src="../marketing/assets/x-logo.png" alt="FluentX" width="76" />

# FluentX · 译聊 X

**Turn X (Twitter) DMs into your real-world AI language tutor — learn naturally while chatting with friends worldwide.**

[![Version](https://img.shields.io/badge/version-0.6.0-1d9bf0?style=flat-square)](../dist/fluentx-v0.6.0.zip)
[![Chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](#installation-chrome--microsoft-edge)
[![Edge](https://img.shields.io/badge/Microsoft%20Edge-Supported-0078D7?style=flat-square&logo=microsoftedge&logoColor=white)](#installation-chrome--microsoft-edge)
[![Languages](https://img.shields.io/badge/Languages-7%20Supported-10b981?style=flat-square)](#supported-languages)

[简体中文](../README.md) · **English** · [日本語](README.ja.md) · [한국어](README.ko.md) · [ภาษาไทย](README.th.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md)

</div>

---

## Key Features

- **Original-First Reading**: Translations stay hidden by default. Click the **eye icon** beside any incoming message to reveal or hide the translation on demand.
- **Instant Highlight Lookup**: Highlight any unfamiliar word or short phrase in chat to pop up its **pronunciation / IPA, part of speech, context meaning**, audio, and save button.
- **Grammar Breakdown + Inline Q&A**: Click **Explain** to break down sentence structure & natural expressions, then ask **follow-up questions right inside the card** without leaving X.
- **Single Voice Note Transcription**: Click **Transcribe** on a single incoming voice note to convert it to text first, then optionally translate or explain it. Never uses full-tab recording (`tabCapture`).
- **Natural Speech Playback**: Uses **DeepSeek Neural TTS (`stella`)** when configured, with automatic fallback to curated natural **Microsoft Edge Online (Natural)** / Chrome voices.
- **Safe Reply Composer**: Draft in your native language, click **Translate**, preview pronunciation, and click **Insert into X** — **never auto-sends**.
- **`#Tag` Saved Phrasebook**: Organize saved words and sentences with custom `#tags` and instant search/filter, stored 100% locally in `chrome.storage.local`.

## Supported Languages

Freely combine **My Native / UI Language × Chat / Learning Language**:
**English / 简体中文 / 日本語 / 한국어 / ภาษาไทย / Tiếng Việt / Bahasa Indonesia**

## Installation (Chrome & Microsoft Edge)

1. Download [`dist/fluentx-v0.6.0.zip`](../dist/fluentx-v0.6.0.zip) and unzip it (or `git clone https://github.com/Mjgaga123/cj-x-chat.git` and use `extension/`).
2. **Google Chrome**: Open `chrome://extensions/` → enable **Developer mode** → click **Load unpacked** → select the unzipped folder → refresh X DMs.
3. **Microsoft Edge**: Open `edge://extensions/` → enable **Developer mode** → click **Load unpacked** → select the same folder → enter your API Key (e.g. DeepSeek) in Options → refresh X DMs.
