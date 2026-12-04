/**
 * X English Companion - 翻译与朗读核心模块
 * - 翻译优先使用 Chrome 本地 Translator API，默认绝不把私信发往第三方。
 * - 朗读固定使用浏览器 speechSynthesis，默认 1 倍速、美式英语（en-US），无语速/口音切换。
 */
(function (root) {
  'use strict';

  const FIXED_SPEECH_RATE = 1.0;
  const FIXED_SPEECH_LANG = 'en-US';

  // 过滤 macOS/系统里机械或搞怪音色（如 Albert / Bad News / Bells / Whisper / Zarvox 等）
  const NOVELTY_VOICE_REGEX =
    /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|eddy|flo|fred|good news|grandma|grandpa|hysterical|jester|junior|kathy|organ|princess|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i;

  // 优先选择自然、清晰的美式英语人声
  const PREFERRED_US_VOICE_PATTERNS = [
    /google us english/i,
    /\bava\b/i,
    /\ballison\b/i,
    /\bsamantha\b/i,
    /\bzoe\b/i,
    /\bnicky\b/i,
    /\baaron\b/i,
    /\balex\b/i,
    /\baria\b/i,
    /\bjenny\b/i,
    /\bguy\b/i,
    /natural/i
  ];

  const localTranslatorPool = new Map();
  const translationCache = new Map();
  const ttsAudioCache = new Map(); // text -> objectURL
  let activeTtsAudio = null;
  let cachedVoices = [];

  function refreshVoices() {
    if (typeof speechSynthesis !== 'undefined' && typeof speechSynthesis.getVoices === 'function') {
      const list = speechSynthesis.getVoices();
      if (Array.isArray(list) && list.length) {
        cachedVoices = list;
      }
    }
    return cachedVoices;
  }

  if (typeof speechSynthesis !== 'undefined' && typeof speechSynthesis.addEventListener === 'function') {
    try {
      speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    } catch {}
  }

  const LANG_TO_BCP47 = {
    en: 'en-US',
    zh: 'zh-CN',
    ja: 'ja-JP',
    ko: 'ko-KR',
    th: 'th-TH',
    vi: 'vi-VN',
    id: 'id-ID'
  };

  // 各语言优先自然人声（含 Microsoft Edge Online Natural、Google、macOS 高质量音色）
  const PREFERRED_VOICES_BY_LANG = {
    'en-us': [/google us english/i, /microsoft (aria|jenny|guy).*natural/i, /\bava\b/i, /\ballison\b/i, /\bsamantha\b/i, /\bzoe\b/i, /\bnicky\b/i, /\baaron\b/i, /\balex\b/i, /natural/i],
    'ja-jp': [/microsoft (nanami|keita).*natural/i, /google 日本語/i, /\bkyoko\b/i, /\botoya\b/i, /natural/i],
    'ko-kr': [/microsoft (sunhi|injoon).*natural/i, /google 한국의/i, /\byuna\b/i, /natural/i],
    'th-th': [/microsoft (premwadee|niwat).*natural/i, /google ไทย/i, /\bkanya\b/i, /natural/i],
    'vi-vn': [/microsoft (hoaimy|namminh).*natural/i, /google tiếng việt/i, /\blinh\b/i, /natural/i],
    'id-id': [/microsoft (gadis|ardi).*natural/i, /google bahasa indonesia/i, /\bdamayanti\b/i, /natural/i],
    'zh-cn': [/microsoft (xiaoxiao|yunxi).*natural/i, /google 普通话/i, /\btingting\b/i, /natural/i]
  };

  function resolveBcp47(lang) {
    const k = String(lang || 'en').trim().toLowerCase();
    if (LANG_TO_BCP47[k]) return LANG_TO_BCP47[k];
    if (k.includes('-')) return lang;
    return FIXED_SPEECH_LANG;
  }

  function pickVoiceForLang(voices, bcp47 = FIXED_SPEECH_LANG) {
    if (!Array.isArray(voices) || !voices.length) return null;
    const norm = (s) => String(s || '').replace('_', '-').toLowerCase();
    const targetFull = norm(bcp47);
    const targetPrefix = targetFull.split('-')[0];
    const isNatural = (v) => !NOVELTY_VOICE_REGEX.test(String(v?.name || ''));

    const exactNatural = voices.filter((v) => norm(v.lang) === targetFull && isNatural(v));
    const patterns = PREFERRED_VOICES_BY_LANG[targetFull] || PREFERRED_US_VOICE_PATTERNS;
    for (const pattern of patterns) {
      const hit = exactNatural.find((v) => pattern.test(String(v.name || '')));
      if (hit) return hit;
    }
    if (exactNatural.length) {
      return exactNatural.find((v) => !v.localService) || exactNatural[0];
    }

    const prefixNatural = voices.filter((v) => norm(v.lang).startsWith(targetPrefix) && isNatural(v));
    if (prefixNatural.length) {
      return prefixNatural.find((v) => !v.localService) || prefixNatural[0];
    }

    return (
      voices.find((v) => norm(v.lang) === targetFull) ||
      voices.find((v) => norm(v.lang).startsWith(targetPrefix)) ||
      null
    );
  }

  function pickUsEnglishVoice(voices) {
    return pickVoiceForLang(voices, FIXED_SPEECH_LANG);
  }

  function speakWithBrowserSynthesis(content, onError, bcp47 = FIXED_SPEECH_LANG) {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
      onError?.('当前浏览器不支持语音朗读');
      return false;
    }
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = bcp47;
    utterance.rate = FIXED_SPEECH_RATE;

    const liveVoices = typeof speechSynthesis.getVoices === 'function' ? speechSynthesis.getVoices() : [];
    const voices = liveVoices && liveVoices.length ? liveVoices : cachedVoices;
    const voice = pickVoiceForLang(voices, bcp47);
    if (voice) {
      utterance.voice = voice;
    }

    try {
      speechSynthesis.cancel();
      speechSynthesis.speak(utterance);
      return true;
    } catch (err) {
      onError?.(err?.message || '朗读启动失败');
      return false;
    }
  }

  function base64ToBlobUrl(base64, mimeType = 'audio/wav') {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  }

  function playTtsBlobUrl(url) {
    stopSpeaking();
    const audio = new Audio(url);
    audio.__xecIgnore = true; // 告知 media-hook.js 不要把插件自己的朗读当成对方语音
    activeTtsAudio = audio;
    audio.addEventListener('ended', () => {
      if (activeTtsAudio === audio) activeTtsAudio = null;
    });
    return audio.play();
  }

  /**
   * 朗读英文（固定 1 倍速、美式英语）：
   * - 若已配置 DeepSeek API Key，优先调用 DeepSeek 神经网络自然发音（stella），并缓存本机内存避免重复请求；
   * - 未配置 Key 或合成失败时，自动降级为精选自然浏览器美式人声（过滤 macOS 机械/搞怪音色）。
   */
  function speakEnglish(text, onError, options = {}) {
    const content = String(text || '').trim();
    if (!content) {
      onError?.('没有可朗读的内容');
      return false;
    }

    const bcp47 = resolveBcp47(options?.lang || options?.settings?.learningLang || 'en');
    stopSpeaking();

    const hasDeepSeekKey = Boolean(String(options?.settings?.deepseekApiKey || '').trim());
    const canUseNeuralTts =
      hasDeepSeekKey &&
      typeof chrome !== 'undefined' &&
      typeof chrome?.runtime?.sendMessage === 'function' &&
      typeof Audio === 'function' &&
      typeof URL?.createObjectURL === 'function';

    const cacheKey = `${bcp47}::${content}`;
    if (canUseNeuralTts) {
      if (ttsAudioCache.has(cacheKey)) {
        playTtsBlobUrl(ttsAudioCache.get(cacheKey)).catch(() => {
          speakWithBrowserSynthesis(content, onError, bcp47);
        });
        return true;
      }

      chrome.runtime
        .sendMessage({
          type: 'xec:synthesizeSpeech',
          text: content,
          voiceId: 'stella'
        })
        .then((resp) => {
          if (resp?.audioBase64) {
            const url = base64ToBlobUrl(resp.audioBase64, resp.mimeType || 'audio/wav');
            if (ttsAudioCache.size >= 60) {
              const firstKey = ttsAudioCache.keys().next().value;
              const oldUrl = ttsAudioCache.get(firstKey);
              ttsAudioCache.delete(firstKey);
              try {
                URL.revokeObjectURL(oldUrl);
              } catch {}
            }
            ttsAudioCache.set(cacheKey, url);
            return playTtsBlobUrl(url);
          }
          throw new Error(resp?.error || '无音频返回');
        })
        .catch(() => {
          speakWithBrowserSynthesis(content, onError, bcp47);
        });
      return true;
    }

    return speakWithBrowserSynthesis(content, onError, bcp47);
  }

  function stopSpeaking() {
    if (activeTtsAudio) {
      try {
        activeTtsAudio.pause();
        activeTtsAudio.currentTime = 0;
      } catch {}
      activeTtsAudio = null;
    }
    if (typeof speechSynthesis !== 'undefined' && typeof speechSynthesis.cancel === 'function') {
      speechSynthesis.cancel();
    }
  }

  /**
   * 获取 Chrome 本地 Translator 实例（兼容 Chrome 138+ Translator API）
   */
  async function getLocalTranslator(source, target, onProgress) {
    const key = `${source}->${target}`;
    if (localTranslatorPool.has(key)) {
      return localTranslatorPool.get(key);
    }

    const TranslatorAPI = globalThis.Translator || globalThis.self?.Translator;
    if (!TranslatorAPI || typeof TranslatorAPI.create !== 'function') {
      throw new Error('当前浏览器（如 Edge 或旧版 Chrome）未启用内置本地翻译 API，请在设置中填写 DeepSeek 等 API Key。');
    }

    const promise = (async () => {
      const pair = { sourceLanguage: source, targetLanguage: target };
      if (typeof TranslatorAPI.availability === 'function') {
        const avail = await TranslatorAPI.availability(pair);
        if (avail === 'unavailable') {
          throw new Error('当前语言对的 Chrome 本地翻译模型不可用，可在设置中配置外部翻译接口。');
        }
      }
      return TranslatorAPI.create({
        ...pair,
        monitor(m) {
          m?.addEventListener?.('downloadprogress', (e) => {
            if (typeof e?.loaded === 'number') {
              onProgress?.(`正在下载 Chrome 本地语言模型 ${Math.round(e.loaded * 100)}%…`);
            }
          });
        }
      });
    })();

    localTranslatorPool.set(key, promise);
    try {
      return await promise;
    } catch (err) {
      localTranslatorPool.delete(key);
      throw err;
    }
  }

  /**
   * 统一翻译入口：
   * - 默认走 Chrome 本地翻译，不发送私信给任何第三方。
   * - 仅当用户在设置中明确切换到 external 且填写了外部翻译 Key 时，才通过 background 发起外部请求。
   */
  async function translateText({ text, source, target, settings, onProgress }) {
    const clean = String(text || '').trim();
    if (!clean) return '';

    const engine = settings?.translationEngine || 'local';
    const cacheKey = JSON.stringify([engine, source, target, clean]);
    if (translationCache.has(cacheKey)) {
      return translationCache.get(cacheKey);
    }

    let translated = '';
    if (engine === 'external') {
      const logic = globalThis.XECLogic;
      const provider = logic?.resolveExternalTranslateProvider
        ? logic.resolveExternalTranslateProvider(settings)
        : (settings?.externalTranslateProvider || 'deepseek');
      const effectiveKey = logic?.getEffectiveExternalTranslateKey
        ? logic.getEffectiveExternalTranslateKey(settings)
        : (provider === 'deepseek'
            ? String(settings?.deepseekApiKey || '').trim()
            : String(settings?.externalTranslateKey || '').trim());

      if (!effectiveKey) {
        const msg =
          provider === 'deepseek'
            ? '未配置外部翻译 Key：请前往扩展设置顶部「API 设置」填写 DeepSeek API Key。'
            : '未配置外部翻译 Key：请前往扩展设置填写外部翻译 API Key。';
        const err = new Error(msg);
        err.code = 'NO_KEY';
        throw err;
      }
      const resp = await chrome.runtime.sendMessage({
        type: 'xec:translate',
        text: clean,
        source,
        target
      });
      if (resp?.error) {
        throw new Error(resp.error);
      }
      translated = String(resp?.text || '').trim();
    } else {
      try {
        const translator = await getLocalTranslator(source, target, onProgress);
        translated = String(await translator.translate(clean)).trim();
      } catch (localErr) {
        // 本地翻译不可用时，如果用户已在设置里填了 Key（默认 DeepSeek），自动改用外部翻译
        const logic = globalThis.XECLogic;
        const hasKey = logic?.getEffectiveExternalTranslateKey
          ? Boolean(logic.getEffectiveExternalTranslateKey(settings))
          : false;
        if (!hasKey) throw localErr;
        onProgress?.('本地翻译不可用，改用设置里的 DeepSeek 翻译…');
        const resp = await chrome.runtime.sendMessage({
          type: 'xec:translate',
          text: clean,
          source,
          target,
          fallback: true
        });
        if (resp?.error) {
          throw new Error(`${localErr?.message || '本地翻译失败'}；外部翻译也失败：${resp.error}`);
        }
        translated = String(resp?.text || '').trim();
      }
    }

    if (translationCache.size > 300) {
      translationCache.clear();
    }
    translationCache.set(cacheKey, translated);
    return translated;
  }

  function clearTranslationCache() {
    translationCache.clear();
  }

  root.XECTranslator = {
    FIXED_SPEECH_RATE,
    FIXED_SPEECH_LANG,
    resolveBcp47,
    pickVoiceForLang,
    pickUsEnglishVoice,
    speakText: speakEnglish,
    speakEnglish,
    stopSpeaking,
    getLocalTranslator,
    translateText,
    clearTranslationCache
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.XECTranslator;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
