/**
 * X English Companion - Manifest V3 Service Worker (v0.5.0)
 * - 不使用 tabCapture，不录制整页标签页。
 * - 仅在用户主动配置外部 Key 并触发对应操作时才发起外部网络请求。
 */
import {
  analyzeGrammarWithApi,
  askGrammarFollowUpWithApi,
  base64ToUint8Array,
  getEffectiveExternalTranslateKey,
  getEffectiveGrammarKey,
  getEffectiveTranscriptionKey,
  lookupSelectionWithApi,
  normalizeSettings,
  resolveTranscriptionProvider,
  synthesizeSpeechWithDeepSeek,
  transcribeWithProvider,
  translateWithExternalApi
} from './providers.js';

const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 通用 20 MB 安全上限（DeepSeek 内部另有 8 MiB 严格限制）

function isAllowedChatTab(tab) {
  return /^https:\/\/(x\.com|twitter\.com)\/(messages|i\/chat|chat)(?:[/?#]|$)/.test(tab?.url || '');
}

// 只允许从 X 自己的媒体域名拉单条语音
function isAllowedMediaUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h === 'twimg.com' ||
      h.endsWith('.twimg.com') ||
      h === 'x.com' ||
      h.endsWith('.x.com') ||
      h === 'twitter.com' ||
      h.endsWith('.twitter.com')
    );
  } catch {
    return false;
  }
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadSettings() {
  const stored = await chrome.storage.local.get('settings');
  return normalizeSettings(stored?.settings);
}

