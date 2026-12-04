(() => {
  'use strict';

  const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
  const DEEPSEEK_DEFAULT_MODEL = 'deepseek-flash';

  const CHAT_PROVIDER_PRESETS = {
    deepseek: {
      baseUrl: DEEPSEEK_BASE_URL,
      model: DEEPSEEK_DEFAULT_MODEL
    },
    openai: {
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini'
    },
    groq: {
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile'
    },
    custom: {
      baseUrl: '',
      model: ''
    }
  };

  const DEFAULT_SETTINGS = {
    nativeLang: 'zh',
    learningLang: 'en',
    deepseekApiKey: '',
    translationEngine: 'local',
    externalTranslateProvider: 'deepseek',
    externalTranslateBaseUrl: DEEPSEEK_BASE_URL,
    externalTranslateModel: DEEPSEEK_DEFAULT_MODEL,
    externalTranslateKey: '',
    transcriptionProvider: 'deepseek',
    transcriptionKey: '',
    transcriptionModel: '',
    transcriptionCustomUrl: '',
    grammarProvider: 'deepseek',
    grammarBaseUrl: DEEPSEEK_BASE_URL,
    grammarModel: DEEPSEEK_DEFAULT_MODEL,
    grammarApiKey: ''
  };

  const PROVIDER_DEFAULT_MODELS = {
    deepseek: '',
    openai: 'gpt-4o-mini-transcribe',
    groq: 'whisper-large-v3-turbo',
    deepgram: 'nova-3',
    custom: 'whisper-1'
  };

  const BUILTIN_HOSTS = new Set([
    'https://api.deepseek.com',
    'https://api.openai.com',
    'https://api.groq.com',
    'https://api.deepgram.com'
  ]);

  const $ = (id) => document.getElementById(id);

  function inferLegacyChatProvider(baseUrl, ownKey) {
    const cleanKey = String(ownKey || '').trim();
    const url = String(baseUrl || '').trim().toLowerCase();
    if (!cleanKey || !url) return 'deepseek';
    if (url.includes('api.deepseek.com')) return 'deepseek';
    if (url.includes('api.openai.com')) return 'openai';
    if (url.includes('api.groq.com')) return 'groq';
    return 'custom';
  }

  function normalizeStoredSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const merged = { ...DEFAULT_SETTINGS, ...src };
    if (!src.externalTranslateProvider) {
      merged.externalTranslateProvider = inferLegacyChatProvider(src.externalTranslateBaseUrl, src.externalTranslateKey);
    }
    if (!src.grammarProvider) {
      merged.grammarProvider = inferLegacyChatProvider(src.grammarBaseUrl, src.grammarApiKey);
    }
    if (!src.transcriptionProvider) {
      merged.transcriptionProvider = 'deepseek';
    }
    return merged;
  }

  function setStatus(text, isError = false) {
    const el = $('status');
    el.textContent = text;
    el.classList.toggle('error', Boolean(isError));
  }

  function applyChatProviderPreset(providerId, baseUrlId, modelId) {
    const preset = CHAT_PROVIDER_PRESETS[providerId];
    if (!preset) return;
    if (preset.baseUrl) {
      $(baseUrlId).value = preset.baseUrl;
    }
    if (preset.model) {
      $(modelId).value = preset.model;
    }
  }

  function syncVisibility() {
    const engine = $('translationEngine').value;
    $('externalTranslateGroup').hidden = engine !== 'external';

    const extProvider = $('externalTranslateProvider').value;
    const extIsDeepSeek = extProvider === 'deepseek';
    $('externalTranslateSharedHint').hidden = !extIsDeepSeek;
    $('externalTranslateKeyField').hidden = extIsDeepSeek;
    const extPreset = CHAT_PROVIDER_PRESETS[extProvider] || CHAT_PROVIDER_PRESETS.deepseek;
    $('externalTranslateBaseUrl').placeholder = extPreset.baseUrl || 'https://your-api.example.com/v1';
    $('externalTranslateModel').placeholder = extPreset.model || '请输入模型名称';

    const transProvider = $('transcriptionProvider').value;
    const transIsDeepSeek = transProvider === 'deepseek';
    $('transcriptionDeepSeekHint').hidden = !transIsDeepSeek;
    $('transcriptionOwnFields').hidden = transIsDeepSeek;
    $('customTranscribeGroup').hidden = transProvider !== 'custom';
    $('transcriptionModel').placeholder = PROVIDER_DEFAULT_MODELS[transProvider] || 'whisper-1';

    const grammarProvider = $('grammarProvider').value;
    const grammarIsDeepSeek = grammarProvider === 'deepseek';
    $('grammarSharedHint').hidden = !grammarIsDeepSeek;
    $('grammarKeyField').hidden = grammarIsDeepSeek;
    const grammarPreset = CHAT_PROVIDER_PRESETS[grammarProvider] || CHAT_PROVIDER_PRESETS.deepseek;
    $('grammarBaseUrl').placeholder = grammarPreset.baseUrl || 'https://your-api.example.com/v1';
    $('grammarModel').placeholder = grammarPreset.model || '请输入模型名称';
  }

  async function maybeRequestHostPermission(urlStr) {
    if (!urlStr || !/^https:\/\//i.test(urlStr)) return true;
    try {
      const origin = new URL(urlStr).origin;
      if (BUILTIN_HOSTS.has(origin)) return true;
      if (!chrome?.permissions?.request) return true;
      const pattern = `${origin}/*`;
      const granted = await chrome.permissions.request({ origins: [pattern] });
      return Boolean(granted);
    } catch {
      return false;
    }
  }

  function renderSavedList(items) {
    const list = Array.isArray(items) ? items : [];
    const countEl = $('savedCount');
    const emptyEl = $('savedEmpty');
    const listEl = $('savedList');
    if (!listEl) return;

    if (countEl) countEl.textContent = String(list.length);
    if (emptyEl) emptyEl.hidden = list.length > 0;
    listEl.replaceChildren();

    for (const item of list) {
      if (!item || !item.text) continue;
      const row = document.createElement('div');
      row.className = 'saved-item';
      row.setAttribute('role', 'listitem');
      row.dataset.savedId = item.id || '';

      const body = document.createElement('div');
      body.className = 'saved-item-body';

      const head = document.createElement('div');
      head.className = 'saved-item-head';

      const tag = document.createElement('span');
      tag.className = 'saved-tag';
      tag.textContent = item.kind === 'phrase' ? '词句' : '句子';

      const textEl = document.createElement('span');
      textEl.className = 'saved-text';
      textEl.textContent = item.text;

      head.append(tag, textEl);
      if (Array.isArray(item.tags) && item.tags.length) {
        for (const t of item.tags) {
          const tEl = document.createElement('span');
          tEl.className = 'saved-tag';
          tEl.style.background = '#f1f5f9';
          tEl.style.color = '#334155';
          tEl.textContent = `#${String(t).replace(/^#+/, '')}`;
          head.appendChild(tEl);
        }
      }
      body.appendChild(head);

      if (item.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'saved-note';
        noteEl.textContent = item.note;
        body.appendChild(noteEl);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-delete';
      delBtn.dataset.action = 'delete-saved';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', async () => {
        const cur = await chrome.storage.local.get('savedItems');
        const next = (Array.isArray(cur?.savedItems) ? cur.savedItems : []).filter(
          (it) => it?.id !== item.id && it?.text !== item.text
        );
        await chrome.storage.local.set({ savedItems: next });
        renderSavedList(next);
      });

      row.append(body, delBtn);
      listEl.appendChild(row);
    }
  }

  function applyOptionsI18n(langCode) {
    const I18n = globalThis.XECI18n;
    if (!I18n) return;
    const t = (k) => I18n.t(langCode, k);
    if ($('optTitle')) $('optTitle').textContent = t('optTitle');
    if ($('optSubtitle')) $('optSubtitle').textContent = t('optSubtitle');
    if ($('optLangHeading')) $('optLangHeading').textContent = t('optLangSection');
    if ($('optNativeLangLabel')) $('optNativeLangLabel').textContent = t('optNativeLang');
    if ($('optLearningLangLabel')) $('optLearningLangLabel').textContent = t('optLearningLang');
    if ($('saveBtn')) $('saveBtn').textContent = t('optSaveBtn');
    if ($('clearKeysBtn')) $('clearKeysBtn').textContent = t('optClearKeysBtn');
    document.title = t('optTitle');
  }

  async function load() {
    const data = await chrome.storage.local.get('settings');
    const s = normalizeStoredSettings(data?.settings);
    if ($('nativeLang')) $('nativeLang').value = s.nativeLang || 'zh';
    if ($('learningLang')) $('learningLang').value = s.learningLang || 'en';
    $('deepseekApiKey').value = s.deepseekApiKey;
    $('translationEngine').value = s.translationEngine;
    $('externalTranslateProvider').value = s.externalTranslateProvider;
    $('externalTranslateBaseUrl').value = s.externalTranslateBaseUrl;
    $('externalTranslateModel').value = s.externalTranslateModel;
    $('externalTranslateKey').value = s.externalTranslateKey;
    $('transcriptionProvider').value = s.transcriptionProvider;
    $('transcriptionKey').value = s.transcriptionKey;
    $('transcriptionModel').value = s.transcriptionModel;
    $('transcriptionCustomUrl').value = s.transcriptionCustomUrl;
    $('grammarProvider').value = s.grammarProvider;
    $('grammarBaseUrl').value = s.grammarBaseUrl;
    $('grammarModel').value = s.grammarModel;
    $('grammarApiKey').value = s.grammarApiKey;
    applyOptionsI18n(s.nativeLang || 'zh');
    syncVisibility();

    const savedData = await chrome.storage.local.get('savedItems');
    renderSavedList(savedData?.savedItems || []);
  }

  async function save() {
    setStatus('');
    const extProvider = $('externalTranslateProvider').value;
    const extPreset = CHAT_PROVIDER_PRESETS[extProvider] || CHAT_PROVIDER_PRESETS.deepseek;
    const grammarProvider = $('grammarProvider').value;
    const grammarPreset = CHAT_PROVIDER_PRESETS[grammarProvider] || CHAT_PROVIDER_PRESETS.deepseek;

    const settings = {
      nativeLang: $('nativeLang')?.value || 'zh',
      learningLang: $('learningLang')?.value || 'en',
      deepseekApiKey: $('deepseekApiKey').value.trim(),
      translationEngine: $('translationEngine').value,
      externalTranslateProvider: extProvider,
      externalTranslateBaseUrl: $('externalTranslateBaseUrl').value.trim() || extPreset.baseUrl || DEEPSEEK_BASE_URL,
      externalTranslateModel: $('externalTranslateModel').value.trim() || extPreset.model || DEEPSEEK_DEFAULT_MODEL,
      externalTranslateKey: $('externalTranslateKey').value.trim(),
      transcriptionProvider: $('transcriptionProvider').value,
      transcriptionKey: $('transcriptionKey').value.trim(),
      transcriptionModel: $('transcriptionModel').value.trim(),
      transcriptionCustomUrl: $('transcriptionCustomUrl').value.trim(),
      grammarProvider,
      grammarBaseUrl: $('grammarBaseUrl').value.trim() || grammarPreset.baseUrl || DEEPSEEK_BASE_URL,
      grammarModel: $('grammarModel').value.trim() || grammarPreset.model || DEEPSEEK_DEFAULT_MODEL,
      grammarApiKey: $('grammarApiKey').value.trim()
    };

    const effectiveExternalKey =
      settings.externalTranslateProvider === 'deepseek'
        ? settings.deepseekApiKey
        : settings.externalTranslateKey;

    if (settings.translationEngine === 'external') {
      if (!effectiveExternalKey) {
        setStatus(
          settings.externalTranslateProvider === 'deepseek'
            ? '已选择 DeepSeek 外部翻译，请在顶部「API 设置」填写 DeepSeek API Key。'
            : '已选择外部翻译接口，请填写外部翻译 API Key。',
          true
        );
        return;
      }
      if (!/^https:\/\//i.test(settings.externalTranslateBaseUrl)) {
        setStatus('外部翻译 Base URL 必须以 https:// 开头。', true);
        return;
      }
      const ok = await maybeRequestHostPermission(settings.externalTranslateBaseUrl);
      if (!ok) {
        setStatus('未授予自定义外部翻译域名权限，请重试。', true);
        return;
      }
    }

    if (settings.transcriptionProvider === 'custom' && settings.transcriptionKey) {
      if (!/^https:\/\//i.test(settings.transcriptionCustomUrl)) {
        setStatus('自定义转写接口 URL 必须以 https:// 开头。', true);
        return;
      }
      const ok = await maybeRequestHostPermission(settings.transcriptionCustomUrl);
      if (!ok) {
        setStatus('未授予自定义转写接口域名权限，请重试。', true);
        return;
      }
    }

    const effectiveGrammarKey =
      settings.grammarProvider === 'deepseek'
        ? settings.deepseekApiKey
        : settings.grammarApiKey;

    if (effectiveGrammarKey) {
      if (!/^https:\/\//i.test(settings.grammarBaseUrl)) {
        setStatus('解析接口 Base URL 必须以 https:// 开头。', true);
        return;
      }
      const ok = await maybeRequestHostPermission(settings.grammarBaseUrl);
      if (!ok) {
        setStatus('未授予自定义语法解析域名权限，请重试。', true);
        return;
      }
    }

    await chrome.storage.local.set({ settings });
    setStatus('设置已保存（仅存本机浏览器）。返回 X 私信页立即生效。');
  }

  async function clearKeys() {
    $('deepseekApiKey').value = '';
    $('externalTranslateKey').value = '';
    $('transcriptionKey').value = '';
    $('grammarApiKey').value = '';
    const data = await chrome.storage.local.get('settings');
    const current = normalizeStoredSettings(data?.settings);
    current.deepseekApiKey = '';
    current.externalTranslateKey = '';
    current.transcriptionKey = '';
    current.grammarApiKey = '';
    if (current.translationEngine === 'external') {
      current.translationEngine = 'local';
      $('translationEngine').value = 'local';
    }
    syncVisibility();
    await chrome.storage.local.set({ settings: current });
    setStatus('已清空本机保存的全部 API Key，并恢复默认本地翻译。');
  }

  $('nativeLang')?.addEventListener('change', () => {
    applyOptionsI18n($('nativeLang').value);
  });
  $('translationEngine').addEventListener('change', syncVisibility);
  $('externalTranslateProvider').addEventListener('change', () => {
    applyChatProviderPreset(
      $('externalTranslateProvider').value,
      'externalTranslateBaseUrl',
      'externalTranslateModel'
    );
    syncVisibility();
  });
  $('transcriptionProvider').addEventListener('change', syncVisibility);
  $('grammarProvider').addEventListener('change', () => {
    applyChatProviderPreset(
      $('grammarProvider').value,
      'grammarBaseUrl',
      'grammarModel'
    );
    syncVisibility();
  });
  $('saveBtn').addEventListener('click', save);
  $('clearKeysBtn').addEventListener('click', clearKeys);

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.savedItems) {
        renderSavedList(changes.savedItems.newValue || []);
      }
    });
  }

  load().catch((err) => setStatus(`读取设置失败：${err?.message || err}`, true));
})();
