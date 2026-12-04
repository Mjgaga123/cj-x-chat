/**
 * X English Companion - 核心纯逻辑与 DOM 判定规则
 * 同时兼容浏览器 Content Script（挂到 globalThis.XECLogic）与 Node.js 测试环境。
 */
(function (root) {
  'use strict';

  // 允许触发插件的 X 私信路径（兼容 /messages、/i/chat、/chat 及其子路径）
  const CHAT_PATH_REGEX = /^\/(messages|i\/chat|chat)(?:[/?#]|$)/;

  // 选择器清单：区分继承自旧原型候选与第一期新增候选
  const MESSAGE_TEXT_SELECTORS = [
    // 来自旧原型 v0.1 候选
    '[data-testid="messageEntry"] [data-testid="tweetText"]',
    '[data-testid="messageEntry"] [data-testid="messageText"]',
    '[data-testid="messageEntry"] [data-testid="message-text"]',
    '[data-testid="messageText"]',
    '[data-testid="message-text"]',
    '[data-testid="message-content"]',
    '[data-testid="messageContent"]',
    '[data-testid="dm-message-text"]',
    // 第一期新增候选（兼容 X 新版 Chat / DM 结构）
    '[data-testid="dmMessageText"]',
    '[data-testid="dm-message-content"]'
  ];

  const MESSAGE_ENTRY_SELECTORS = [
    '[data-testid="messageEntry"]',
    '[data-testid="message-entry"]',
    '[data-testid="dm-message-row"]',
    '[data-testid="messageRow"]',
    '[data-xec-message-row]'
  ];

  const VOICE_MESSAGE_SELECTORS = [
    '[data-testid="dmVoiceMessage"]',
    '[data-testid="voiceMessage"]',
    '[data-testid="voice-message"]',
    '[data-testid="audioMessage"]',
    '[data-testid="messageEntry"] audio',
    '[data-testid="messageEntry"] [aria-label*="Voice" i]',
    '[data-testid="messageEntry"] [aria-label*="语音"]',
    '[data-xec-voice-message]'
  ];

  const COMPOSER_SELECTORS = [
    '[data-testid="dmComposerTextInput"]',
    '[data-testid="dmComposerTextInputRichTextInputContainer"] [contenteditable="true"]',
    '[data-testid="dm-composer-input"]',
    '[role="textbox"][contenteditable="true"]',
    '[role="textbox"][contenteditable="plaintext-only"]',
    '[contenteditable="plaintext-only"]',
    'textarea:not([readonly])'
  ];

  const STATUS_ONLY_REGEX = /^(sent|seen|delivered|read|sending|failed|today|yesterday|just now|已发送|已读|已送达|刚刚|今天|昨天|\d{1,2}:\d{2}(\s?[ap]m)?)$/i;
  const VOICE_DURATION_REGEX = /^\d{1,2}:\d{2}(?:\s*\/\s*\d{1,2}:\d{2})?$/;
  const DATE_DIVIDER_REGEX = /^(?:mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|may|june|july|august|september|october|november|december)(?:[\s,./-]+\d{1,4})*(?:\s+\d{1,2}:\d{2}(?:\s?[ap]m)?)?$/i;
  const NON_MESSAGE_UI_REGEX = /^(?:voice\s+message|audio\s+message|play\s+voice\s+message|pause\s+voice\s+message|start\s+a\s+new\s+message|write\s+a\s+message|send\s+a\s+message|message\s+request|new\s+messages?|unread\s+messages?|view\s+profile|follows\s+you|not\s+following|typing\.{0,3}|is\s+typing\.{0,3}|end-to-end\s+encrypted|encrypted\s+chat|messages?\s+are\s+end-to-end\s+encrypted\.?|your\s+messages?\s+are\s+encrypted\.?|joined\s+[a-z]+\s+\d{4}|\d[\d,.kmb]*\s+(?:followers?|following|posts?)|@[a-z0-9_]{1,30}|chat\s+info|conversation\s+info|message\s+info|more\s+options|add\s+reaction|reply|react|copy|delete|report|block|accept|decline|send|forward|details|mute|unmute|pin|unpin|edit|search)$/i;
  const VOICE_LABEL_TEXT_REGEX = /^(?:voice|audio)\s+message(?:\s*[·•|-]\s*\d{1,2}:\d{2})?$/i;
  // 注意：v0.3.3 移除 [data-testid="conversation"] 与宽泛 [aria-label*="Conversations"]，
  // 避免真实打开的会话根本身带 data-testid="conversation" 时整段被排除；左侧列表项由结构/尺寸/几何边界隔离。
  const EXCLUDED_REGION_SELECTOR = [
    '[data-xec]',
    '#x-english-companion-root',
    'nav',
    'aside',
    '[role="navigation"]',
    '[role="banner"]',
    '[role="complementary"]',
    '[data-testid="DM_Conversation_List"]',
    '[aria-label*="Messages list" i]',
    '[aria-label*="Chat list" i]',
    '[aria-label*="Conversation list" i]',
    '[aria-label*="会话列表"]',
    '[aria-label*="对话列表"]',
    '[aria-label*="私信列表"]'
  ].join(',');

  const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
  const DEEPSEEK_DEFAULT_MODEL = 'deepseek-flash';
  const DEEPSEEK_ASR_ENDPOINT = 'https://api.deepseek.com/v1/tools/asr';
  const DEEPSEEK_TTS_ENDPOINT = 'https://api.deepseek.com/v1/tools/tts';
  const DEEPSEEK_MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MiB
  const DEEPSEEK_MAX_AUDIO_SECONDS = 120; // 120 秒
  const DEFAULT_SAVED_TAGS = ['口语', '生词', '句型', '地道表达', '常用回复'];

  const CHAT_PROVIDER_PRESETS = {
    deepseek: {
      id: 'deepseek',
      label: 'DeepSeek',
      baseUrl: DEEPSEEK_BASE_URL,
      model: DEEPSEEK_DEFAULT_MODEL
    },
    openai: {
      id: 'openai',
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini'
    },
    groq: {
      id: 'groq',
      label: 'Groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile'
    },
    custom: {
      id: 'custom',
      label: '自定义 OpenAI 兼容接口',
      baseUrl: '',
      model: ''
    }
  };

  const DEFAULT_SETTINGS = {
    nativeLang: 'zh', // 我的母语 / 界面语言：zh | en | ja | ko | th | vi | id
    learningLang: 'en', // 对方聊天语言 / 学习语言：en | ja | ko | th | vi | id | zh
    deepseekApiKey: '',
    translationEngine: 'local', // 'local' | 'external'（默认 Chrome 本地翻译）
    externalTranslateProvider: 'deepseek', // 'deepseek' | 'openai' | 'groq' | 'custom'
    externalTranslateBaseUrl: DEEPSEEK_BASE_URL,
    externalTranslateModel: DEEPSEEK_DEFAULT_MODEL,
    externalTranslateKey: '',
    transcriptionProvider: 'deepseek', // 'deepseek' | 'openai' | 'groq' | 'deepgram' | 'custom'
    transcriptionKey: '',
    transcriptionModel: '',
    transcriptionCustomUrl: '',
    grammarProvider: 'deepseek', // 'deepseek' | 'openai' | 'groq' | 'custom'
    grammarBaseUrl: DEEPSEEK_BASE_URL,
    grammarModel: DEEPSEEK_DEFAULT_MODEL,
    grammarApiKey: ''
  };

  function inferChatProviderFromLegacy(baseUrl, ownKey) {
    const cleanKey = String(ownKey || '').trim();
    const url = String(baseUrl || '').trim().toLowerCase();
    if (!cleanKey || !url) return 'deepseek';
    if (url.includes('api.deepseek.com')) return 'deepseek';
    if (url.includes('api.openai.com')) return 'openai';
    if (url.includes('api.groq.com')) return 'groq';
    return 'custom';
  }

  function resolveExternalTranslateProvider(settings) {
    const explicit = String(settings?.externalTranslateProvider || '').trim().toLowerCase();
    if (explicit && CHAT_PROVIDER_PRESETS[explicit]) return explicit;
    return inferChatProviderFromLegacy(settings?.externalTranslateBaseUrl, settings?.externalTranslateKey);
  }

  function resolveGrammarProvider(settings) {
    const explicit = String(settings?.grammarProvider || '').trim().toLowerCase();
    if (explicit && CHAT_PROVIDER_PRESETS[explicit]) return explicit;
    return inferChatProviderFromLegacy(settings?.grammarBaseUrl, settings?.grammarApiKey);
  }

  function resolveTranscriptionProvider(settings) {
    const explicit = String(settings?.transcriptionProvider || '').trim().toLowerCase();
    if (explicit) return explicit;
    return 'deepseek';
  }

  /**
   * 合并本机 storage 中的设置与新默认值：
   * - 若 storage 未保存某项，则采用新的 DeepSeek 默认值。
   * - 若 storage 已明确保存了服务商或 Key，则完整保留，绝不清空或擅自覆盖。
   */
  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const merged = { ...DEFAULT_SETTINGS, ...src };
    if (!src.externalTranslateProvider) {
      merged.externalTranslateProvider = resolveExternalTranslateProvider(src);
    }
    if (!src.grammarProvider) {
      merged.grammarProvider = resolveGrammarProvider(src);
    }
    if (!src.transcriptionProvider) {
      merged.transcriptionProvider = 'deepseek';
    }
    return merged;
  }

  function getEffectiveExternalTranslateKey(settings) {
    const provider = resolveExternalTranslateProvider(settings);
    if (provider === 'deepseek') {
      return String(settings?.deepseekApiKey || '').trim();
    }
    return String(settings?.externalTranslateKey || '').trim();
  }

  function getEffectiveTranscriptionKey(settings) {
    const provider = resolveTranscriptionProvider(settings);
    if (provider === 'deepseek') {
      return String(settings?.deepseekApiKey || '').trim();
    }
    return String(settings?.transcriptionKey || '').trim();
  }

  function getEffectiveGrammarKey(settings) {
    const provider = resolveGrammarProvider(settings);
    if (provider === 'deepseek') {
      return String(settings?.deepseekApiKey || '').trim();
    }
    return String(settings?.grammarApiKey || '').trim();
  }

  function isChatPath(pathname) {
    return CHAT_PATH_REGEX.test(String(pathname || ''));
  }

  // 去掉链接：带协议的 URL、www. 开头、常见域名或「域名 + 路径」形式（如 onlyfans.com/xxx/c21）
  const BARE_DOMAIN_REGEX =
    /(?:^|[\s(（])(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|me|tv|app|ly|gg|xyz|link|fans|info|us|uk|cc|ai|dev|page|site|club|live|shop|store|bio|to)(?:\/\S*)?(?=$|[\s),.!?，。！？)])/gi;
  const DOMAIN_WITH_PATH_REGEX = /(?:^|\s)[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*/gi;

  function stripUrls(text) {
    return String(text || '')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/\bwww\.\S+/gi, ' ')
      .replace(DOMAIN_WITH_PATH_REGEX, ' ')
      .replace(BARE_DOMAIN_REGEX, ' ')
      .trim();
  }

  function countChineseChars(text) {
    const matches = String(text || '').match(/[\p{Script=Han}]/gu);
    return matches ? matches.length : 0;
  }

  function countLatinLetters(text) {
    const matches = stripUrls(text).match(/[A-Za-zÀ-ỹ]/g);
    return matches ? matches.length : 0;
  }

  function countJapaneseKana(text) {
    const matches = String(text || '').match(/[\u3040-\u309f\u30a0-\u30ff]/g);
    return matches ? matches.length : 0;
  }

  function countKoreanChars(text) {
    const matches = String(text || '').match(/[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/g);
    return matches ? matches.length : 0;
  }

  function countThaiChars(text) {
    const matches = String(text || '').match(/[\u0e00-\u0e7f]/g);
    return matches ? matches.length : 0;
  }

  function countVietnameseDiacritics(text) {
    const matches = stripUrls(text).match(/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi);
    return matches ? matches.length : 0;
  }

  function hasChinese(text) {
    return countChineseChars(text) > 0;
  }

  function hasEnglish(text) {
    return /[A-Za-z]{2,}/.test(stripUrls(text));
  }

  function countCharsForLang(text, langCode) {
    const code = String(langCode || 'en').toLowerCase();
    if (code === 'zh') return countChineseChars(text);
    if (code === 'ja') return countJapaneseKana(text) * 2 + (countJapaneseKana(text) > 0 ? countChineseChars(text) : 0);
    if (code === 'ko') return countKoreanChars(text);
    if (code === 'th') return countThaiChars(text);
    if (code === 'vi') return countVietnameseDiacritics(text) * 2 + countLatinLetters(text);
    if (code === 'id' || code === 'en') return countLatinLetters(text);
    return countLatinLetters(text);
  }

  /**
   * 过滤明显的系统提示、日期分割线、@handle、语音标签等非聊天消息文案
   */
  function isLikelyNonMessageText(text) {
    const clean = String(text || '').trim().replace(/\s+/g, ' ');
    if (!clean) return true;
    if (STATUS_ONLY_REGEX.test(clean)) return true;
    if (VOICE_DURATION_REGEX.test(clean)) return true;
    if (DATE_DIVIDER_REGEX.test(clean)) return true;
    if (NON_MESSAGE_UI_REGEX.test(clean)) return true;
    if (VOICE_LABEL_TEXT_REGEX.test(clean)) return true;
    if (clean.length <= 140 && /end-to-end encrypted/i.test(clean)) return true;
    return false;
  }

  /**
   * 判断一条消息文本是否属于目标学习语言（支持 en / ja / ko / th / vi / id / zh）
   */
  function isIncomingLearningText(text, learningLang = 'en', nativeLang = 'zh') {
    const clean = String(text || '').trim();
    if (!clean || clean.length > 5000) return false;
    if (STATUS_ONLY_REGEX.test(clean)) return false;

    const learn = String(learningLang || 'en').toLowerCase();
    const native = String(nativeLang || 'zh').toLowerCase();
    const stripped = stripUrls(clean);
    if (!stripped) return false;

    if (learn === 'ja') {
      const kana = countJapaneseKana(stripped);
      const han = countChineseChars(stripped);
      if (kana >= 1) return true;
      return native !== 'zh' && han >= 2;
    }
    if (learn === 'ko') {
      return countKoreanChars(stripped) >= 2;
    }
    if (learn === 'th') {
      return countThaiChars(stripped) >= 2;
    }
    if (learn === 'zh') {
      const han = countChineseChars(stripped);
      return han >= 2 && countJapaneseKana(stripped) === 0;
    }
    if (learn === 'vi' || learn === 'id') {
      const latin = countLatinLetters(stripped);
      if (latin < 2) return false;
      const nativeNonLatin = native === 'zh' ? countChineseChars(stripped) : native === 'ja' ? countJapaneseKana(stripped) : native === 'ko' ? countKoreanChars(stripped) : native === 'th' ? countThaiChars(stripped) : 0;
      if (nativeNonLatin > 0 && nativeNonLatin >= latin) return false;
      return true;
    }

    // 默认英语（兼容原有严格规则）
    if (!hasEnglish(clean)) return false;
    const zhCount = countChineseChars(clean);
    const enCount = countLatinLetters(clean);
    if (enCount < 2) return false;
    if (zhCount > 0 && zhCount >= enCount) return false;
    return true;
  }

  /**
   * 兼容别名：判断是否为对方发来的英文消息
   */
  function isIncomingEnglishText(text) {
    return isIncomingLearningText(text, 'en', 'zh');
  }

  /**
   * 根据输入内容与用户选择的互译模式，判断翻译方向（支持全部母语 × 学习语言组合）
   * @param {string} text
   * @param {'auto'|'zh-en'|'en-zh'|'native-learning'|'learning-native'} mode
   * @param {string} [nativeLang='zh']
   * @param {string} [learningLang='en']
   */
  function detectTranslateDirection(text, mode, nativeLang = 'zh', learningLang = 'en') {
    const nat = String(nativeLang || 'zh').toLowerCase();
    const lrn = String(learningLang || 'en').toLowerCase();
    if (mode === 'zh-en' || mode === 'native-learning') {
      return { source: nat, target: lrn, resolvedBy: 'manual' };
    }
    if (mode === 'en-zh' || mode === 'learning-native') {
      return { source: lrn, target: nat, resolvedBy: 'manual' };
    }
    const clean = String(text || '').trim();
    const natScore = countCharsForLang(clean, nat);
    const lrnScore = countCharsForLang(clean, lrn);

    // 非拉丁母语（中/日/韩/泰）与拉丁学习语（英/越/印尼）混排时，母语字符权重大
    const natIsCjkOrThai = ['zh', 'ja', 'ko', 'th'].includes(nat);
    const lrnIsLatin = ['en', 'vi', 'id'].includes(lrn);
    if (natIsCjkOrThai && lrnIsLatin) {
      if (natScore > 0 && (natScore * 2 >= lrnScore || lrnScore === 0)) {
        return { source: nat, target: lrn, resolvedBy: 'auto' };
      }
      return { source: lrn, target: nat, resolvedBy: 'auto' };
    }

    if (natScore > 0 && natScore >= lrnScore) {
      return { source: nat, target: lrn, resolvedBy: 'auto' };
    }
    if (lrnScore > 0) {
      return { source: lrn, target: nat, resolvedBy: 'auto' };
    }
    return { source: nat, target: lrn, resolvedBy: 'auto' };
  }

  function parseRgba(colorStr) {
    const raw = String(colorStr || '').trim();
    if (!raw) return null;
    // 兼容逗号分隔 rgb(r, g, b) / rgba(r, g, b, a) 与现代空格分隔 rgb(r g b / a)
    const commaMatch = raw.match(
      /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?%?))?\s*\)$/i
    );
    const spaceMatch = !commaMatch
      ? raw.match(
          /^rgba?\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d*(?:\.\d+)?%?))?\s*\)$/i
        )
      : null;
    const match = commaMatch || spaceMatch;
    if (!match) return null;
    let alpha = 1;
    if (match[4] !== undefined && match[4] !== '') {
      alpha = match[4].endsWith('%') ? parseFloat(match[4]) / 100 : Number(match[4]);
    }
    return {
      r: Number(match[1]),
      g: Number(match[2]),
      b: Number(match[3]),
      a: Number.isFinite(alpha) ? alpha : 1
    };
  }

  function isTransparentColor(colorStr) {
    const raw = String(colorStr || '').trim().toLowerCase();
    if (!raw || raw === 'transparent' || raw === 'none') return true;
    const parsed = parseRgba(raw);
    if (parsed) return parsed.a <= 0.04;
    // 兼容现代 CSS 颜色函数（如 oklch(...), oklab(...), color(srgb ...), hsl(...)）
    if (/^(?:oklch|oklab|lab|lch|hsl|hsla|hwb|color)\(/.test(raw)) {
      const slashAlpha = raw.match(/\/\s*(\d*(?:\.\d+)?%?)\s*\)$/);
      if (slashAlpha) {
        const a = slashAlpha[1].endsWith('%') ? parseFloat(slashAlpha[1]) / 100 : Number(slashAlpha[1]);
        if (Number.isFinite(a)) return a <= 0.04;
      }
      return false;
    }
    return true;
  }

  function colorsDiffer(c1, c2) {
    const t1 = isTransparentColor(c1);
    const t2 = isTransparentColor(c2);
    if (t1 && t2) return false;
    if (t1 !== t2) return true;
    const p1 = parseRgba(c1);
    const p2 = parseRgba(c2);
    if (p1 && p2) {
      if (Math.abs(p1.a - p2.a) >= 0.1) return true;
      return Math.abs(p1.r - p2.r) + Math.abs(p1.g - p2.g) + Math.abs(p1.b - p2.b) >= 12;
    }
    return String(c1 || '').replace(/\s+/g, '').toLowerCase() !== String(c2 || '').replace(/\s+/g, '').toLowerCase();
  }

  function getComposedParent(node) {
    if (!node) return null;
    if (node.parentElement) return node.parentElement;
    const parentNode = node.parentNode;
    if (parentNode && parentNode.nodeType === 11 && parentNode.host) {
      return parentNode.host;
    }
    if (typeof node.getRootNode === 'function') {
      const rootNode = node.getRootNode();
      if (rootNode && rootNode !== node && rootNode.nodeType === 11 && rootNode.host) {
        return rootNode.host;
      }
    }
    return null;
  }

  function containsComposed(ancestor, descendant) {
    if (!ancestor || !descendant) return false;
    if (ancestor === descendant) return true;
    try {
      if (typeof ancestor.contains === 'function' && ancestor.contains(descendant)) return true;
    } catch {}
    let cur = descendant;
    let guard = 0;
    while (cur && guard < 120) {
      if (cur === ancestor) return true;
      cur = getComposedParent(cur);
      guard++;
    }
    return false;
  }

  function closestComposed(el, selector) {
    if (!el || !selector) return null;
    let cur = el.nodeType === 1 ? el : getComposedParent(el);
    let guard = 0;
    while (cur && cur.nodeType === 1 && guard < 120) {
      if (typeof cur.matches === 'function') {
        try {
          if (cur.matches(selector)) return cur;
        } catch {}
      }
      cur = getComposedParent(cur);
      guard++;
    }
    return null;
  }

  function isOwnExtensionNode(el, panelHost) {
    if (!el || el.nodeType !== 1) return false;
    if (panelHost && (el === panelHost || containsComposed(panelHost, el))) return true;
    if (el.id === 'x-english-companion-root') return true;
    if (typeof el.hasAttribute === 'function' && el.hasAttribute('data-xec')) return true;
    return false;
  }

  /**
   * 穿透开放 Shadow Root（el.shadowRoot）收集所有嵌套开放影子树；跳过本扩展自身注入节点。
   * 说明：闭合 Shadow Root（mode: 'closed'）的 el.shadowRoot 恒为 null，无法通过标准 DOM 进入。
   */
  function collectOpenShadowRoots(root, panelHost, out = [], visited = new Set()) {
    if (!root || visited.has(root)) return out;
    visited.add(root);
    if (typeof root.querySelectorAll !== 'function') return out;
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (isOwnExtensionNode(el, panelHost)) continue;
      const sr = el.shadowRoot;
      if (sr && !visited.has(sr)) {
        out.push(sr);
        collectOpenShadowRoots(sr, panelHost, out, visited);
      }
    }
    return out;
  }

  /**
   * 深度查询选择器：同时查询 light DOM 与所有嵌套 open shadow root（跳过扩展自身节点）。
   */
  function querySelectorAllDeep(root, selector, options = {}) {
    if (!root || !selector || typeof root.querySelectorAll !== 'function') return [];
    const panelHost = options.panelHost || null;
    const shadowRootsSet = options.shadowRootsSet || null;
    const results = [];
    const seen = new Set();

    const visitScope = (scope) => {
      if (!scope || typeof scope.querySelectorAll !== 'function') return;
      try {
        for (const hit of scope.querySelectorAll(selector)) {
          if (!seen.has(hit) && !isOwnExtensionNode(hit, panelHost)) {
            seen.add(hit);
            results.push(hit);
          }
        }
      } catch {}
      const all = scope.querySelectorAll('*');
      for (const el of all) {
        if (isOwnExtensionNode(el, panelHost)) continue;
        if (el.shadowRoot) {
          if (shadowRootsSet) shadowRootsSet.add(el.shadowRoot);
          visitScope(el.shadowRoot);
        }
      }
    };

    visitScope(root);
    return results;
  }

  /**
   * 深度收集文本节点：支持进入 open shadow root（替代无法穿透 shadow root 的 TreeWalker）
   */
  function collectTextNodesDeep(root, panelHost, out = [], shadowRootsSet = null) {
    if (!root) return out;
    const SKIP_WALK = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        if (String(node.nodeValue || '').trim()) {
          out.push(node);
        }
        return;
      }
      if (node.nodeType === 1) {
        if (SKIP_WALK.has(node.tagName) || isOwnExtensionNode(node, panelHost)) return;
        if (node.shadowRoot) {
          if (shadowRootsSet) shadowRootsSet.add(node.shadowRoot);
          walk(node.shadowRoot);
        }
      }
      const children = node.childNodes;
      if (!children || !children.length) return;
      for (let i = 0; i < children.length; i++) {
        walk(children[i]);
      }
    };
    walk(root);
    return out;
  }

  /**
   * 收集可访问的文档上下文（顶层文档 + 所有同源 iframe，含位于 open shadow root 内的 iframe）
   */
  function collectAccessibleDocuments(rootDoc, rootWin, panelHost) {
    const docs = [];
    const visitedDocs = new Set();
    let crossOriginIframes = 0;

    const visitDoc = (doc, win, iframeEl, isTop) => {
      if (!doc || visitedDocs.has(doc)) return;
      visitedDocs.add(doc);
      docs.push({ doc, win: win || doc.defaultView || rootWin, iframeEl: iframeEl || null, isTop });

      const iframes = querySelectorAllDeep(doc, 'iframe', { panelHost });
      for (const iframe of iframes) {
        if (isOwnExtensionNode(iframe, panelHost)) continue;
        try {
          const idoc = iframe.contentDocument;
          const iwin = iframe.contentWindow;
          if (idoc && idoc.body) {
            visitDoc(idoc, iwin, iframe, false);
          } else {
            crossOriginIframes++;
          }
        } catch {
          crossOriginIframes++;
        }
      }
    };

    visitDoc(rootDoc, rootWin, null, true);
    return { docs, crossOriginIframes };
  }

  function createScanStats() {
    return {
      rootsScanned: 0,
      sameOriginIframes: 0,
      crossOriginIframes: 0,
      shadowRootsEntered: 0,
      hasComposer: false,
      areaHint: '未定位',
      textCandidates: 0,
      textMounted: 0,
      voiceCandidates: 0,
      voiceMounted: 0,
      excludedReasons: {}
    };
  }

  function recordScanExclusion(stats, reason) {
    if (!stats || !reason) return;
    stats.excludedReasons[reason] = (stats.excludedReasons[reason] || 0) + 1;
  }

  function formatScanDiagnostics(stats) {
    if (!stats) return '扫描：待初始化';
    const parts = [`扫描：文字 ${stats.textMounted} · 语音 ${stats.voiceMounted}`];
    const scopeFlags = [];
    if (stats.shadowRootsEntered > 0) scopeFlags.push(`shadow:${stats.shadowRootsEntered}`);
    if (stats.sameOriginIframes > 0) scopeFlags.push(`iframe:${stats.sameOriginIframes}`);
    if (stats.crossOriginIframes > 0) scopeFlags.push(`跨源iframe:${stats.crossOriginIframes}`);
    if (scopeFlags.length) {
      parts.push(`(${scopeFlags.join(' ')})`);
    }
    const entries = Object.entries(stats.excludedReasons || {})
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    if (entries.length) {
      parts.push(`排除:${entries.map(([k, v]) => `${k}${v}`).join('/')}`);
    } else if (stats.textMounted === 0 && stats.voiceMounted === 0) {
      parts.push(
        stats.textCandidates === 0 && stats.voiceCandidates === 0
          ? `未找到候选(${stats.areaHint || '无区域'})`
          : `候选文${stats.textCandidates}/语${stats.voiceCandidates}`
      );
    }
    return parts.join(' ');
  }

  function isElementVisible(el, win) {
    if (!el || el.nodeType !== 1 || typeof el.getBoundingClientRect !== 'function') return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (win && typeof win.getComputedStyle === 'function') {
      const cs = win.getComputedStyle(el);
      if (!cs) return true;
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      const op = Number(cs.opacity);
      if (Number.isFinite(op) && op <= 0.02) return false;
    }
    return true;
  }

  function isSearchInput(el) {
    if (!el || el.nodeType !== 1) return false;
    const type = String(el.getAttribute?.('type') || el.type || '').toLowerCase();
    if (type === 'search') return true;
    const role = String(el.getAttribute?.('role') || '').toLowerCase();
    if (role === 'searchbox') return true;
    if (closestComposed(el, '[role="search"]')) return true;
    const hints = [
      el.getAttribute?.('aria-label') || '',
      el.getAttribute?.('placeholder') || '',
      el.getAttribute?.('data-testid') || '',
      el.getAttribute?.('name') || ''
    ].join(' ');
    return /(search|filter|查找|搜索)/i.test(hints);
  }

  /**
   * 判断一个 [data-testid="conversation"] 元素是否是左侧会话列表中的紧凑预览卡片，
   * 而非右侧当前打开的整个会话根容器（绝不排除包含输入框或大面积消息流的会话根）。
   */
  function isCompactConversationListItem(el, win, composerEl) {
    if (!el || el.nodeType !== 1) return false;
    const convNode = closestComposed(el, '[data-testid="conversation"]');
    if (!convNode) return false;
    if (composerEl && containsComposed(convNode, composerEl)) return false;
    if (closestComposed(convNode, '[data-testid="DM_Conversation_List"], aside, nav, [role="navigation"], [role="complementary"]')) {
      return true;
    }
    if (typeof convNode.getBoundingClientRect === 'function') {
      const r = convNode.getBoundingClientRect();
      // 只有明显是单条紧凑预览行（高 <= 136px）才按列表项排除；高大容器视为已打开会话根
      if (r.height > 0 && r.height <= 136) {
        return true;
      }
    }
    return false;
  }

  function isExcludedRegionElement(el, panelHost, options = {}) {
    if (!el || el.nodeType !== 1) return true;
    if (isOwnExtensionNode(el, panelHost)) return true;
    if (closestComposed(el, EXCLUDED_REGION_SELECTOR)) return true;
    if (options.checkConversationListItem && isCompactConversationListItem(el, options.win || null, options.composerEl || null)) {
      return true;
    }
    return false;
  }

  /**
   * 判断节点是否是气泡外层或独立的小型 UI 动作按钮（如 "Reply" / "Chat info" / "More"），
   * 用于区分「包裹真实消息气泡的 role=button / a[href] 祖先」与「不应挂控件的小操作按钮」。
   */
  function isLikelySmallActionButton(el, win) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'BUTTON') return true;
    const role = String(el.getAttribute?.('role') || '').toLowerCase();
    const isLink = tag === 'A' && Boolean(el.getAttribute?.('href'));
    if (role !== 'button' && !isLink) return false;

    const clean = extractCleanElementText(el, { stripTimeLeaves: true });
    if (!clean) return true;
    if (isLikelyNonMessageText(clean)) return true;

    const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    const words = clean.match(/[A-Za-z]{2,}/g) || [];
    // 只有很短（<=2 词且 <=18 字符且不含句末标点）的小尺寸按钮/链接才当成 UI 按钮；长消息或完整句绝不误杀
    if (rect && rect.height <= 42 && rect.width <= 150 && words.length <= 2 && clean.length <= 18 && !/[.?!,]/.test(clean)) {
      const aria = String(el.getAttribute?.('aria-label') || '');
      if (/(reply|react|more|info|menu|copy|delete|share|like|forward|edit|send|profile|close|back|search|settings|options)/i.test(`${aria} ${clean}`)) {
        return true;
      }
    }
    return false;
  }

  function isHorizontalFlex(el, win) {
    if (!el || !win || typeof win.getComputedStyle !== 'function') return false;
    const cs = win.getComputedStyle(el);
    if (!cs) return false;
    const isFlex = cs.display === 'flex' || cs.display === 'inline-flex';
    if (!isFlex) return false;
    const dir = cs.flexDirection || 'row';
    const wrap = cs.flexWrap || 'nowrap';
    return !dir.startsWith('column') && wrap === 'nowrap';
  }

  function getOpaqueBackground(el, win) {
    if (!el || !win || typeof win.getComputedStyle !== 'function') return 'rgb(255, 255, 255)';
    let cur = el;
    let guard = 0;
    while (cur && cur.nodeType === 1 && guard < 80) {
      const cs = win.getComputedStyle(cur);
      if (cs && !isTransparentColor(cs.backgroundColor)) {
        return cs.backgroundColor;
      }
      cur = getComposedParent(cur);
      guard++;
    }
    return 'rgb(255, 255, 255)';
  }

  function hasBubbleVisualStyle(el, win, referenceBg) {
    if (!el || !win || typeof win.getComputedStyle !== 'function') return false;
    const cs = win.getComputedStyle(el);
    if (!cs) return false;
    const radius = parseFloat(cs.borderTopLeftRadius || cs.borderRadius || '0') || 0;
    const bg = cs.backgroundColor || '';
    const hasDistinctBg = !isTransparentColor(bg) && (!referenceBg || colorsDiffer(bg, referenceBg));
    if (hasDistinctBg && radius >= 6) return true;
    if (hasDistinctBg) {
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      if (padX >= 8 || padY >= 6) return true;
    }
    const borderW = parseFloat(cs.borderTopWidth || '0') || 0;
    const hasBorder = borderW >= 1 && !isTransparentColor(cs.borderTopColor);
    if (hasBorder && radius >= 8) return true;
    return false;
  }

  /**
   * 提取节点纯正文：始终移除本扩展注入的 [data-xec]；支持穿透 open shadow root；
   * 在兜底模式下可选剥离独立的 <time> 和纯时间戳/状态词短叶子节点，避免把 3:42 PM 朗读或送进翻译。
   */
  function extractCleanElementText(el, options = {}) {
    if (!el) return '';
    const SKIP_TEXT_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG']);
    const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'BR', 'ARTICLE', 'SECTION', 'HEADER', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
    const parts = [];

    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const val = String(node.nodeValue || '');
        if (val) parts.push(val);
        return;
      }
      if (node.nodeType === 1) {
        if (SKIP_TEXT_TAGS.has(node.tagName)) return;
        if (typeof node.hasAttribute === 'function' && node.hasAttribute('data-xec')) return;
        if (options.stripButtons && node.tagName === 'BUTTON') return;
        if (options.stripTimeLeaves) {
          if (node.tagName === 'TIME') return;
          if (
            (node.tagName === 'SPAN' || node.tagName === 'DIV' || node.tagName === 'SMALL' || node.tagName === 'P') &&
            (!node.children || node.children.length === 0) &&
            !node.shadowRoot
          ) {
            const t = String(node.textContent || '').trim();
            if (t && (STATUS_ONLY_REGEX.test(t) || VOICE_DURATION_REGEX.test(t))) {
              return;
            }
          }
        }
        const isBlock = BLOCK_TAGS.has(node.tagName);
        if (isBlock) parts.push(' ');
        if (node.shadowRoot) {
          walk(node.shadowRoot);
        }
        const children = node.childNodes;
        if (children && children.length) {
          for (let i = 0; i < children.length; i++) {
            walk(children[i]);
          }
        }
        if (isBlock) parts.push(' ');
        return;
      }
      const children = node.childNodes;
      if (!children || !children.length) return;
      for (let i = 0; i < children.length; i++) {
        walk(children[i]);
      }
    };

    walk(el);
    return parts.join('').replace(/\s+/g, ' ').trim();
  }

  /**
   * 定位当前打开会话底部的私信输入框（支持穿透 open shadow root，排除扩展面板与左侧搜索框）
   */
  function findActiveComposer(doc, win, panelHost, options = {}) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return null;
    const selector = [
      ...COMPOSER_SELECTORS,
      '[contenteditable="true"]',
      '[contenteditable=""]',
      '[role="textbox"]'
    ].join(',');
    const raw = querySelectorAllDeep(doc, selector, {
      panelHost,
      shadowRootsSet: options.shadowRootsSet || null
    });
    const seen = new Set();
    const candidates = [];
    const vh = win?.innerHeight || 800;

    for (const el of raw) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (isExcludedRegionElement(el, panelHost)) continue;
      if (isSearchInput(el)) continue;
      if (!isElementVisible(el, win)) continue;
      if (el.getAttribute?.('aria-disabled') === 'true' || el.getAttribute?.('aria-readonly') === 'true' || el.disabled || el.readOnly) {
        continue;
      }
      // role="textbox" 非 input/textarea 且非 contenteditable 时忽略
      const isEditableTag = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
      const ceAttr = el.getAttribute?.('contenteditable');
      const isEditableCe = ceAttr === '' || ceAttr === 'true' || ceAttr === 'plaintext-only' || el.isContentEditable === true;
      if (!isEditableTag && !isEditableCe) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 16 || rect.height > 320) continue;
      candidates.push({ el, rect });
    }

    if (!candidates.length) return null;

    // 优先选择非搜索、位于视口下半部、最靠下（以及偏右）的输入框
    candidates.sort((a, b) => {
      const aLower = a.rect.bottom >= vh * 0.45 ? 1 : 0;
      const bLower = b.rect.bottom >= vh * 0.45 ? 1 : 0;
      if (aLower !== bLower) return bLower - aLower;
      if (Math.abs(a.rect.bottom - b.rect.bottom) > 20) return b.rect.bottom - a.rect.bottom;
      return b.rect.left - a.rect.left;
    });

    return candidates[0].el;
  }

  /**
   * 获取元素在当前树（含 shadowRoot 直接子元素）的直接子元素列表
   */
  function getDirectVisibleChildren(container, excludeChild, panelHost, win) {
    const rawChildren = [];
    if (container.children && container.children.length) {
      rawChildren.push(...container.children);
    }
    if (container.shadowRoot && container.shadowRoot.children && container.shadowRoot.children.length) {
      rawChildren.push(...container.shadowRoot.children);
    }
    return rawChildren.filter(
      (ch) =>
        ch !== excludeChild &&
        !containsComposed(ch, excludeChild) &&
        !isExcludedRegionElement(ch, panelHost) &&
        isElementVisible(ch, win)
    );
  }

  /**
   * 定位当前打开的会话区域（右侧会话栏 + 消息滚动区），支持穿透 open shadow root，
   * 显式划出底部输入栏与顶部栏以便排除，且不把带 data-testid="conversation" 的大会话根排除掉。
   */
  function findActiveConversationContext(doc, win, panelHost, options = {}) {
    const shadowRootsSet = options.shadowRootsSet || new Set();
    if (!doc) {
      return {
        conversationRoot: null,
        messageArea: null,
        composerEl: null,
        composerRegion: null,
        headerRegion: null,
        leftBound: 0,
        areaHint: '无文档',
        shadowRootsSet
      };
    }

    const composerEl = findActiveComposer(doc, win, panelHost, { shadowRootsSet });
    let conversationRoot = null;
    let composerRegion = null;

    if (composerEl) {
      const compRect = composerEl.getBoundingClientRect();
      let prev = composerEl;
      let cur = getComposedParent(composerEl);
      let depth = 0;

      while (cur && cur !== doc.body && cur !== doc.documentElement && depth < 20) {
        const curRect = cur.getBoundingClientRect();
        const prevRect = prev.getBoundingClientRect();
        const siblings = getDirectVisibleChildren(cur, prev, panelHost, win);

        // 仅当左侧确实存在一个高大的侧栏兄弟列时，才判定已扩到双栏大容器并截断
        const hasLeftSidebarSibling =
          prevRect.left - curRect.left >= 180 &&
          siblings.some((sib) => {
            const sr = sib.getBoundingClientRect();
            return sr.right <= prevRect.left + 24 && sr.width >= 140 && sr.height >= 200;
          });
        if (hasLeftSidebarSibling) {
          if (prevRect.height >= 200) {
            conversationRoot = prev;
          }
          break;
        }

        // 检查当前层是否在 prev 上方包含了足够高的消息区域（且非横向多栏容器）
        if (curRect.width >= 240 && curRect.height >= 200 && curRect.top <= compRect.top - 90) {
          const hasAboveContent = siblings.some((ch) => {
            const r = ch.getBoundingClientRect();
            return (
              r.height >= 100 &&
              r.width >= Math.min(200, curRect.width * 0.55) &&
              r.bottom <= prevRect.top + 36 &&
              r.left >= curRect.left - 16
            );
          });

          if (hasAboveContent) {
            conversationRoot = cur;
            if (prevRect.height <= Math.min(240, curRect.height * 0.45)) {
              composerRegion = prev;
            }
            break;
          }
        }

        prev = cur;
        cur = getComposedParent(cur);
        depth++;
      }

      if (!composerRegion) {
        composerRegion = closestComposed(composerEl, 'form') || getComposedParent(composerEl);
      }
      if (!conversationRoot) {
        // 扁平 DOM 回退：找最靠近且包住足够高度的容器（同样避免扩进双栏左侧侧栏）
        let fallbackPrev = composerEl;
        let fallbackCur = getComposedParent(composerEl);
        let fDepth = 0;
        while (fallbackCur && fallbackCur !== doc.documentElement && fDepth < 16) {
          const r = fallbackCur.getBoundingClientRect();
          const pr = fallbackPrev.getBoundingClientRect();
          if (pr.left - r.left >= 180 && pr.height >= 200 && pr.width >= 240) {
            conversationRoot = fallbackPrev;
            break;
          }
          if (r.width >= 240 && r.height >= 220 && r.top <= compRect.top - 80) {
            conversationRoot = fallbackCur;
            break;
          }
          fallbackPrev = fallbackCur;
          fallbackCur = getComposedParent(fallbackCur);
          fDepth++;
        }
      }
    }

    if (!conversationRoot) {
      // 无输入框回退：优先检查大尺寸 [data-testid="conversation"] / main / [role="main"] / section
      const mainCandidates = querySelectorAllDeep(
        doc,
        '[data-testid="conversation"], main, [role="main"], section',
        { panelHost, shadowRootsSet }
      ).filter((el) => {
        if (isExcludedRegionElement(el, panelHost, { checkConversationListItem: true, win, composerEl })) return false;
        if (!isElementVisible(el, win)) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 260 && r.height >= 220;
      });
      if (mainCandidates.length) {
        mainCandidates.sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          if (Math.abs(ra.left - rb.left) > 80) return rb.left - ra.left;
          return rb.width * rb.height - ra.width * ra.height;
        });
        conversationRoot = mainCandidates[0];
      } else {
        conversationRoot = doc.body;
      }
    }

    if (!conversationRoot) {
      return {
        conversationRoot: null,
        messageArea: null,
        composerEl,
        composerRegion,
        headerRegion: null,
        leftBound: 0,
        areaHint: '未定位',
        shadowRootsSet
      };
    }

    const convRect = conversationRoot.getBoundingClientRect();
    const compRegionRect = composerRegion ? composerRegion.getBoundingClientRect() : null;
    const availableConvHeight = compRegionRect
      ? Math.max(120, compRegionRect.top - convRect.top)
      : convRect.height;

    // 在 conversationRoot 内优先定位独立的消息滚动容器 / role="list" / role="log"（支持穿透 open shadow root）
    let messageArea = null;
    const areaCandidates = [];
    const descendants = querySelectorAllDeep(conversationRoot, 'div, section, main, ul, ol', {
      panelHost,
      shadowRootsSet
    });
    for (const el of descendants) {
      if (isExcludedRegionElement(el, panelHost, { checkConversationListItem: true, win, composerEl })) continue;
      if (composerRegion && (containsComposed(composerRegion, el) || containsComposed(el, composerRegion))) continue;
      if (!isElementVisible(el, win)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < convRect.width * 0.58 || r.height < Math.max(120, availableConvHeight * 0.42)) continue;
      if (compRegionRect && r.bottom > compRegionRect.top + 36) continue;

      const cs = win?.getComputedStyle?.(el);
      const overflowY = cs?.overflowY || '';
      const isScrollable = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
      const role = el.getAttribute?.('role') || '';
      const isListRole = role === 'list' || role === 'log' || role === 'feed';
      if (!isScrollable && !isListRole) continue;

      areaCandidates.push({
        el,
        score: (isScrollable ? 100000 : 0) + (isListRole ? 50000 : 0) + r.width * r.height
      });
    }

    if (areaCandidates.length) {
      areaCandidates.sort((a, b) => b.score - a.score);
      messageArea = areaCandidates[0].el;
    } else {
      messageArea = conversationRoot;
    }

    // 识别顶部会话头栏，避免将对方名字/操作栏当成消息
    let headerRegion = null;
    const explicitHeaders = querySelectorAllDeep(conversationRoot, 'header', { panelHost, shadowRootsSet });
    const explicitHeader = explicitHeaders[0] || null;
    if (explicitHeader && !containsComposed(messageArea, explicitHeader)) {
      headerRegion = explicitHeader;
    } else if (messageArea === conversationRoot) {
      if (explicitHeader) {
        headerRegion = explicitHeader;
      } else {
        const firstVisible = getDirectVisibleChildren(conversationRoot, composerRegion, panelHost, win)[0];
        if (firstVisible) {
          const r = firstVisible.getBoundingClientRect();
          if (r.height > 0 && r.height <= 88 && r.top <= convRect.top + 16) {
            const hasHeaderControls = querySelectorAllDeep(firstVisible, 'button, [role="button"], a[href]', {
              panelHost
            }).length > 0;
            if (hasHeaderControls) {
              headerRegion = firstVisible;
            }
          }
        }
      }
    }

    const areaRect = messageArea.getBoundingClientRect();
    let leftBound = areaRect.left;
    if (compRegionRect && compRegionRect.left > leftBound + 40) {
      leftBound = Math.max(leftBound, compRegionRect.left - 16);
    }

    const areaHint =
      messageArea === doc.body
        ? 'body'
        : messageArea !== conversationRoot
          ? 'scroll'
          : composerEl
            ? 'conv'
            : 'fallback';

    return {
      conversationRoot,
      messageArea,
      composerEl,
      composerRegion,
      headerRegion,
      leftBound,
      areaHint,
      shadowRootsSet
    };
  }

  /**
   * 解析 rgb(...) 字符串并判断是否接近 X 自己发出气泡的蓝色背景
   */
  function isOutgoingAccentBlue(bgColor) {
    const parsed = parseRgba(bgColor);
    if (!parsed || parsed.a <= 0.1) return false;
    // X 默认发出气泡蓝色为 rgb(29, 155, 240) / rgb(26, 140, 216) 等高蓝低红色系
    return parsed.b >= 200 && parsed.g >= 110 && parsed.r <= 70 && (parsed.b - parsed.r) >= 140;
  }

  function findMessageRow(el, referenceContainer) {
    if (!el) return null;
    for (const sel of MESSAGE_ENTRY_SELECTORS) {
      const hit = closestComposed(el, sel);
      if (hit) return hit;
    }
    const listItem = closestComposed(el, '[role="listitem"]');
    if (listItem) return listItem;

    // 无 data-testid 与 role="listitem" 时的宽行容器兜底：向上找最靠近且接近会话宽度的消息行（支持穿透 shadow root）
    if (typeof el.getBoundingClientRect === 'function') {
      const elRect = el.getBoundingClientRect();
      const refRect =
        referenceContainer && typeof referenceContainer.getBoundingClientRect === 'function'
          ? referenceContainer.getBoundingClientRect()
          : null;
      const minRowWidth =
        refRect && refRect.width >= 200 ? Math.max(200, refRect.width * 0.72) : Math.max(240, elRect.width * 1.25);

      let cursor = getComposedParent(el);
      let depth = 0;
      while (cursor && depth < 10) {
        if (referenceContainer && cursor === referenceContainer) break;
        if (cursor.tagName === 'BODY' || cursor.tagName === 'HTML') break;
        const r = cursor.getBoundingClientRect();
        if (r.width >= minRowWidth && r.height > 0 && r.height <= 1400) {
          return cursor;
        }
        cursor = getComposedParent(cursor);
        depth++;
      }
    }

    return getComposedParent(el);
  }

  function findVisualBubble(targetEl, row, win) {
    if (!targetEl) return targetEl;
    const explicit = closestComposed(targetEl, '[data-testid*="bubble" i], [data-xec-bubble]');
    if (explicit && (!row || containsComposed(row, explicit))) return explicit;

    if (!win || typeof targetEl.getBoundingClientRect !== 'function') return targetEl;
    const rowWidth = row && typeof row.getBoundingClientRect === 'function' ? row.getBoundingClientRect().width : 0;
    const refBg = row ? getOpaqueBackground(row, win) : null;

    let cursor = targetEl;
    let depth = 0;
    while (cursor && cursor !== row && depth < 6) {
      const r = cursor.getBoundingClientRect();
      if (rowWidth >= 160 && r.width >= rowWidth * 0.9) break;
      if (hasBubbleVisualStyle(cursor, win, refBg)) {
        return cursor;
      }
      cursor = getComposedParent(cursor);
      depth++;
    }
    return targetEl;
  }

  /**
   * 区分对方发来的消息（incoming）还是主人自己发的消息（outgoing）
   * 判定优先级：
   *   1. 显式属性（data-sender / data-is-self / data-direction / testid / aria-label）
   *   2. 结构特征（同行内有对方头像 => incoming；同行内有已发送/已读回执 => outgoing）
   *   3. 样式特征（X 蓝色发件气泡 => outgoing）
   *   4. 几何位置（气泡相对消息行/会话区右对齐 leftGap > rightGap + 24 => outgoing；左对齐 => incoming）
   *   5. CSS 对齐样式回退（flex-end => outgoing；flex-start => incoming）
   *   6. 无法判定时返回 unknown
   */
  function classifyMessageSender(targetEl, docWin, options = {}) {
    if (!targetEl) {
      return { side: 'unknown', reason: 'missing-element' };
    }
    const win = docWin || targetEl.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
    const refContainer = options?.container || null;
    const row = findMessageRow(targetEl, refContainer);

    // 1. 显式语义属性检查（穿透 open shadow root）
    const inspectNodes = [targetEl];
    let cursor = getComposedParent(targetEl);
    let depth = 0;
    while (cursor && depth < 10) {
      inspectNodes.push(cursor);
      if (cursor === row) break;
      if (refContainer && cursor === refContainer) break;
      cursor = getComposedParent(cursor);
      depth++;
    }

    for (const node of inspectNodes) {
      const ds = node.dataset || {};
      const senderAttr = String(ds.sender || ds.direction || ds.xecSender || '').toLowerCase();
      if (['self', 'me', 'own', 'outgoing', 'sent'].includes(senderAttr)) {
        return { side: 'outgoing', reason: 'explicit-data-attr' };
      }
      if (['other', 'peer', 'them', 'incoming', 'received'].includes(senderAttr)) {
        return { side: 'incoming', reason: 'explicit-data-attr' };
      }
      if (ds.isSelf === 'true' || ds.outgoing === 'true') {
        return { side: 'outgoing', reason: 'explicit-boolean-attr' };
      }
      if (ds.isSelf === 'false' || ds.incoming === 'true') {
        return { side: 'incoming', reason: 'explicit-boolean-attr' };
      }

      const testid = String(node.getAttribute?.('data-testid') || '').toLowerCase();
      if (/(outgoing|self|sent-?message|own-?message)/.test(testid)) {
        return { side: 'outgoing', reason: 'testid-keyword' };
      }
      if (/(incoming|received-?message|other-?message)/.test(testid)) {
        return { side: 'incoming', reason: 'testid-keyword' };
      }

      const aria = String(node.getAttribute?.('aria-label') || '');
      if (/^(you sent|sent by you|你发送了|我发送了)/i.test(aria)) {
        return { side: 'outgoing', reason: 'aria-label-outgoing' };
      }
    }

    // 2. 结构特征检查（头像 vs 已读/发送回执）
    if (row && typeof row.querySelectorAll === 'function') {
      const hasAvatar =
        querySelectorAllDeep(row, '[data-testid="DM_Conversation_Avatar"], [data-testid*="UserAvatar"], [data-testid*="Avatar"]').length > 0;
      if (hasAvatar) {
        return { side: 'incoming', reason: 'peer-avatar-present' };
      }

      const hasStatusNode =
        querySelectorAllDeep(row, '[data-testid="messageStatus"], [data-testid="dmMessageStatus"], [data-testid="seenIndicator"]').length > 0;
      if (hasStatusNode) {
        return { side: 'outgoing', reason: 'outgoing-status-node' };
      }
    }

    // 3. 气泡底色特征（X 发出消息常用品牌蓝底色，优先级高于内层通用 flex 样式）
    if (win && typeof win.getComputedStyle === 'function') {
      for (const node of inspectNodes) {
        if (!node || node.nodeType !== 1) continue;
        const cs = win.getComputedStyle(node);
        if (cs && isOutgoingAccentBlue(cs.backgroundColor)) {
          return { side: 'outgoing', reason: 'accent-blue-bubble' };
        }
      }
    }

    // 4. 几何位置检查（比较气泡相对消息行或会话区的左右留白，抗无 data-testid 与多层 flex 干扰）
    const geomRef = row || refContainer;
    if (geomRef && typeof targetEl.getBoundingClientRect === 'function' && typeof geomRef.getBoundingClientRect === 'function') {
      const bubbleEl = findVisualBubble(targetEl, geomRef, win);
      const bRect = bubbleEl.getBoundingClientRect();
      let rRect = geomRef.getBoundingClientRect();
      // 若行容器意外与气泡几乎同宽但提供了更宽的会话容器，改用会话容器作左右基准
      if (
        refContainer &&
        refContainer !== geomRef &&
        typeof refContainer.getBoundingClientRect === 'function' &&
        (rRect.width < 160 || bRect.width >= rRect.width * 0.9)
      ) {
        const cRect = refContainer.getBoundingClientRect();
        if (cRect.width >= 160 && bRect.width < cRect.width * 0.9) {
          rRect = cRect;
        }
      }

      if (rRect.width >= 160 && bRect.width > 0 && bRect.width < rRect.width * 0.9) {
        const leftGap = bRect.left - rRect.left;
        const rightGap = rRect.right - bRect.right;
        if (leftGap > rightGap + 24) {
          return { side: 'outgoing', reason: 'geometry-right-aligned' };
        }
        if (rightGap > leftGap + 24) {
          return { side: 'incoming', reason: 'geometry-left-aligned' };
        }
      }

      // 4B. 无 data-testid 时的左侧对方头像几何辅助（排除右下角 14-16px 小已读头像）
      if (row && typeof row.querySelectorAll === 'function' && bRect.width > 0) {
        const imgs = querySelectorAllDeep(row, 'img');
        for (const img of imgs) {
          if (containsComposed(bubbleEl, img)) continue;
          const ir = img.getBoundingClientRect();
          if (ir.width >= 22 && ir.width <= 48 && ir.height >= 22 && ir.height <= 48 && ir.right <= bRect.left + 16) {
            return { side: 'incoming', reason: 'left-peer-avatar-geom' };
          }
        }
      }
    }

    // 5. CSS 对齐样式回退（从外层行容器向内检查，先判 flex-end 再判 flex-start，避免内层文字左对齐误判）
    if (win && typeof win.getComputedStyle === 'function') {
      const outerToInner = [...inspectNodes].reverse();
      for (const node of outerToInner) {
        if (!node || node.nodeType !== 1) continue;
        const cs = win.getComputedStyle(node);
        if (!cs) continue;

        const alignSelf = cs.alignSelf || '';
        const justifyContent = cs.justifyContent || '';
        const alignItems = cs.alignItems || '';
        const flexDir = cs.flexDirection || '';
        const isRowFlex = (cs.display === 'flex' || cs.display === 'inline-flex') && !flexDir.startsWith('column');
        const isColFlex = (cs.display === 'flex' || cs.display === 'inline-flex') && flexDir.startsWith('column');

        if (alignSelf === 'flex-end' || alignSelf === 'end') {
          return { side: 'outgoing', reason: 'css-align-self-end' };
        }
        if (isRowFlex && (justifyContent === 'flex-end' || justifyContent === 'end')) {
          return { side: 'outgoing', reason: 'css-justify-end' };
        }
        if (isColFlex && (alignItems === 'flex-end' || alignItems === 'end')) {
          return { side: 'outgoing', reason: 'css-col-align-items-end' };
        }
      }
      for (const node of outerToInner) {
        if (!node || node.nodeType !== 1) continue;
        const cs = win.getComputedStyle(node);
        if (!cs) continue;

        const alignSelf = cs.alignSelf || '';
        const justifyContent = cs.justifyContent || '';
        const alignItems = cs.alignItems || '';
        const flexDir = cs.flexDirection || '';
        const isRowFlex = (cs.display === 'flex' || cs.display === 'inline-flex') && !flexDir.startsWith('column');
        const isColFlex = (cs.display === 'flex' || cs.display === 'inline-flex') && flexDir.startsWith('column');

        if (alignSelf === 'flex-start' || alignSelf === 'start') {
          return { side: 'incoming', reason: 'css-align-self-start' };
        }
        if (isRowFlex && (justifyContent === 'flex-start' || justifyContent === 'start')) {
          return { side: 'incoming', reason: 'css-justify-start' };
        }
        if (isColFlex && (alignItems === 'flex-start' || alignItems === 'start')) {
          return { side: 'incoming', reason: 'css-col-align-items-start' };
        }
      }
    }

    return { side: 'unknown', reason: 'no-direction-signal' };
  }

  /**
   * 仅跳过明确判定为自己发出的消息（outgoing）；对方消息（incoming）直接挂载，
   * 无法判定（unknown）时保守放行以免阻断学习，并在回执中明确说明。
   */
  function shouldAttachForSender(classification) {
    return classification?.side !== 'outgoing';
  }

  /**
   * 无 data-testid 兜底时的挂载放行保护：
   * - outgoing 严格跳过；
   * - incoming 直接放行；
   * - unknown 时：
   *   - 排除居中横幅/加密提示与偏右元素；
   *   - 明显偏左的视觉气泡或靠左纯文本块放行（避免纯文本在方向信号缺失时全被丢掉）。
   */
  function shouldAttachFallbackCandidate(targetEl, classification, context, win, isVisualBubble) {
    if (classification?.side === 'outgoing') return false;
    if (classification?.side === 'incoming') return true;
    if (!targetEl || !context?.messageArea) return false;
    if (typeof targetEl.getBoundingClientRect !== 'function') return false;
    const areaRect = context.messageArea.getBoundingClientRect();
    const bRect = findVisualBubble(targetEl, context.messageArea, win).getBoundingClientRect();
    if (areaRect.width < 160 || bRect.width <= 0) return false;
    const leftGap = bRect.left - areaRect.left;
    const rightGap = areaRect.right - bRect.right;
    const isCentered = Math.abs(leftGap - rightGap) <= 24 && leftGap >= 32;
    if (isCentered) return false;
    if (leftGap > rightGap + 12) return false;
    const maxLeftGap = Math.max(88, areaRect.width * 0.18);
    if (isVisualBubble) {
      return leftGap <= maxLeftGap && leftGap <= rightGap + 8;
    }
    // 非视觉气泡纯文本在 unknown 时要求明显靠左且右侧留白充足，防止居中/全宽说明误挂
    return leftGap <= maxLeftGap && rightGap >= 20 && rightGap >= leftGap + 12;
  }

  /**
   * 判断语音条容器内是否存在播放控制元素：
   * 兼容原生 button、[role="button"]，以及真实的 div/span/svg 播放图标或可点击图标块。
   */
  function hasVoicePlayControl(container, win) {
    if (!container || typeof container.querySelectorAll !== 'function') return false;
    if (querySelectorAllDeep(container, 'button, [role="button"], [tabindex]').length > 0) {
      return true;
    }
    // 检查播放语义 aria-label / title
    const labeled = [container, ...querySelectorAllDeep(container, '[aria-label], [title]')];
    for (const el of labeled) {
      const hint = `${el.getAttribute?.('aria-label') || ''} ${el.getAttribute?.('title') || ''}`;
      if (/(play|pause|voice|audio|播放|暂停|语音|音频)/i.test(hint)) {
        return true;
      }
    }
    // 检查小尺寸播放图标 SVG（例如 10~44px 三角/圆形播放图标）
    const svgs = querySelectorAllDeep(container, 'svg');
    for (const svg of svgs) {
      const sr = svg.getBoundingClientRect();
      if (sr.width >= 8 && sr.width <= 46 && sr.height >= 8 && sr.height <= 46) {
        if (svg.querySelector('path, polygon, circle, rect, polyline')) {
          return true;
        }
      }
    }
    // 检查可点击小圆/方图标 div/span（如 cursor: pointer 的播放键）
    const clickableIcons = querySelectorAllDeep(container, 'div, span');
    for (const el of clickableIcons) {
      if (!isElementVisible(el, win)) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 16 && r.width <= 52 && r.height >= 16 && r.height <= 52 && Math.abs(r.width - r.height) <= 10) {
        const cs = win?.getComputedStyle?.(el);
        if (cs && cs.cursor === 'pointer') return true;
      }
    }
    // 检查播放文字符号
    const rawText = String(container.textContent || '');
    if (/[▶►▷⏸❚❚]/.test(rawText)) return true;
    return false;
  }

  /**
   * 内部辅助：判断容器是否包含波形 / 音频进度 / 语音播放控件特征（支持穿透 open shadow root）
   */
  function hasVoiceWaveformOrAudioSignal(container, win) {
    if (!container || typeof container.querySelectorAll !== 'function') return false;
    if (
      querySelectorAllDeep(container, 'audio, canvas, input[type="range"], [role="slider"], [role="progressbar"]').length > 0
    ) {
      return true;
    }

    // 检查按钮或容器的 aria-label / title 语音/播放语义
    const labeledEls = [container, ...querySelectorAllDeep(container, 'button, [role="button"], [aria-label], [title]')];
    for (const el of labeledEls) {
      const hint = `${el.getAttribute?.('aria-label') || ''} ${el.getAttribute?.('title') || ''}`;
      if (/(play|pause|voice|audio|播放|暂停|语音|音频)/i.test(hint)) {
        return true;
      }
    }

    // 检查宽 SVG 波形（宽 >= 32px，含 >=3 图形或单条多段复合 path 波形）
    const svgs = querySelectorAllDeep(container, 'svg');
    for (const svg of svgs) {
      const sr = svg.getBoundingClientRect();
      if (sr.width >= 32) {
        const shapes = svg.querySelectorAll('rect, line, path, polyline, polygon');
        if (shapes.length >= 3) return true;
        for (const p of svg.querySelectorAll('path')) {
          const d = String(p.getAttribute('d') || '');
          const moveCmds = d.match(/[MLVHmlvh]/g) || [];
          if (d.length >= 24 && moveCmds.length >= 4) return true;
        }
      }
    }

    // 检查由多个细竖条 div/span 组成的波形容器（>= 4 根细竖条）
    const groups = querySelectorAllDeep(container, 'div, span');
    for (const grp of groups) {
      if (!grp.children || grp.children.length < 4) continue;
      let narrowBars = 0;
      for (const ch of grp.children) {
        if (!isElementVisible(ch, win)) continue;
        const r = ch.getBoundingClientRect();
        if (r.width >= 1 && r.width <= 10 && r.height >= 3 && r.height <= 64) {
          narrowBars++;
        }
      }
      if (narrowBars >= 4) return true;
    }

    // 检查水平音频进度条轨（宽 >= 44px、高 2~12px 且非透明）
    for (const bar of groups) {
      if (!isElementVisible(bar, win)) continue;
      const r = bar.getBoundingClientRect();
      if (r.width >= 44 && r.height >= 2 && r.height <= 12) {
        const cs = win?.getComputedStyle?.(bar);
        if (cs && !isTransparentColor(cs.backgroundColor)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 无 data-testid 兜底：在当前会话消息区内查找单条语音消息条
   * 支持：1) <audio> 节点；2) 语音 aria-label 节点；3) 「播放键(含 div/svg) + 波形 + 0:05 时长」组合结构
   * 全面支持穿透 open shadow root，并向 stats 记录候选与排除原因。
   */
  function findFallbackVoiceMessages(doc, win, context, panelHost, stats = null) {
    const area = context?.messageArea;
    if (!area || typeof area.querySelectorAll !== 'function') return [];

    const shadowRootsSet = context?.shadowRootsSet || null;
    const areaRect = area.getBoundingClientRect();
    const refBg = getOpaqueBackground(area, win);
    const maxVoiceWidth = Math.min(580, Math.max(260, areaRect.width * 0.9));
    const candidates = [];

    const areaContainsComposer = Boolean(context.composerRegion && containsComposed(area, context.composerRegion));
    const isInsideExcluded = (el) => {
      if (!el || el.nodeType !== 1) return true;
      if (isExcludedRegionElement(el, panelHost, { checkConversationListItem: true, win, composerEl: context.composerEl })) {
        return true;
      }
      if (context.composerRegion && containsComposed(context.composerRegion, el)) return true;
      if (context.headerRegion && containsComposed(context.headerRegion, el)) return true;
      if (!isElementVisible(el, win)) return true;
      const r = el.getBoundingClientRect();
      if (r.right <= context.leftBound + 4) return true;
      if (areaContainsComposer && context.composerRegion) {
        const cr = context.composerRegion.getBoundingClientRect();
        if (r.top >= cr.top - 2) return true;
      }
      return false;
    };

    const hasLargeVideo = (el) => {
      const vids = querySelectorAllDeep(el, 'video', { panelHost, shadowRootsSet });
      for (const v of vids) {
        const vr = v.getBoundingClientRect();
        if (vr.width > 120 && vr.height > 120) return true;
      }
      return false;
    };

    // 来源 1：消息区内的 <audio>（含 open shadow root）
    for (const audio of querySelectorAllDeep(area, 'audio', { panelHost, shadowRootsSet })) {
      if (isExcludedRegionElement(audio, panelHost, { checkConversationListItem: true, win, composerEl: context.composerEl })) {
        recordScanExclusion(stats, '排除区');
        continue;
      }
      if (context.composerRegion && containsComposed(context.composerRegion, audio)) continue;
      if (context.headerRegion && containsComposed(context.headerRegion, audio)) continue;

      let chosen = getComposedParent(audio);
      let cur = getComposedParent(audio);
      let depth = 0;
      while (cur && cur !== area && depth < 6) {
        const r = cur.getBoundingClientRect();
        if (r.width >= 80 && r.width <= maxVoiceWidth && r.height >= 24 && r.height <= 180) {
          chosen = cur;
          if (hasBubbleVisualStyle(cur, win, refBg)) break;
        }
        cur = getComposedParent(cur);
        depth++;
      }
      if (chosen && !isInsideExcluded(chosen)) {
        candidates.push(chosen);
      }
    }

    // 来源 2：显式语音 aria-label（含 open shadow root）
    for (const el of querySelectorAllDeep(
      area,
      '[aria-label*="voice message" i], [aria-label*="audio message" i], [aria-label*="语音消息"]',
      { panelHost, shadowRootsSet }
    )) {
      if (isInsideExcluded(el) || hasLargeVideo(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 80 && r.width <= maxVoiceWidth && r.height >= 24 && r.height <= 180) {
        candidates.push(el);
      }
    }

    // 来源 3：实机「播放键(不限 button/role=button，兼容 div/svg) + 波形 + 时长（如 0:05）」启发式
    const durationLeafSet = new Set();
    const textNodes = collectTextNodesDeep(area, panelHost, [], shadowRootsSet);
    for (const textNode of textNodes) {
      const raw = String(textNode.nodeValue || '').trim();
      if (raw && raw.length <= 16 && VOICE_DURATION_REGEX.test(raw)) {
        const leafEl = textNode.parentElement || getComposedParent(textNode);
        if (leafEl && leafEl.nodeType === 1) durationLeafSet.add(leafEl);
      }
    }
    // 补充兼容拆分成多个 span 的时长（如 <span>0</span>:<span>05</span>）
    for (const el of querySelectorAllDeep(area, 'span, div, time', { panelHost, shadowRootsSet })) {
      if (el.children && el.children.length > 3) continue;
      const raw = String(el.textContent || '').trim();
      if (raw && raw.length <= 16 && VOICE_DURATION_REGEX.test(raw)) {
        durationLeafSet.add(el);
      }
    }

    for (const leafEl of durationLeafSet) {
      if (isInsideExcluded(leafEl)) continue;
      let bestContainer = null;
      let cur = getComposedParent(leafEl);
      let depth = 0;
      let sawSizedContainer = false;
      while (cur && cur !== area && depth < 7) {
        if (isInsideExcluded(cur)) break;
        const r = cur.getBoundingClientRect();
        if (r.width > maxVoiceWidth || r.height > 180) break;
        if (r.width >= 80 && r.height >= 24 && !hasLargeVideo(cur)) {
          const cleanText = extractCleanElementText(cur);
          const wordCount = (cleanText.match(/[A-Za-z]{2,}/g) || []).length;
          if (cleanText.length <= 60 && wordCount <= 4) {
            sawSizedContainer = true;
            if (hasVoicePlayControl(cur, win) && hasVoiceWaveformOrAudioSignal(cur, win)) {
              bestContainer = cur;
              if (hasBubbleVisualStyle(cur, win, refBg)) break;
            }
          }
        }
        cur = getComposedParent(cur);
        depth++;
      }
      if (bestContainer) {
        candidates.push(bestContainer);
      } else if (sawSizedContainer) {
        recordScanExclusion(stats, '缺波形/播放');
      }
    }

    // 去重并去除父子嵌套重复（支持跨 shadow root）
    const unique = [...new Set(candidates)];
    return unique.filter((el) => !unique.some((other) => other !== el && containsComposed(el, other)));
  }

  /**
   * 在气泡容器内挑选最合适的英文正文目标节点（避免把独立角落时间戳纳入翻译与朗读）
   * 仅跳过严格位于 bubble 内部的 button / time，绝不因 bubble 自身或其祖先是 role="button" 而排除内部正文。
   */
  function pickPrimaryTextTargetInBubble(bubble, win, panelHost = null, learningLang = 'en', nativeLang = 'zh') {
    const bubbleClean = extractCleanElementText(bubble, { stripTimeLeaves: true, stripButtons: true });
    if (!bubbleClean) return bubble;

    const isInsideBubbleSubButtonOrTime = (ch) => {
      let cur = ch;
      let guard = 0;
      while (cur && cur !== bubble && guard < 20) {
        if (cur.nodeType === 1) {
          if (cur.tagName === 'BUTTON' || cur.tagName === 'TIME') return true;
          if (typeof cur.hasAttribute === 'function' && cur.hasAttribute('data-xec')) return true;
          if (isLikelySmallActionButton(cur, win)) return true;
        }
        cur = getComposedParent(cur);
        guard++;
      }
      return false;
    };

    const childBlocks = querySelectorAllDeep(bubble, 'div, p, span', { panelHost }).filter((ch) => {
      if (ch === bubble) return false;
      if (isInsideBubbleSubButtonOrTime(ch)) return false;
      if (!isElementVisible(ch, win)) return false;
      const cs = win?.getComputedStyle?.(ch);
      if (cs && cs.display === 'inline') return false;
      const t = extractCleanElementText(ch, { stripTimeLeaves: true, stripButtons: true });
      if (!t || !isIncomingLearningText(t, learningLang, nativeLang) || isLikelyNonMessageText(t)) return false;
      return t.length >= bubbleClean.length * 0.85;
    });

    if (!childBlocks.length) return bubble;

    // 选择最内层满足覆盖 85% 以上正文的块级元素
    const innermost = childBlocks.filter(
      (el) => !childBlocks.some((other) => other !== el && containsComposed(el, other))
    );
    return innermost[0] || bubble;
  }

  /**
   * 无 data-testid 兜底：在当前会话消息区内查找对方英文文字气泡
   * v0.3.3：
   * - 支持穿透 open shadow root；
   * - 不再因祖先是 role="button" 或 a[href] 而整段排除真实消息气泡；
   * - 第二层纯文本覆盖无 dir="auto" 的普通文本容器，且不再硬拒 unknown 发送方（交由 shouldAttachFallbackCandidate 保护）；
   * - 始终排除左侧会话列表、底部输入框、顶部栏、扩展悬浮面板、语音条与非消息系统提示。
   */
  function findFallbackTextMessages(doc, win, context, panelHost, voiceContainers = [], stats = null, langOptions = {}) {
    const learningLang = langOptions?.learningLang || 'en';
    const nativeLang = langOptions?.nativeLang || 'zh';
    const area = context?.messageArea;
    if (!area || typeof area.querySelectorAll !== 'function') return [];

    const shadowRootsSet = context?.shadowRootsSet || null;
    const areaRect = area.getBoundingClientRect();
    const refBg = getOpaqueBackground(area, win);
    const voiceSet = new Set(voiceContainers || []);
    const SKIP_TAGS = new Set([
      'SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'BUTTON', 'INPUT',
      'TEXTAREA', 'SELECT', 'OPTION', 'AUDIO', 'VIDEO', 'CANVAS', 'IMG',
      'IFRAME', 'HEADER', 'NAV', 'FOOTER', 'TIME', 'FORM'
    ]);

    const isInVoice = (el) => {
      for (const vc of voiceSet) {
        if (vc === el || containsComposed(vc, el) || containsComposed(el, vc)) return true;
      }
      return false;
    };

    const areaContainsComposer = Boolean(context.composerRegion && containsComposed(area, context.composerRegion));
    const isInsideExcluded = (el, trackReason = false) => {
      if (!el || el.nodeType !== 1) return true;
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (isExcludedRegionElement(el, panelHost, { checkConversationListItem: true, win, composerEl: context.composerEl })) {
        if (trackReason) recordScanExclusion(stats, '排除区');
        return true;
      }
      // 仅绝对排除编辑输入区、表单、导航、头部与原生 button 内部；绝不因祖先是 role="button" 或 a[href] 整段排除气泡
      if (
        closestComposed(
          el,
          'button, [contenteditable="true"], [contenteditable="plaintext-only"], [contenteditable=""], textarea, input, select, header, nav, form'
        )
      ) {
        if (trackReason) recordScanExclusion(stats, '排除区');
        return true;
      }
      if (isLikelySmallActionButton(el, win)) {
        if (trackReason) recordScanExclusion(stats, 'UI按钮');
        return true;
      }
      if (context.composerRegion && containsComposed(context.composerRegion, el)) {
        if (trackReason) recordScanExclusion(stats, '输入区');
        return true;
      }
      if (context.headerRegion && containsComposed(context.headerRegion, el)) {
        if (trackReason) recordScanExclusion(stats, '顶部栏');
        return true;
      }
      if (isInVoice(el)) return true;
      if (!isElementVisible(el, win)) return true;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 14 || r.height > 1400) return true;
      if (r.right <= context.leftBound + 4) {
        if (trackReason) recordScanExclusion(stats, '侧栏边界');
        return true;
      }
      if (areaContainsComposer && context.composerRegion) {
        const cr = context.composerRegion.getBoundingClientRect();
        if (r.top >= cr.top - 2) {
          if (trackReason) recordScanExclusion(stats, '输入区');
          return true;
        }
      }
      return false;
    };

    // 第一层：找视觉气泡容器（带独立背景色或圆角+边框，支持 a/div/p/span/article/li 以及 open shadow root 内节点）
    const rawBubbles = [];
    const elements = querySelectorAllDeep(area, 'div, p, span, article, li, a[href]', {
      panelHost,
      shadowRootsSet
    });
    for (const el of elements) {
      if (isInsideExcluded(el, false)) continue;
      if (querySelectorAllDeep(el, '[data-xec="text-controls"], [data-xec="voice-controls"]').length > 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width > areaRect.width * 0.94) continue;
      if (!hasBubbleVisualStyle(el, win, refBg)) continue;

      // 仅跳过纯按钮工具条（非按钮正文不足）；允许「消息气泡 + 若干快捷按钮」
      const fullClean = extractCleanElementText(el, { stripTimeLeaves: true });
      const nonBtnClean = extractCleanElementText(el, { stripTimeLeaves: true, stripButtons: true });
      if (!nonBtnClean || nonBtnClean.length < fullClean.length * 0.55) {
        recordScanExclusion(stats, 'UI按钮');
        continue;
      }
      if (!isIncomingLearningText(nonBtnClean, learningLang, nativeLang) || isLikelyNonMessageText(nonBtnClean)) {
        if (nonBtnClean && !isLikelyNonMessageText(nonBtnClean)) recordScanExclusion(stats, '非目标语言');
        continue;
      }
      rawBubbles.push(el);
    }

    // 气泡去嵌套：若外层气泡内部还有更紧密的内层视觉气泡，仅保留内层真正承载单条消息的气泡
    const leafBubbles = rawBubbles.filter(
      (el) => !rawBubbles.some((other) => other !== el && containsComposed(el, other))
    );

    const results = [];
    const coveredNodes = new Set();

    for (const bubble of leafBubbles) {
      const targetEl = pickPrimaryTextTargetInBubble(bubble, win, panelHost, learningLang, nativeLang);
      const text = extractCleanElementText(targetEl, { stripTimeLeaves: true, stripButtons: true });
      if (!isIncomingLearningText(text, learningLang, nativeLang) || isLikelyNonMessageText(text)) continue;
      results.push({ el: targetEl, bubbleEl: bubble, text, isVisualBubble: true });
      coveredNodes.add(bubble);
      coveredNodes.add(targetEl);
    }

    // 第二层：兼容无明显背景色的极简/透明消息文本块
    // 不再只查 dir="auto" 和 p；扩展至直接包含英文文本节点的普通块级/行内文本容器，并交由 shouldAttachFallbackCandidate 统一放行
    const plainPool = [];
    const plainSeen = new Set();
    const addPlainCandidate = (el) => {
      if (!el || el.nodeType !== 1 || plainSeen.has(el)) return;
      plainSeen.add(el);
      plainPool.push(el);
    };

    for (const el of querySelectorAllDeep(area, 'div[dir="auto"], p[dir="auto"], span[dir="auto"], p', {
      panelHost,
      shadowRootsSet
    })) {
      addPlainCandidate(el);
    }

    // 从开放影子树与常规 DOM 的文本节点反查无 dir="auto" 的纯文本容器
    const textNodes = collectTextNodesDeep(area, panelHost, [], shadowRootsSet);
    for (const tn of textNodes) {
      const raw = String(tn.nodeValue || '').trim();
      if (!raw || raw.length < 2 || !isIncomingLearningText(raw, learningLang, nativeLang)) continue;
      let hostEl = tn.parentElement || getComposedParent(tn);
      if (!hostEl || hostEl.nodeType !== 1) continue;
      // 若文本在行内 span/a/strong/em 里，优先升到同句的紧邻非 inline 父块（只要该父块宽度仍在单条消息内且不是整条消息流）
      let cur = hostEl;
      let steps = 0;
      while (cur && cur !== area && steps < 3) {
        const cs = win?.getComputedStyle?.(cur);
        const parent = getComposedParent(cur);
        if (!parent || parent === area) break;
        const pRect = typeof parent.getBoundingClientRect === 'function' ? parent.getBoundingClientRect() : null;
        if (
          cs &&
          cs.display === 'inline' &&
          pRect &&
          pRect.width <= areaRect.width * 0.92 &&
          pRect.height <= 420 &&
          !SKIP_TAGS.has(parent.tagName)
        ) {
          cur = parent;
          steps++;
          continue;
        }
        break;
      }
      addPlainCandidate(cur);
    }

    // 过滤第二层候选并去嵌套（只留最紧密承载整句的节点）
    const validPlain = [];
    for (const el of plainPool) {
      if (isInsideExcluded(el, false)) continue;
      if (querySelectorAllDeep(el, '[data-xec="text-controls"], [data-xec="voice-controls"]').length > 0) continue;
      let alreadyCovered = false;
      for (const c of coveredNodes) {
        if (c === el || containsComposed(c, el) || containsComposed(el, c)) {
          alreadyCovered = true;
          break;
        }
      }
      if (alreadyCovered) continue;

      const r = el.getBoundingClientRect();
      if (r.width > areaRect.width * 0.92) continue;
      const text = extractCleanElementText(el, { stripTimeLeaves: true, stripButtons: true });
      if (!isIncomingLearningText(text, learningLang, nativeLang) || isLikelyNonMessageText(text)) {
        if (text && !isLikelyNonMessageText(text)) recordScanExclusion(stats, '非目标语言');
        continue;
      }
      validPlain.push({ el, text });
    }

    const leafPlain = validPlain.filter(
      (item) => !validPlain.some((other) => other.el !== item.el && containsComposed(item.el, other.el))
    );

    for (const item of leafPlain) {
      const { el, text } = item;
      let alreadyCovered = false;
      for (const c of coveredNodes) {
        if (c === el || containsComposed(c, el) || containsComposed(el, c)) {
          alreadyCovered = true;
          break;
        }
      }
      if (alreadyCovered) continue;

      results.push({ el, bubbleEl: el, text, isVisualBubble: false });
      coveredNodes.add(el);
    }

    return results;
  }

  /**
   * 从单条语音消息节点提取音频源（仅针对当前语音消息，严禁整页录屏/tabCapture；支持穿透 open shadow root）
   */
  function extractVoiceAudioSource(container, options = {}) {
    if (!container || typeof container.querySelectorAll !== 'function') return null;

    const collectFromScope = (scope) => {
      const candidates = [];
      if (!scope || typeof scope.querySelectorAll !== 'function') return candidates;
      const mediaEls = [];
      if (scope.tagName === 'AUDIO' || scope.tagName === 'VIDEO') {
        mediaEls.push(scope);
      }
      mediaEls.push(...querySelectorAllDeep(scope, 'audio, video'));

      for (const media of mediaEls) {
        const currentSrc = media.currentSrc || media.getAttribute?.('src') || media.src || '';
        if (currentSrc) {
          candidates.push({ url: currentSrc, mediaEl: media });
        }
        const sourceEl = media.querySelector?.('source[src]');
        if (sourceEl) {
          const sUrl = sourceEl.getAttribute('src') || sourceEl.src || '';
          if (sUrl) candidates.push({ url: sUrl, mediaEl: media });
        }
      }

      // 检查自定义 data-* 属性上的直链
      const dataAttrs = ['data-audio-src', 'data-audio-url', 'data-media-url', 'data-src'];
      for (const attr of dataAttrs) {
        const direct = scope.getAttribute?.(attr);
        if (direct) candidates.push({ url: direct, mediaEl: null });
        const nested = querySelectorAllDeep(scope, `[${attr}]`)[0];
        if (nested) {
          const val = nested.getAttribute(attr);
          if (val) candidates.push({ url: val, mediaEl: nested });
        }
      }
      return candidates;
    };

    const pickValid = (list) => {
      for (const item of list) {
        const url = String(item.url || '').trim();
        if (!url) continue;
        if (url.startsWith('blob:')) {
          return { url, kind: 'blob', mediaEl: item.mediaEl };
        }
        if (url.startsWith('data:audio/')) {
          return { url, kind: 'data', mediaEl: item.mediaEl };
        }
        if (/^https?:\/\//i.test(url)) {
          return { url, kind: 'http', mediaEl: item.mediaEl };
        }
      }
      return null;
    };

    const directHit = pickValid(collectFromScope(container));
    if (directHit) return directHit;

    // 若 <audio> 与自定义语音气泡同在一条消息行内（作为兄弟节点），仅在当前单条消息行内再查一次
    const row = findMessageRow(container, options?.container || null);
    if (row && row !== container && row.tagName !== 'BODY' && row.tagName !== 'HTML') {
      const rowHit = pickValid(collectFromScope(row));
      if (rowHit) return rowHit;
    }

    return null;
  }

  function hasExternalTranslateKey(settings) {
    return Boolean(getEffectiveExternalTranslateKey(settings));
  }

  function hasTranscriptionKey(settings) {
    return Boolean(getEffectiveTranscriptionKey(settings));
  }

  function hasGrammarKey(settings) {
    return Boolean(getEffectiveGrammarKey(settings));
  }

  function readAscii(bytes, offset, length) {
    if (!bytes || offset + length > bytes.length) return '';
    let out = '';
    for (let i = 0; i < length; i++) {
      out += String.fromCharCode(bytes[offset + i]);
    }
    return out;
  }

  function detectAudioFormatLabel(bytes, mimeType) {
    if (bytes && bytes.length >= 12) {
      if (readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WAVE') {
        return 'WAV';
      }
      if (readAscii(bytes, 0, 4) === 'OggS') {
        return 'Ogg';
      }
      if (readAscii(bytes, 4, 4) === 'ftyp') {
        return 'MP4/M4A';
      }
      if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
        return 'WebM/Matroska';
      }
      if (readAscii(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
        return 'MP3/MPEG';
      }
      if (readAscii(bytes, 0, 4) === 'fLaC') {
        return 'FLAC';
      }
    }
    return String(mimeType || '未知格式').trim() || '未知格式';
  }

  /**
   * 按 DeepSeek 语音接口限制校验音频字节：
   * - 仅接受 16-bit PCM WAV 或 Ogg Opus
   * - 最长 120 秒，最大 8 MiB
   */
  function inspectDeepSeekAudioBytes(audioBytes, mimeType = '', durationSeconds = null) {
    const bytes = audioBytes instanceof Uint8Array ? audioBytes : new Uint8Array(audioBytes || 0);
    if (!bytes.byteLength) {
      return { ok: false, code: 'EMPTY_AUDIO', error: '未能获取到有效的语音音频数据。' };
    }

    if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > DEEPSEEK_MAX_AUDIO_SECONDS) {
      return {
        ok: false,
        code: 'AUDIO_TOO_LONG',
        durationSeconds,
        error: `该条语音时长（约 ${Math.ceil(durationSeconds)} 秒）超过 DeepSeek 语音接口 120 秒限制，已停止上传。`
      };
    }

    if (bytes.byteLength > DEEPSEEK_MAX_AUDIO_BYTES) {
      const sizeMiB = (bytes.byteLength / (1024 * 1024)).toFixed(2);
      return {
        ok: false,
        code: 'AUDIO_TOO_LARGE',
        error: `该条语音文件大小（${sizeMiB} MiB）超过 DeepSeek 语音接口 8 MiB 限制，已停止上传。`
      };
    }

    // 1. 检查 16-bit PCM WAV（RIFF....WAVE + fmt audioFormat=1, bitsPerSample=16）
    if (bytes.byteLength >= 44 && readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WAVE') {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let offset = 12;
      let fmt = null;
      let dataSize = null;

      while (offset + 8 <= bytes.byteLength) {
        const chunkId = readAscii(bytes, offset, 4);
        const chunkSize = view.getUint32(offset + 4, true);
        const payloadStart = offset + 8;

        if (chunkId === 'fmt ' && payloadStart + 16 <= bytes.byteLength) {
          fmt = {
            audioFormat: view.getUint16(payloadStart, true),
            numChannels: view.getUint16(payloadStart + 2, true),
            sampleRate: view.getUint32(payloadStart + 4, true),
            byteRate: view.getUint32(payloadStart + 8, true),
            bitsPerSample: view.getUint16(payloadStart + 14, true)
          };
        } else if (chunkId === 'data') {
          const remaining = Math.max(0, bytes.byteLength - payloadStart);
          dataSize = Math.min(chunkSize, remaining);
        }

        const step = 8 + chunkSize + (chunkSize % 2);
        if (step <= 8) break;
        offset += step;
      }

      if (!fmt || fmt.audioFormat !== 1 || fmt.bitsPerSample !== 16) {
        return {
          ok: false,
          code: 'UNSUPPORTED_AUDIO_FORMAT',
          format: 'WAV (非 16-bit PCM)',
          error: '当前 WAV 音频不是 16-bit PCM 格式，不被 DeepSeek 语音接口接受（仅支持 16-bit PCM WAV 或 Ogg Opus）。'
        };
      }

      const wavDuration = fmt.byteRate > 0 && dataSize != null ? dataSize / fmt.byteRate : null;
      const effectiveDuration =
        typeof wavDuration === 'number' && Number.isFinite(wavDuration) && wavDuration > 0
          ? wavDuration
          : durationSeconds;

      if (typeof effectiveDuration === 'number' && Number.isFinite(effectiveDuration) && effectiveDuration > DEEPSEEK_MAX_AUDIO_SECONDS) {
        return {
          ok: false,
          code: 'AUDIO_TOO_LONG',
          durationSeconds: effectiveDuration,
          error: `该条语音时长（约 ${Math.ceil(effectiveDuration)} 秒）超过 DeepSeek 语音接口 120 秒限制，已停止上传。`
        };
      }

      return {
        ok: true,
        format: 'wav-pcm16',
        mimeType: 'audio/wav',
        filename: 'voice-message.wav',
        durationSeconds: effectiveDuration
      };
    }

    // 2. 检查 Ogg Opus（OggS 容器头 + OpusHead 标识）
    if (bytes.byteLength >= 36 && readAscii(bytes, 0, 4) === 'OggS') {
      const scanLen = Math.min(bytes.byteLength, 256);
      const headerSlice = readAscii(bytes, 0, scanLen);
      if (headerSlice.includes('OpusHead')) {
        return {
          ok: true,
          format: 'ogg-opus',
          mimeType: 'audio/ogg',
          filename: 'voice-message.ogg',
          durationSeconds
        };
      }
      return {
        ok: false,
        code: 'UNSUPPORTED_AUDIO_FORMAT',
        format: 'Ogg (非 Opus)',
        error: '当前 Ogg 音频不是 Opus 编码，不被 DeepSeek 语音接口接受（仅支持 16-bit PCM WAV 或 Ogg Opus）。'
      };
    }

    const label = detectAudioFormatLabel(bytes, mimeType);
    return {
      ok: false,
      code: 'UNSUPPORTED_AUDIO_FORMAT',
      format: label,
      error: `当前音频格式（${label}）不被 DeepSeek 语音接口接受：DeepSeek 仅支持 16-bit PCM WAV 或 Ogg Opus（最长 120 秒、最大 8 MiB）。`
    };
  }

  /**
   * 将单声道 Float32 采样重采样至目标采样率（默认 16kHz）
   */
  function resampleFloat32Mono(samples, fromRate, toRate = 16000) {
    if (!samples || !samples.length) return new Float32Array(0);
    if (!fromRate || fromRate === toRate) return samples;

    const ratio = fromRate / toRate;
    const outLength = Math.max(1, Math.round(samples.length / ratio));
    const result = new Float32Array(outLength);

    if (ratio > 1) {
      // 降采样：按对应源区间求均值（简易抗混叠）
      let offsetResult = 0;
      let offsetBuffer = 0;
      while (offsetResult < outLength) {
        const nextOffsetBuffer = Math.min(samples.length, Math.round((offsetResult + 1) * ratio));
        let sum = 0;
        let count = 0;
        for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
          sum += samples[i];
          count++;
        }
        result[offsetResult] = count > 0 ? sum / count : 0;
        offsetResult++;
        offsetBuffer = nextOffsetBuffer;
      }
      return result;
    }

    // 升采样：线性插值
    for (let i = 0; i < outLength; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = samples[Math.min(idx, samples.length - 1)] || 0;
      const s1 = samples[Math.min(idx + 1, samples.length - 1)] || s0;
      result[i] = s0 + (s1 - s0) * frac;
    }
    return result;
  }

  /**
   * 将单声道 Float32Array 编码为标准 16-bit signed LE PCM WAV 字节数组
   */
  function encodeMonoPcm16Wav(float32Samples, sampleRate = 16000) {
    const samples = float32Samples || new Float32Array(0);
    const numChannels = 1;
    const bitsPerSample = 16;
    const bytesPerSample = bitsPerSample / 8;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = samples.length * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM fmt chunk length
    view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
      view.setInt16(offset, int16, true);
      offset += 2;
    }

    return new Uint8Array(buffer);
  }

  /**
   * 判断划词选中的文本是否适合弹出「划词即查」卡片（支持英/日/韩/泰/越/印尼/中词组，排除纯链接与超长整段）
   */
  function isLookupCandidateText(text, learningLang = 'en', nativeLang = 'zh') {
    const clean = String(text || '').trim().replace(/\s+/g, ' ');
    if (!clean || clean.length < 2 || clean.length > 80) return false;
    if (isLikelyNonMessageText(clean)) return false;
    const stripped = stripUrls(clean);
    if (!stripped) return false;
    const learn = String(learningLang || 'en').toLowerCase();
    if (['ja', 'ko', 'th', 'zh'].includes(learn)) {
      if (stripped.length > 36) return false;
      return isIncomingLearningText(stripped, learn, nativeLang);
    }
    if (!/[A-Za-zÀ-ỹ]{2,}/.test(stripped)) return false;
    const words = stripped.split(/\s+/).filter(Boolean);
    if (words.length > 8) return false;
    const zhCount = countChineseChars(stripped);
    const enCount = countLatinLetters(stripped);
    if (zhCount > 0 && zhCount >= enCount) return false;
    return true;
  }

  function normalizeTag(raw) {
    const clean = String(raw || '')
      .trim()
      .replace(/^#+/, '')
      .replace(/[#\s]+/g, ' ')
      .trim();
    if (!clean) return '';
    return clean.slice(0, 20);
  }

  function normalizeTags(rawTags) {
    const arr = Array.isArray(rawTags)
      ? rawTags
      : typeof rawTags === 'string'
        ? rawTags.split(/[,，\s]+/)
        : [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const t = normalizeTag(item);
      if (!t) continue;
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
      if (out.length >= 10) break;
    }
    return out;
  }

  function normalizeSavedTextKey(text) {
    return String(text || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function normalizeSavedItem(raw) {
    if (!raw) return null;
    const text = String(raw.text || '').trim().replace(/\s+/g, ' ');
    if (!text) return null;
    const kind = raw.kind === 'phrase' ? 'phrase' : 'sentence';
    const note = String(raw.note || '').trim();
    const sourceSentence = String(raw.sourceSentence || '').trim();
    const tags = normalizeTags(raw.tags || []);
    const id =
      String(raw.id || '').trim() ||
      `xec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : Date.now();
    return {
      id,
      text: text.slice(0, 1000),
      note: note.slice(0, 1000),
      kind,
      tags,
      sourceSentence: sourceSentence.slice(0, 1000),
      createdAt
    };
  }

  function isTextSaved(items, text) {
    const key = normalizeSavedTextKey(text);
    if (!key || !Array.isArray(items)) return false;
    return items.some((item) => normalizeSavedTextKey(item?.text) === key);
  }

  function upsertSavedItem(items, candidate, maxItems = 500) {
    const list = Array.isArray(items) ? items.filter(Boolean) : [];
    const normalized = normalizeSavedItem(candidate);
    if (!normalized) {
      return { items: [...list], added: false, updated: false, item: null };
    }
    const key = normalizeSavedTextKey(normalized.text);
    const existingIndex = list.findIndex((it) => normalizeSavedTextKey(it?.text) === key);
    if (existingIndex >= 0) {
      const prev = list[existingIndex];
      const mergedTags = normalizeTags([...(Array.isArray(prev.tags) ? prev.tags : []), ...normalized.tags]);
      const merged = {
        ...prev,
        text: normalized.text,
        kind: normalized.kind || prev.kind || 'sentence',
        note: normalized.note || prev.note || '',
        tags: mergedTags,
        sourceSentence: normalized.sourceSentence || prev.sourceSentence || '',
        createdAt: normalized.createdAt
      };
      const rest = list.filter((_, idx) => idx !== existingIndex);
      return {
        items: [merged, ...rest].slice(0, maxItems),
        added: false,
        updated: true,
        item: merged
      };
    }
    return {
      items: [normalized, ...list].slice(0, maxItems),
      added: true,
      updated: false,
      item: normalized
    };
  }

  function updateSavedItemTags(items, idOrText, nextTags) {
    const list = Array.isArray(items) ? items.filter(Boolean) : [];
    const target = String(idOrText || '').trim();
    if (!target) return { items: [...list], updated: false };
    const cleanTags = normalizeTags(nextTags);
    const key = normalizeSavedTextKey(target);
    let updated = false;
    const next = list.map((it) => {
      if (it?.id === target || normalizeSavedTextKey(it?.text) === key) {
        updated = true;
        return { ...it, tags: cleanTags };
      }
      return it;
    });
    return { items: next, updated };
  }

  function collectSavedTags(items) {
    const counts = new Map();
    for (const item of Array.isArray(items) ? items : []) {
      for (const raw of Array.isArray(item?.tags) ? item.tags : []) {
        const tag = normalizeTag(raw);
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
  }

  function filterSavedItems(items, options = {}) {
    const list = Array.isArray(items) ? items.filter(Boolean) : [];
    const activeTag = normalizeTag(options.tag || '');
    const query = String(options.query || '').trim().toLowerCase();
    return list.filter((item) => {
      if (activeTag) {
        const itemTags = normalizeTags(item.tags || []).map((t) => t.toLowerCase());
        if (!itemTags.includes(activeTag.toLowerCase())) return false;
      }
      if (query) {
        const q = query.replace(/^#/, '');
        const hay = [
          item.text || '',
          item.note || '',
          item.sourceSentence || '',
          ...(Array.isArray(item.tags) ? item.tags : [])
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function removeSavedItem(items, idOrText) {
    const list = Array.isArray(items) ? items.filter(Boolean) : [];
    const target = String(idOrText || '').trim();
    if (!target) return { items: [...list], removed: false };

    const byId = list.filter((it) => it?.id !== target);
    if (byId.length !== list.length) {
      return { items: byId, removed: true };
    }

    const key = normalizeSavedTextKey(target);
    const byText = list.filter((it) => normalizeSavedTextKey(it?.text) !== key);
    return { items: byText, removed: byText.length !== list.length };
  }

  const api = {
    CHAT_PATH_REGEX,
    MESSAGE_TEXT_SELECTORS,
    MESSAGE_ENTRY_SELECTORS,
    VOICE_MESSAGE_SELECTORS,
    COMPOSER_SELECTORS,
    DEEPSEEK_BASE_URL,
    DEEPSEEK_DEFAULT_MODEL,
    DEEPSEEK_ASR_ENDPOINT,
    DEEPSEEK_TTS_ENDPOINT,
    DEEPSEEK_MAX_AUDIO_BYTES,
    DEEPSEEK_MAX_AUDIO_SECONDS,
    DEFAULT_SAVED_TAGS,
    CHAT_PROVIDER_PRESETS,
    DEFAULT_SETTINGS,
    isChatPath,
    stripUrls,
    countChineseChars,
    countLatinLetters,
    countJapaneseKana,
    countKoreanChars,
    countThaiChars,
    countVietnameseDiacritics,
    hasChinese,
    hasEnglish,
    isLikelyNonMessageText,
    isIncomingLearningText,
    isIncomingEnglishText,
    detectTranslateDirection,
    parseRgba,
    isTransparentColor,
    colorsDiffer,
    getComposedParent,
    containsComposed,
    closestComposed,
    isOwnExtensionNode,
    collectOpenShadowRoots,
    querySelectorAllDeep,
    collectTextNodesDeep,
    collectAccessibleDocuments,
    createScanStats,
    recordScanExclusion,
    formatScanDiagnostics,
    isElementVisible,
    isSearchInput,
    isCompactConversationListItem,
    isExcludedRegionElement,
    isLikelySmallActionButton,
    isHorizontalFlex,
    hasBubbleVisualStyle,
    extractCleanElementText,
    findActiveComposer,
    findActiveConversationContext,
    isOutgoingAccentBlue,
    findMessageRow,
    classifyMessageSender,
    shouldAttachForSender,
    shouldAttachFallbackCandidate,
    hasVoicePlayControl,
    hasVoiceWaveformOrAudioSignal,
    findFallbackVoiceMessages,
    findFallbackTextMessages,
    extractVoiceAudioSource,
    normalizeSettings,
    resolveExternalTranslateProvider,
    resolveGrammarProvider,
    resolveTranscriptionProvider,
    getEffectiveExternalTranslateKey,
    getEffectiveTranscriptionKey,
    getEffectiveGrammarKey,
    hasExternalTranslateKey,
    hasTranscriptionKey,
    hasGrammarKey,
    inspectDeepSeekAudioBytes,
    resampleFloat32Mono,
    encodeMonoPcm16Wav,
    isLookupCandidateText,
    normalizeTag,
    normalizeTags,
    normalizeSavedTextKey,
    normalizeSavedItem,
    isTextSaved,
    upsertSavedItem,
    updateSavedItemTags,
    collectSavedTags,
    filterSavedItems,
    removeSavedItem
  };

  root.XECLogic = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