chrome.action.onClicked.addListener(async (tab) => {
  if (isAllowedChatTab(tab) && tab?.id != null) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'xec:togglePanel' });
      return;
    } catch {
      // 内容脚本未就绪时打开设置页
    }
  }
  await chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === 'xec:openOptions') {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'xec:translate') {
    if (!isAllowedChatTab(sender.tab)) {
      sendResponse({ error: '仅支持在 X 私信页面调用翻译。' });
      return false;
    }
    (async () => {
      try {
        const settings = await loadSettings();
        if (settings.translationEngine !== 'external' && !message.fallback) {
          throw new Error('当前为 Chrome 本地翻译模式，不会向外部发送私信内容。');
        }
        if (!getEffectiveExternalTranslateKey(settings)) {
          sendResponse({
            error: '未配置外部翻译 Key，请前往扩展设置填写。',
            code: 'NO_KEY'
          });
          return;
        }
        const text = await translateWithExternalApi({
          text: message.text,
          source: message.source,
          target: message.target,
          settings
        });
        sendResponse({ text });
      } catch (err) {
        sendResponse({
          error: err?.message || '外部翻译失败',
          code: err?.code || 'TRANSLATE_ERROR'
        });
      }
    })();
    return true;
  }

  if (message.type === 'xec:fetchAudio') {
    if (!isAllowedChatTab(sender.tab)) {
      sendResponse({ error: '仅支持在 X 私信页面拉取语音音频。' });
      return false;
    }
    (async () => {
      try {
        const url = String(message.url || '');
        if (!isAllowedMediaUrl(url)) {
          throw new Error('该语音的音频地址不在 X 媒体域名内，已拒绝拉取。');
        }
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) throw new Error(`无法下载该条语音音频（HTTP ${res.status}）`);
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength > MAX_AUDIO_BYTES) throw new Error('单条语音音频超过 20MB 限制，已停止。');
        const ct = (res.headers.get('content-type') || '').split(';')[0].trim();
        sendResponse({ audioBase64: uint8ToBase64(buf), mimeType: ct || 'audio/mp4' });
      } catch (err) {
        sendResponse({ error: err?.message || '拉取语音音频失败' });
      }
    })();
    return true;
  }

  if (message.type === 'xec:transcribeAudio') {
    if (!isAllowedChatTab(sender.tab)) {
      sendResponse({ error: '仅支持在 X 私信页面调用语音转写。' });
      return false;
    }
    (async () => {
      try {
        const settings = await loadSettings();
        if (!getEffectiveTranscriptionKey(settings)) {
          sendResponse({ error: '未配置转写 Key', code: 'NO_KEY' });
          return;
        }

        let audioBytes = null;
        let mimeType = message.mimeType || 'audio/mpeg';
        const filename = message.filename || 'voice-message.mp3';
        const durationSeconds =
          typeof message.durationSeconds === 'number' && Number.isFinite(message.durationSeconds)
            ? message.durationSeconds
            : null;

        if (message.audioBase64) {
          audioBytes = base64ToUint8Array(message.audioBase64);
        } else if (message.audioUrl && /^https:\/\//i.test(message.audioUrl)) {
          const res = await fetch(message.audioUrl);
          if (!res.ok) {
            throw new Error(`无法下载该条语音音频（HTTP ${res.status}）`);
          }
          const ct = res.headers.get('content-type');
          if (ct) mimeType = ct.split(';')[0].trim();
          const buf = await res.arrayBuffer();
          audioBytes = new Uint8Array(buf);
        } else {
          throw new Error('未获取到该条语音的音频源。');
        }

        const providerId = resolveTranscriptionProvider(settings);
        if (providerId !== 'deepseek' && audioBytes.byteLength > MAX_AUDIO_BYTES) {
          throw new Error('单条语音音频超过 20MB 限制，已停止上传。');
        }

        const result = await transcribeWithProvider({
          audioBytes,
          mimeType,
          filename,
          durationSeconds,
          settings
        });
        sendResponse({
          text: result.text,
          provider: result.provider,
          model: result.model
        });
      } catch (err) {
        sendResponse({
          error: err?.message || '语音转写失败',
          code: err?.code || 'TRANSCRIBE_ERROR'
        });
      }
    })();
    return true;
  }

  if (message.type === 'xec:analyzeGrammar') {
    if (!isAllowedChatTab(sender.tab)) {
      sendResponse({ error: '仅支持在 X 私信页面调用语法解析。' });
      return false;
    }
    (async () => {
      try {
        const settings = await loadSettings();
        if (!getEffectiveGrammarKey(settings)) {
          sendResponse({ error: '未配置解析 Key', code: 'NO_KEY' });
          return;
        }
        const result = await analyzeGrammarWithApi({
          text: message.text,
          settings
        });
        sendResponse({ result });
      } catch (err) {
        sendResponse({
          error: err?.message || '语法解析失败',
          code: err?.code || 'GRAMMAR_ERROR'
        });
      }
    })();
    return true;
  }

  if (message.type === 'xec:askGrammar') {
    if (!isAllowedChatTab(sender.tab)) {
      sendResponse({ error: '仅支持在 X 私信页面使用语法追问。' });
      return false;
    }
    (async () => {
      try {
        const settings = await loadSettings();
        if (!getEffectiveGrammarKey(settings)) {
          sendResponse({ error: '未配置解析 Key', code: 'NO_KEY' });
          return;
        }
        const answer = await askGrammarFollowUpWithApi({
          sentence: message.sentence,
          grammarResult: message.grammarResult,
          history: message.history,
          question: message.question,
          settings
        });
        sendResponse({ answer });
      } catch (err) {
        sendResponse({
          error: err?.message || '语法追问失败',
          code: err?.code || 'GRAMMAR_QA_ERROR'
        });
      }
    })();
    return true;
  }

  if (message.type === 'xec:lookupSelection') {
    if (!isAllowedChatTab(sender.tab)) {
      sendResponse({ error: '仅支持在 X 私信页面使用划词查询。' });
      return false;
    }
    (async () => {
      try {
        const settings = await loadSettings();
        if (!getEffectiveGrammarKey(settings)) {
          sendResponse({ error: '未配置查词 Key', code: 'NO_KEY' });
          return;
        }
        const result = await lookupSelectionWithApi({
          selection: message.selection,
          contextSentence: message.contextSentence,
          settings
        });
        sendResponse({ result });
      } catch (err) {
        sendResponse({
          error: err?.message || '划词查询失败',
          code: err?.code || 'LOOKUP_ERROR'
        });
      }
    })();
    return true;
  }

  if (message.type === 'xec:synthesizeSpeech') {
    if (!isAllowedChatTab(sender.tab)) {
      sendResponse({ error: '仅支持在 X 私信页面调用朗读合成。' });
      return false;
    }
    (async () => {
      try {
        const settings = await loadSettings();
        if (!String(settings?.deepseekApiKey || '').trim()) {
          sendResponse({ error: '未配置 DeepSeek Key', code: 'NO_KEY' });
          return;
        }
        const { audioBytes, mimeType } = await synthesizeSpeechWithDeepSeek({
          text: message.text,
          voiceId: message.voiceId || 'stella',
          settings
        });
        sendResponse({
          audioBase64: uint8ToBase64(audioBytes),
          mimeType
        });
      } catch (err) {
        sendResponse({
          error: err?.message || '语音合成失败',
          code: err?.code || 'TTS_ERROR'
        });
      }
    })();
    return true;
  }

  return false;
});
