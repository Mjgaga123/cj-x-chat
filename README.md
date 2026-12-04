<div align="center">

<img src="marketing/assets/x-logo.png" alt="FluentX" width="76" />

# FluentX · 译聊 X

**Turn X (Twitter) DMs into your real-world AI language tutor — learn naturally while chatting with friends worldwide.**

[![Version](https://img.shields.io/badge/version-0.6.0-1d9bf0?style=flat-square)](dist/fluentx-v0.6.0.zip)
[![Chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](#installation-chrome--microsoft-edge)
[![Edge](https://img.shields.io/badge/Microsoft%20Edge-Supported-0078D7?style=flat-square&logo=microsoftedge&logoColor=white)](#installation-chrome--microsoft-edge)
[![Languages](https://img.shields.io/badge/Languages-7%20Supported-10b981?style=flat-square)](#supported-languages)
[![Privacy](https://img.shields.io/badge/Privacy-Local%20Storage%20%26%20BYOK-6366f1?style=flat-square)](#privacy--security)

**English** · [简体中文](docs/README.zh-CN.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [ภาษาไทย](docs/README.th.md) · [Tiếng Việt](docs/README.vi.md) · [Bahasa Indonesia](docs/README.id.md)

</div>

---

## Why FluentX?

Chatting with international friends on X DMs (`x.com/i/chat`, `x.com/messages`) is one of the best ways to practice a foreign language — until casual slang, fast voice notes, or unfamiliar idioms slow you down.

**FluentX** stays unobtrusively inside your X DMs so you read the original message first, reveal translations or grammar explanations only when you need them, transcribe single voice messages, and save useful phrases with `#tags`.

<div align="center">
  <img src="marketing/xhs-cards/02-translate-lookup.png" alt="Reveal translation on demand and instant word lookup" width="32%" />
  <img src="marketing/xhs-cards/03-grammar-qa.png" alt="Grammar breakdown and inline follow-up Q&A" width="32%" />
  <img src="marketing/xhs-cards/04-voice-tts.png" alt="Single voice note transcription and natural TTS" width="32%" />
</div>

---

## Key Features

| Feature | What it does |
| :--- | :--- |
| **Original-First Reading** | Translations stay hidden by default. Click the **eye icon** beside any incoming message to reveal or hide the translation on demand. |
| **Instant Highlight Lookup** | Highlight any unfamiliar word or short phrase in chat to pop up its **pronunciation / IPA, part of speech, context meaning**, one-click audio, and save button. |
| **Grammar Breakdown + Inline Q&A** | Click **Explain** to break down sentence structure & natural expressions, then ask **follow-up questions right inside the card** without leaving X. |
| **Single Voice Note Transcription** | Click **Transcribe** on a single incoming voice note to convert it to text first, then optionally translate or explain it. Never uses full-tab recording (`tabCapture`). |
| **Natural Speech Playback** | Uses **DeepSeek Neural TTS (`stella`)** when configured, with automatic fallback to curated natural **Microsoft Edge Online (Natural)** / Chrome voices. |
| **Safe Reply Composer** | Draft in your native language, click **Translate**, preview pronunciation, and click **Insert into X** — **never auto-sends**. Draggable floating panel. |
| **`#Tag` Saved Phrasebook** | Organize saved words and sentences with custom `#tags` and instant search/filter, stored 100% locally in `chrome.storage.local`. |

---

## Supported Languages

Freely combine **My Native / UI Language** × **Chat / Learning Language** in Settings:

| Language | Code | UI & Explanations | Chat Detection & Reply | Voice & TTS |
| :--- | :---: | :---: | :---: | :---: |
| **English** | `en` | ✅ | ✅ | ✅ |
| **简体中文 (Simplified Chinese)** | `zh` | ✅ | ✅ | ✅ |
| **日本語 (Japanese)** | `ja` | ✅ | ✅ | ✅ |
| **한국어 (Korean)** | `ko` | ✅ | ✅ | ✅ |
| **ภาษาไทย (Thai)** | `th` | ✅ | ✅ | ✅ |
| **Tiếng Việt (Vietnamese)** | `vi` | ✅ | ✅ | ✅ |
| **Bahasa Indonesia (Indonesian)** | `id` | ✅ | ✅ | ✅ |

---

## Installation (Chrome & Microsoft Edge)

### Step 1 · Download
- **Direct ZIP download**: Download [`dist/fluentx-v0.6.0.zip`](dist/fluentx-v0.6.0.zip) and unzip it to a folder; **or**
- **Clone the repository**:
  ```bash
  git clone https://github.com/Mjgaga123/cj-x-chat.git
  ```
  The unpacked extension directory is `extension/` (containing `manifest.json`).

### Step 2 · Load in Your Browser

#### Google Chrome
1. Open `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select the `extension/` folder (or the unzipped folder)
4. Refresh your open X DM tab (`https://x.com/i/chat/...`)

#### Microsoft Edge
1. Open `edge://extensions/`
2. Enable **Developer mode** (left sidebar / bottom)
3. Click **Load unpacked** and select the same `extension/` folder
4. Open the extension **Options** page and enter your API Key (e.g., a single **DeepSeek API Key** shared across translation, grammar Q&A, lookup, voice transcription, and neural TTS)
5. Refresh your open X DM tab

---

## Privacy & Security

- **BYOK (Bring Your Own Key)**: All API keys (DeepSeek / OpenAI / Groq / Deepgram / Custom OpenAI-compatible) and saved items are stored **exclusively on your device** (`chrome.storage.local`).
- **On-Demand Requests Only**: No background scraping or auto-translation. Requests are sent only when you click **Eye**, **Explain**, **Ask**, **Transcribe**, or highlight a word.
- **Never Auto-Sends**: Inserting a translated reply into the X composer never clicks Send or simulates Enter.

---

## Local Verification (For Developers)

```bash
node tests/check-manifest.mjs
node tests/check-syntax.mjs
node tests/unit-tests.mjs
node tests/run-browser-fixture.mjs
```
