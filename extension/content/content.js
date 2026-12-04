/**
 * 译聊 X · FluentX - Content Script (v0.6.0)
 * 运行于 x.com / twitter.com 的 /messages、/i/chat、/chat 私信页面（兼容 Chrome / Edge，支持多语言）。
 */
(() => {
  'use strict';

  if (window.__XEC_INITIALIZED__) return;
  window.__XEC_INITIALIZED__ = true;

  const I18n = globalThis.XECI18n || null;
  const Logic = globalThis.XECLogic;
  const Translator = globalThis.XECTranslator;

  if (!Logic || !Translator) {
    console.warn('[FluentX] 核心模块未加载，已中止初始化。');
    return;
  }

  let settings = Logic.normalizeSettings({});

  function getNativeLang() {
    return settings?.nativeLang || 'zh';
  }

  function getLearningLang() {
    return settings?.learningLang || 'en';
  }

  function tr(key, fallbackZh) {
    if (I18n && typeof I18n.t === 'function') {
      return I18n.t(getNativeLang(), key);
    }
    return fallbackZh || key;
  }

  function langShort(code) {
    if (I18n && typeof I18n.getLangInfo === 'function') {
      return I18n.getLangInfo(code).short;
    }
    return code === 'zh' ? '中' : String(code || 'EN').toUpperCase();
  }

  function langLabel(code) {
    if (I18n && typeof I18n.getLangInfo === 'function') {
      return I18n.getLangInfo(code).label;
    }
    return code === 'zh' ? '中文' : '英文';
  }
  let savedItems = [];
  let panelHost = null;
  let panelShadow = null;
  let activePanelTab = 'translate'; // 'translate' | 'saved'
  let activeSavedTagFilter = '';
  let savedSearchQuery = '';
  let selectionPopoverHost = null;
  let lastFocusedEditor = null;
  let lastPathname = location.pathname;
  let directionMode = 'auto'; // 'auto' | 'zh-en' | 'en-zh'
  let lastTranslatedText = '';
  let lastTranslatedTarget = '';
  let scanTimer = null;
  let periodicTimer = null;
  let domObserver = null;
  let lastScanStats = Logic.createScanStats();

  const observedMutationTargets = new WeakSet();
  const observedSubDocs = new WeakSet();
  const observedIframes = new WeakSet();

  const textWidgets = new Map(); // textEl -> { sourceText, widgetHost, shadow, mountMode }
  const voiceWidgets = new Map(); // voiceEl -> { widgetHost, shadow, refreshKeyState, mountMode }
  const grammarCache = new Map(); // englishText -> parsed grammar result
  const lookupCache = new Map(); // selectionKey -> lookup result
  const mountedLearningWidgets = new Set(); // { host, syncSavedButtons, refreshGrammarIfOpen }

  const SVG_EYE_CLOSED =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';

  const SVG_EYE_OPEN =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.77 21.77 0 0 1 5.06-5.94"/><path d="M9.9 4.24A10.94 10.94 0 0 1 12 5c7 0 11 7 11 7a21.8 21.8 0 0 1-3.17 4.49"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  const SVG_SPEAKER =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';

  function $(id) {
    return panelShadow ? panelShadow.getElementById(id) : null;
  }

  function setPanelStatus(msg, isError = false) {
    const el = $('xec-status');
    if (!el) return;
    el.textContent = msg;
    el.dataset.error = isError ? '1' : '0';
  }

  function updateScanDiagnosticsUI(stats) {
    lastScanStats = stats || Logic.createScanStats();
    const diagEl = $('xec-scan-diag');
    if (!diagEl) return;
    diagEl.textContent = Logic.formatScanDiagnostics(lastScanStats);
  }

  function syncAllSavedUI() {
    for (const ref of [...mountedLearningWidgets]) {
      if (!ref.host?.isConnected) {
        mountedLearningWidgets.delete(ref);
        continue;
      }
      ref.syncSavedButtons();
    }
    renderPanelSavedList();
  }

  async function persistSavedItems(nextItems) {
    savedItems = Array.isArray(nextItems) ? nextItems : [];
    try {
      await chrome.storage.local.set({ savedItems });
    } catch (err) {
      setPanelStatus(`保存收藏失败：${err?.message || err}`, true);
    }
    syncAllSavedUI();
  }

  async function toggleSavedEntry(candidate) {
    const text = String(candidate?.text || '').trim();
    if (!text) return false;
    if (Logic.isTextSaved(savedItems, text)) {
      const { items } = Logic.removeSavedItem(savedItems, text);
      await persistSavedItems(items);
      setPanelStatus('已从本机收藏中移除。');
      return false;
    }
    const { items } = Logic.upsertSavedItem(savedItems, candidate);
    await persistSavedItems(items);
    setPanelStatus('已收藏到本机列表。');
    return true;
  }

  async function deleteSavedEntryById(idOrText) {
    const { items, removed } = Logic.removeSavedItem(savedItems, idOrText);
    if (!removed) return;
    await persistSavedItems(items);
    setPanelStatus('已删除该条收藏。');
  }

  async function updateSavedTagsEntry(idOrText, nextTags) {
    const { items, updated } = Logic.updateSavedItemTags(savedItems, idOrText, nextTags);
    if (!updated) return;
    await persistSavedItems(items);
    setPanelStatus('已更新收藏标签。');
  }

  /**
   * 提取消息原始文字，排除本扩展自身注入的 [data-xec] 节点内容（兼容 open shadow root）
   */
  function getOriginalMessageText(el) {
    if (!el) return '';
    return Logic.extractCleanElementText(el);
  }

  function arrayBufferToBase64(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  /**
   * 针对 DeepSeek 语音接口准备音频：
   * - 若已是合规的 16-bit PCM WAV 或 Ogg Opus（≤120s、≤8MiB），直接原样返回；
   * - 若为 mp4/m4a/webm/mpeg 等浏览器可解码格式，使用 Web Audio API 真正解码并编码为 16kHz 单声道 16-bit PCM WAV；
   * - 绝不做假转换；解码失败或超过 120 秒 / 8 MiB 时抛出明确错误。
   */
  async function prepareAudioForDeepSeek(arrayBuffer, mimeType, mediaDuration = null) {
    const rawBytes = new Uint8Array(arrayBuffer);
    const knownDuration =
      typeof mediaDuration === 'number' && Number.isFinite(mediaDuration) && mediaDuration > 0
        ? mediaDuration
        : null;

    if (knownDuration && knownDuration > Logic.DEEPSEEK_MAX_AUDIO_SECONDS) {
      throw new Error(
        `该条语音时长（约 ${Math.ceil(knownDuration)} 秒）超过 DeepSeek 语音接口 120 秒限制，已停止上传。`
      );
    }

    const preCheck = Logic.inspectDeepSeekAudioBytes(rawBytes, mimeType, knownDuration);
    if (preCheck.ok) {
      return {
        bytes: rawBytes,
        mimeType: preCheck.mimeType,
        filename: preCheck.filename,
        durationSeconds: preCheck.durationSeconds,
        converted: false
      };
    }

    if (preCheck.code === 'AUDIO_TOO_LONG' || preCheck.code === 'EMPTY_AUDIO') {
      throw new Error(preCheck.error);
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (typeof AudioCtx !== 'function') {
      throw new Error(
        `当前音频格式（${preCheck.format || mimeType || '未知格式'}）不被 DeepSeek 语音接口接受，且当前浏览器不支持本地转 WAV（DeepSeek 仅支持 16-bit PCM WAV 或 Ogg Opus，最长 120 秒、最大 8 MiB）。`
      );
    }

    const ctx = new AudioCtx();
    try {
      let audioBuffer;
      window.__XEC_SELF_DECODE__ = true; // 防止测试同世界环境下媒体钩子把自己的解码当成语音
      try {
        audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      } finally {
        window.__XEC_SELF_DECODE__ = false;
      }
      const duration =
        typeof audioBuffer?.duration === 'number' && Number.isFinite(audioBuffer.duration)
          ? audioBuffer.duration
          : knownDuration;

      if (duration && duration > Logic.DEEPSEEK_MAX_AUDIO_SECONDS) {
        throw new Error(
          `该条语音时长（约 ${Math.ceil(duration)} 秒）超过 DeepSeek 语音接口 120 秒限制，已停止上传。`
        );
      }

      const channels = audioBuffer.numberOfChannels || 1;
      const length = audioBuffer.length || 0;
      if (!length) {
        throw new Error('语音解码后为空音频，无法转写。');
      }

      const mono = new Float32Array(length);
      for (let ch = 0; ch < channels; ch++) {
        const chData = audioBuffer.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          mono[i] += chData[i] / channels;
        }
      }

      const targetRate = 16000;
      const resampled = Logic.resampleFloat32Mono(mono, audioBuffer.sampleRate, targetRate);
      const wavBytes = Logic.encodeMonoPcm16Wav(resampled, targetRate);
      const finalCheck = Logic.inspectDeepSeekAudioBytes(wavBytes, 'audio/wav', duration);
      if (!finalCheck.ok) {
        throw new Error(finalCheck.error);
      }

      return {
        bytes: wavBytes,
        mimeType: 'audio/wav',
        filename: 'voice-message.wav',
        durationSeconds: finalCheck.durationSeconds,
        converted: true
      };
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.includes('120 秒') || msg.includes('8 MiB') || msg.includes('DeepSeek')) {
        throw err;
      }
      throw new Error(
        `当前音频格式（${preCheck.format || mimeType || '未知格式'}）不被 DeepSeek 语音接口接受，且本地解码转为 16-bit PCM WAV 失败（DeepSeek 仅支持 16-bit PCM WAV 或 Ogg Opus，最长 120 秒、最大 8 MiB）。可前往设置切换 Groq / OpenAI / Deepgram 等转写服务商。`
      );
    } finally {
      try {
        await ctx.close();
      } catch {}
    }
  }

  /* ------------------------------------------------------------------
   * v0.4.0 单条语音音频获取
   * 来源优先级：
   *   1) 主世界媒体钩子已登记的「用户点播放这条语音时」的音频；
   *   2) 这条语音气泡 DOM 内的 <audio>/<video>/data-*；
   *   3) 自动静音点一下这条语音的播放键，抓到音频后立刻停止。
   * 全程只针对这一条语音，不录制标签页、不用 tabCapture。
   * ------------------------------------------------------------------ */
  const AUTO_CAPTURE_WAIT_MS = 2600;
  const PENDING_CAPTURE_WINDOW_MS = 12000;
  const voiceCaptures = new WeakMap(); // voiceEl -> media entry
  const mediaRequests = new Map(); // reqId -> resolve
  let pendingVoiceCapture = null; // { container, t, resolve }
  let mediaReqSeq = 0;

  function onMediaEvent(entry) {
    if (!entry || !entry.id) return;
    const pending = pendingVoiceCapture;
    if (!pending || Date.now() - pending.t > PENDING_CAPTURE_WINDOW_MS) return;
    if (!pending.container?.isConnected) return;
    voiceCaptures.set(pending.container, entry);
    if (typeof pending.resolve === 'function') {
      const fn = pending.resolve;
      pending.resolve = null;
      fn(entry);
    }
  }

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.__xec !== true) return;
    if (ev.origin && ev.origin !== location.origin) return;
    if (d.type === 'media-event' && d.entry) {
      onMediaEvent(d.entry);
    } else if (d.type === 'media-data' && mediaRequests.has(d.reqId)) {
      const resolve = mediaRequests.get(d.reqId);
      mediaRequests.delete(d.reqId);
      resolve(d);
    }
  });

  function postToPage(payload, transfer) {
    try {
      window.postMessage({ __xec: true, ...payload }, location.origin, transfer || []);
    } catch {}
  }

  function requestMediaBytes(id, timeoutMs = 10000) {
    return new Promise((resolve) => {
      const reqId = `r${Date.now()}_${++mediaReqSeq}`;
      const timer = setTimeout(() => {
        mediaRequests.delete(reqId);
        resolve({ ok: false, error: '读取语音音频超时（媒体钩子未响应），请刷新 X 页面后再试。' });
      }, timeoutMs);
      mediaRequests.set(reqId, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
      postToPage({ type: 'media-get', reqId, id });
    });
  }

  function base64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  function sniffAudioMime(bytes) {
    if (!bytes || bytes.length < 12) return '';
    const ascii = (o, n) => String.fromCharCode(...bytes.subarray(o, o + n));
    if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return 'audio/wav';
    if (ascii(0, 4) === 'OggS') return 'audio/ogg';
    if (ascii(4, 4) === 'ftyp' || ascii(4, 4) === 'styp' || ascii(4, 4) === 'moof') return 'audio/mp4';
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'audio/webm';
    if (ascii(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
    return '';
  }

  async function audioFromBackground(url, duration) {
    const r = await chrome.runtime.sendMessage({ type: 'xec:fetchAudio', url });
    if (!r || r.error || !r.audioBase64) {
      throw new Error(r?.error || '后台拉取该条语音音频失败');
    }
    return { buf: base64ToArrayBuffer(r.audioBase64), mime: r.mimeType || '', duration };
  }

  async function audioFromEntry(entry) {
    const resp = await requestMediaBytes(entry.id);
    if (resp?.ok && resp.buffer) {
      const duration = Number.isFinite(resp.duration) && resp.duration > 0 ? resp.duration : entry.duration || null;
      return { buf: resp.buffer, mime: resp.mime || entry.mime || '', duration };
    }
    const url = resp?.url || (entry.kind === 'http' ? entry.url : '');
    if (url) return audioFromBackground(url, entry.duration || null);
    throw new Error(resp?.error || '读取该条语音音频失败');
  }

  async function audioFromDomSource(source) {
    const duration =
      Number.isFinite(source.mediaEl?.duration) && source.mediaEl.duration > 0 ? source.mediaEl.duration : null;
    if (source.kind === 'blob' || source.kind === 'data') {
      const res = await fetch(source.url);
      if (!res.ok) throw new Error(`读取本地语音流失败（HTTP ${res.status}）`);
      const blob = await res.blob();
      return { buf: await blob.arrayBuffer(), mime: blob.type || '', duration };
    }
    try {
      const res = await fetch(source.url, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      return { buf: await blob.arrayBuffer(), mime: blob.type || '', duration };
    } catch {
      return audioFromBackground(source.url, duration);
    }
  }

  /**
   * 在这一条语音气泡里找播放键（button / role=button / 小 svg 图标及其可点击父级）
   */
  function findVoicePlayControl(container) {
    if (!container) return null;
    const win = container.ownerDocument?.defaultView || window;
    const notOurs = (el) => !Logic.closestComposed(el, '[data-xec]');
    const btns = Logic.querySelectorAllDeep(container, 'button, [role="button"]', { panelHost }).filter(
      (b) => notOurs(b) && Logic.isElementVisible(b, win)
    );
    const labeled = btns.find((b) =>
      /(play|播放|resume)/i.test(`${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''}`)
    );
    if (labeled) return labeled;
    if (btns.length) return btns[0];

    for (const svg of Logic.querySelectorAllDeep(container, 'svg', { panelHost })) {
      if (!notOurs(svg)) continue;
      const r = svg.getBoundingClientRect();
      if (r.width < 8 || r.width > 46 || r.height < 8 || r.height > 46) continue;
      let cur = svg;
      let guard = 0;
      while (cur && cur !== container && guard < 5) {
        const cs = win.getComputedStyle?.(cur);
        if (cs && cs.cursor === 'pointer') return cur;
        cur = Logic.getComposedParent(cur);
        guard++;
      }
      return Logic.getComposedParent(svg) || svg;
    }
    return null;
  }

  function dispatchClick(el) {
    const win = el.ownerDocument?.defaultView || window;
    el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: win }));
  }

  function dispatchPressSequence(el) {
    const win = el.ownerDocument?.defaultView || window;
    const opts = { bubbles: true, cancelable: true, composed: true, view: win, button: 0 };
    const PE = win.PointerEvent || win.MouseEvent;
    el.dispatchEvent(new PE('pointerdown', { ...opts, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new win.MouseEvent('mousedown', opts));
    el.dispatchEvent(new PE('pointerup', { ...opts, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new win.MouseEvent('mouseup', opts));
  }

  function waitForCapture(container, timeoutMs) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (pendingVoiceCapture?.container === container) pendingVoiceCapture.resolve = null;
        resolve(null);
      }, timeoutMs);
      pendingVoiceCapture = {
        container,
        t: Date.now(),
        resolve: (entry) => {
          clearTimeout(timer);
          resolve(entry);
        }
      };
    });
  }

  async function acquireVoiceAudio(voiceEl, convContext, onStatus) {
    const errors = [];

    // 1) 用户点过播放：媒体钩子已经登记了这一条
    const captured = voiceCaptures.get(voiceEl);
    if (captured) {
      try {
        return await audioFromEntry(captured);
      } catch (err) {
        errors.push(err?.message || String(err));
        voiceCaptures.delete(voiceEl);
      }
    }

    // 2) 气泡 DOM 里直接有音频源
    const domSource = Logic.extractVoiceAudioSource(voiceEl, { container: convContext?.messageArea || null });
    if (domSource) {
      try {
        return await audioFromDomSource(domSource);
      } catch (err) {
        errors.push(err?.message || String(err));
      }
    }

    // 3) 自动静音点一下这条语音的播放键，抓到音频后立即停止
    const control = findVoicePlayControl(voiceEl);
    if (control) {
      onStatus?.('正在静音播放这条语音以取得音频…');
      postToPage({ type: 'media-arm-mute', ms: AUTO_CAPTURE_WAIT_MS + 3000 });
      const capturePromise = waitForCapture(voiceEl, AUTO_CAPTURE_WAIT_MS);
      dispatchClick(control);
      // 有的播放器只响应 pointerdown/mouseup，1.2 秒还没动静就补一次按压事件
      const fallbackTimer = setTimeout(() => {
        if (!voiceCaptures.get(voiceEl)) dispatchPressSequence(control);
      }, 1200);
      let entry = await capturePromise;
      clearTimeout(fallbackTimer);
      if (entry && entry.kind === 'mse') {
        await new Promise((r) => setTimeout(r, 1500)); // 让分片多加载一些
      }
      postToPage({ type: 'media-stop-last' });

      if (!entry) entry = voiceCaptures.get(voiceEl) || null;
      if (entry) {
        try {
          return await audioFromEntry(entry);
        } catch (err) {
          errors.push(err?.message || String(err));
        }
      }
      const domAfter = Logic.extractVoiceAudioSource(voiceEl, { container: convContext?.messageArea || null });
      if (domAfter) {
        try {
          return await audioFromDomSource(domAfter);
        } catch (err) {
          errors.push(err?.message || String(err));
        }
      }
    }

    const detail = errors.length ? `（${errors[errors.length - 1]}）` : '';
    throw new Error(
      `暂未获取到该条语音的音频源，请先点击播放该语音后再点「转写语音为英文」。${detail}`
    );
  }

  /**
   * 构造「小眼睛 + 朗读 + 语法解析 + 收藏」通用控件（用于文字消息 & 语音英文转写结果）
   * 支持在顶层文档、open shadow root 及同源 iframe 中创建节点，并阻止点击冒泡触发外层 role=button / a[href]。
   */
  function createTextLearningWidget(englishText, kind = 'text-controls', ownerDoc = document) {
    const targetDoc = ownerDoc || document;
    const host = targetDoc.createElement('span');
    host.dataset.xec = kind;
    host.style.cssText = 'display:block;margin-top:4px;max-width:100%;';
    host.addEventListener('click', (ev) => {
      ev.stopPropagation();
    });

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          display: block;
          font: 12px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif;
          color: #4b5563;
        }
        .bar {
          display: inline-flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 2px;
        }
        button.icon-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          height: 24px;
          min-width: 26px;
          padding: 0 8px;
          border: 1px solid rgba(29, 155, 240, 0.28);
          border-radius: 999px;
          background: rgba(29, 155, 240, 0.08);
          color: #0f62b5;
          cursor: pointer;
          font: inherit;
          font-weight: 500;
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        button.icon-btn:hover {
          background: rgba(29, 155, 240, 0.18);
          border-color: rgba(29, 155, 240, 0.55);
        }
        button.icon-btn[aria-expanded="true"],
        button.icon-btn[aria-pressed="true"] {
          background: #1d9bf0;
          color: #ffffff;
          border-color: #1d9bf0;
        }
        .translation-box,
        .grammar-box {
          margin-top: 6px;
          padding: 8px 10px;
          border-radius: 8px;
          background: rgba(15, 23, 42, 0.05);
          border-left: 3px solid #1d9bf0;
          color: #1f2937;
          font-size: 13px;
          line-height: 1.5;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }
        .grammar-box {
          border-left-color: #0ea5e9;
          white-space: normal;
        }
        .translation-box[data-error="1"],
        .grammar-box[data-error="1"] {
          border-left-color: #dc2626;
          color: #b91c1c;
          background: rgba(220, 38, 38, 0.06);
        }
        .translation-box[hidden],
        .grammar-box[hidden] {
          display: none;
        }
        .grammar-missing {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .badge-missing {
          color: #9a3412;
          background: #ffedd5;
          border: 1px solid #fdba74;
          border-radius: 6px;
          padding: 2px 8px;
          font-size: 12px;
          font-weight: 600;
        }
        .mini-btn {
          font: inherit;
          font-size: 11.5px;
          padding: 2px 8px;
          border-radius: 999px;
          border: 1px solid rgba(29, 155, 240, 0.45);
          background: #ffffff;
          color: #0f62b5;
          cursor: pointer;
          font-weight: 600;
          flex-shrink: 0;
        }
        .mini-btn:hover {
          background: #e6f4fe;
        }
        .mini-btn[aria-pressed="true"] {
          background: #1d9bf0;
          border-color: #1d9bf0;
          color: #ffffff;
        }
        .grammar-section {
          margin-bottom: 8px;
        }
        .grammar-section:last-child {
          margin-bottom: 0;
        }
        .grammar-heading {
          font-size: 12px;
          font-weight: 700;
          color: #0369a1;
          margin-bottom: 3px;
        }
        .grammar-text {
          font-size: 12.5px;
          color: #1f2937;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }
        .expr-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-top: 4px;
        }
        .expr-item {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
          padding: 5px 8px;
          border-radius: 7px;
          background: rgba(255, 255, 255, 0.72);
          border: 1px solid rgba(148, 163, 184, 0.28);
        }
        .expr-body {
          flex: 1;
          min-width: 0;
        }
        .expr-phrase {
          font-weight: 700;
          color: #0f172a;
          font-size: 12.5px;
        }
        .expr-desc {
          font-size: 12px;
          color: #475569;
          margin-top: 2px;
        }
        .grammar-qa {
          margin-top: 10px;
          padding-top: 8px;
          border-top: 1px dashed rgba(14, 165, 233, 0.35);
        }
        .qa-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin: 6px 0 8px;
        }
        .qa-msg {
          padding: 6px 9px;
          border-radius: 8px;
          font-size: 12px;
          line-height: 1.5;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }
        .qa-msg.user {
          background: rgba(29, 155, 240, 0.12);
          color: #0c4a6e;
          align-self: flex-end;
          max-width: 92%;
        }
        .qa-msg.assistant {
          background: rgba(255, 255, 255, 0.85);
          border: 1px solid rgba(148, 163, 184, 0.3);
          color: #0f172a;
        }
        .qa-msg.error {
          background: rgba(220, 38, 38, 0.08);
          color: #b91c1c;
        }
        .qa-form {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: 4px;
        }
        .qa-input {
          flex: 1;
          min-width: 0;
          padding: 5px 9px;
          border-radius: 8px;
          border: 1px solid rgba(148, 163, 184, 0.5);
          background: #ffffff;
          color: #0f172a;
          font: inherit;
          font-size: 12px;
        }
        .qa-input:focus {
          outline: 2px solid rgba(29, 155, 240, 0.25);
          border-color: #1d9bf0;
        }
        .qa-send {
          padding: 5px 10px;
          border-radius: 8px;
          border: 1px solid #1d9bf0;
          background: #1d9bf0;
          color: #ffffff;
          font: inherit;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          flex-shrink: 0;
        }
        .qa-send:hover:not(:disabled) {
          background: #1484d1;
        }
        .qa-send:disabled {
          opacity: 0.55;
          cursor: wait;
        }
        @media (prefers-color-scheme: dark) {
          button.icon-btn {
            color: #7cc4fa;
            background: rgba(29, 155, 240, 0.14);
          }
          .translation-box,
          .grammar-box {
            background: rgba(255, 255, 255, 0.08);
            color: #e5e7eb;
          }
          .grammar-text,
          .expr-phrase {
            color: #f1f5f9;
          }
          .expr-desc {
            color: #cbd5e1;
          }
          .expr-item {
            background: rgba(15, 23, 42, 0.35);
            border-color: rgba(148, 163, 184, 0.25);
          }
        }
      </style>
      <div class="bar">
        <button type="button" class="icon-btn" data-action="toggle-translation" aria-expanded="false" aria-label="${tr('eyeShow', '显示译文')}" title="${tr('eyeShow', '显示译文')}">${SVG_EYE_CLOSED}</button>
        <button type="button" class="icon-btn" data-action="speak" aria-label="${tr('speakLabel', '朗读原文')}" title="${tr('speakLabel', '朗读原文')}">${SVG_SPEAKER}</button>
        <button type="button" class="icon-btn" data-action="toggle-grammar" aria-expanded="false" aria-label="${tr('grammarBtn', '解析')}" title="${tr('grammarBtn', '解析')}">${tr('grammarBtn', '解析')}</button>
        <button type="button" class="icon-btn" data-action="save-sentence" aria-pressed="false" aria-label="${tr('saveBtn', '收藏')}" title="${tr('saveBtn', '收藏')}">${tr('saveBtn', '收藏')}</button>
      </div>
      <div class="translation-box" data-role="translation" hidden></div>
      <div class="grammar-box" data-role="grammar" hidden></div>
    `;

    const eyeBtn = shadow.querySelector('[data-action="toggle-translation"]');
    const speakBtn = shadow.querySelector('[data-action="speak"]');
    const grammarBtn = shadow.querySelector('[data-action="toggle-grammar"]');
    const saveSentenceBtn = shadow.querySelector('[data-action="save-sentence"]');
    const box = shadow.querySelector('[data-role="translation"]');
    const grammarBox = shadow.querySelector('[data-role="grammar"]');

    let cachedZh = '';
    let loading = false;
    let grammarLoading = false;

    function syncSavedButtons() {
      const sentenceSaved = Logic.isTextSaved(savedItems, englishText);
      saveSentenceBtn.setAttribute('aria-pressed', sentenceSaved ? 'true' : 'false');
      saveSentenceBtn.textContent = sentenceSaved ? '已收藏' : '收藏';
      saveSentenceBtn.setAttribute('title', sentenceSaved ? '点击取消收藏' : '收藏这句话到本机');

      grammarBox.querySelectorAll('[data-action="save-phrase"]').forEach((btn) => {
        const phrase = btn.dataset.phrase || '';
        const saved = Logic.isTextSaved(savedItems, phrase);
        btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
        btn.textContent = saved ? '已收藏' : '收藏';
      });
    }

    function renderGrammarMissingKey() {
      grammarBox.dataset.error = '0';
      grammarBox.replaceChildren();

      const wrap = targetDoc.createElement('div');
      wrap.className = 'grammar-missing';
      wrap.dataset.role = 'grammar-no-key';

      const badge = targetDoc.createElement('span');
      badge.className = 'badge-missing';
      badge.dataset.role = 'grammar-no-key-text';
      badge.textContent = '未配置解析 Key';

      const goBtn = targetDoc.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'mini-btn';
      goBtn.dataset.action = 'open-settings';
      goBtn.textContent = '前往设置';
      goBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        chrome.runtime.sendMessage({ type: 'xec:openOptions' });
      });

      wrap.append(badge, goBtn);
      grammarBox.appendChild(wrap);
    }

    function renderGrammarResult(result) {
      grammarBox.dataset.error = '0';
      grammarBox.replaceChildren();

      if (result?.structure) {
        const sec = targetDoc.createElement('div');
        sec.className = 'grammar-section';
        sec.dataset.role = 'grammar-structure';

        const h = targetDoc.createElement('div');
        h.className = 'grammar-heading';
        h.textContent = '语法结构';

        const body = targetDoc.createElement('div');
        body.className = 'grammar-text';
        body.textContent = result.structure;

        sec.append(h, body);
        grammarBox.appendChild(sec);
      }

      const expressions = Array.isArray(result?.expressions) ? result.expressions : [];
      if (expressions.length > 0) {
        const sec = targetDoc.createElement('div');
        sec.className = 'grammar-section';
        sec.dataset.role = 'grammar-expressions';

        const h = targetDoc.createElement('div');
        h.className = 'grammar-heading';
        h.textContent = '常见表达';

        const listEl = targetDoc.createElement('div');
        listEl.className = 'expr-list';

        for (const expr of expressions) {
          if (!expr?.phrase) continue;
          const row = targetDoc.createElement('div');
          row.className = 'expr-item';

          const body = targetDoc.createElement('div');
          body.className = 'expr-body';

          const phraseEl = targetDoc.createElement('div');
          phraseEl.className = 'expr-phrase';
          phraseEl.textContent = expr.phrase;
          body.appendChild(phraseEl);

          const descParts = [expr.meaning, expr.note].filter(Boolean);
          if (descParts.length > 0) {
            const descEl = targetDoc.createElement('div');
            descEl.className = 'expr-desc';
            descEl.textContent = descParts.join(' · ');
            body.appendChild(descEl);
          }

          const saveBtn = targetDoc.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'mini-btn';
          saveBtn.dataset.action = 'save-phrase';
          saveBtn.dataset.phrase = expr.phrase;
          const isSaved = Logic.isTextSaved(savedItems, expr.phrase);
          saveBtn.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
          saveBtn.textContent = isSaved ? '已收藏' : '收藏';
          saveBtn.addEventListener('click', async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            await toggleSavedEntry({
              text: expr.phrase,
              note: descParts.join(' · '),
              kind: 'phrase',
              tags: ['常见表达'],
              sourceSentence: englishText
            });
          });

          row.append(body, saveBtn);
          listEl.appendChild(row);
        }

        sec.append(h, listEl);
        grammarBox.appendChild(sec);
      }

      if (result?.summary) {
        const sec = targetDoc.createElement('div');
        sec.className = 'grammar-section';
        sec.dataset.role = 'grammar-summary';

        const h = targetDoc.createElement('div');
        h.className = 'grammar-heading';
        h.textContent = '语境说明';

        const body = targetDoc.createElement('div');
        body.className = 'grammar-text';
        body.textContent = result.summary;

        sec.append(h, body);
        grammarBox.appendChild(sec);
      }

      if (!grammarBox.childNodes.length) {
        grammarBox.textContent = '（未返回语法解析内容）';
      } else {
        // 语法解析内联「追问问答」：针对当前句子与语法点直接继续提问，无需离开页面
        const qaSec = targetDoc.createElement('div');
        qaSec.className = 'grammar-qa';
        qaSec.dataset.role = 'grammar-qa';

        const qaHeading = targetDoc.createElement('div');
        qaHeading.className = 'grammar-heading';
        qaHeading.textContent = '继续追问这个语法点';

        const qaList = targetDoc.createElement('div');
        qaList.className = 'qa-list';
        qaList.dataset.role = 'grammar-qa-list';

        const qaForm = targetDoc.createElement('div');
        qaForm.className = 'qa-form';

        const qaInput = targetDoc.createElement('input');
        qaInput.type = 'text';
        qaInput.className = 'qa-input';
        qaInput.dataset.role = 'grammar-qa-input';
        qaInput.placeholder = '输入追问（如：这个词组怎么造句 / 和 xx 有啥区别？）';

        const qaSend = targetDoc.createElement('button');
        qaSend.type = 'button';
        qaSend.className = 'qa-send';
        qaSend.dataset.action = 'ask-grammar';
        qaSend.textContent = '提问';

        const qaHistory = [];
        let qaBusy = false;

        const appendQaMsg = (role, text) => {
          const msg = targetDoc.createElement('div');
          msg.className = `qa-msg ${role}`;
          msg.dataset.qaRole = role;
          msg.textContent = text;
          qaList.appendChild(msg);
          return msg;
        };

        const submitQa = async () => {
          const q = qaInput.value.trim();
          if (!q || qaBusy) return;
          if (!Logic.hasGrammarKey(settings)) {
            appendQaMsg('error', '未配置解析 Key，请先在设置页填写 DeepSeek API Key。');
            return;
          }
          qaBusy = true;
          qaSend.disabled = true;
          qaInput.value = '';
          appendQaMsg('user', q);
          const pendingEl = appendQaMsg('assistant', '思考中…');

          try {
            const resp = await chrome.runtime.sendMessage({
              type: 'xec:askGrammar',
              sentence: englishText,
              grammarResult: result,
              history: qaHistory.slice(-6),
              question: q
            });
            if (resp?.error) throw new Error(resp.error);
            const ans = String(resp?.answer || '').trim() || '（未返回回答）';
            pendingEl.textContent = ans;
            qaHistory.push({ role: 'user', content: q }, { role: 'assistant', content: ans });
          } catch (err) {
            pendingEl.className = 'qa-msg error';
            pendingEl.textContent = err?.message || '追问失败';
          } finally {
            qaBusy = false;
            qaSend.disabled = false;
            qaInput.focus();
          }
        };

        // 严格阻止键盘与点击事件冒泡，避免触发 X 快捷键或误发私信
        for (const evName of ['keydown', 'keyup', 'keypress', 'click', 'pointerdown']) {
          qaInput.addEventListener(evName, (ev) => {
            ev.stopPropagation();
            if (evName === 'keydown' && ev.key === 'Enter' && !ev.isComposing) {
              ev.preventDefault();
              submitQa();
            }
          });
        }
        qaSend.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          submitQa();
        });

        qaForm.append(qaInput, qaSend);
        qaSec.append(qaHeading, qaList, qaForm);
        grammarBox.appendChild(qaSec);
      }
      syncSavedButtons();
    }

    async function loadGrammarAnalysis() {
      if (!Logic.hasGrammarKey(settings)) {
        renderGrammarMissingKey();
        return;
      }

      if (grammarCache.has(englishText)) {
        renderGrammarResult(grammarCache.get(englishText));
        return;
      }

      if (grammarLoading) return;
      grammarLoading = true;
      grammarBox.dataset.error = '0';
      grammarBox.textContent = '正在解析语法结构与常见表达…';

      try {
        const resp = await chrome.runtime.sendMessage({
          type: 'xec:analyzeGrammar',
          text: englishText
        });
        if (resp?.code === 'NO_KEY') {
          renderGrammarMissingKey();
          return;
        }
        if (resp?.error) {
          throw new Error(resp.error);
        }
        const parsed = resp?.result || { structure: '', expressions: [], summary: '' };
        grammarCache.set(englishText, parsed);
        renderGrammarResult(parsed);
      } catch (err) {
        grammarBox.dataset.error = '1';
        grammarBox.textContent = err?.message || '语法解析失败';
      } finally {
        grammarLoading = false;
      }
    }

    // 绝不自动显示译文，仅用户点击小眼睛时才翻译/展开，再点收起
    eyeBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isExpanded = eyeBtn.getAttribute('aria-expanded') === 'true';

      if (isExpanded) {
        box.hidden = true;
        eyeBtn.setAttribute('aria-expanded', 'false');
        eyeBtn.setAttribute('aria-label', '显示中文译文');
        eyeBtn.setAttribute('title', '显示中文译文');
        eyeBtn.innerHTML = SVG_EYE_CLOSED;
        return;
      }

      box.hidden = false;
      eyeBtn.setAttribute('aria-expanded', 'true');
      eyeBtn.setAttribute('aria-label', '收起中文译文');
      eyeBtn.setAttribute('title', '收起中文译文');
      eyeBtn.innerHTML = SVG_EYE_OPEN;

      if (cachedZh) {
        box.dataset.error = '0';
        box.textContent = cachedZh;
        return;
      }

      if (loading) return;
      loading = true;
      box.dataset.error = '0';
      box.textContent = '正在翻译…';

      try {
        const result = await Translator.translateText({
          text: englishText,
          source: getLearningLang(),
          target: getNativeLang(),
          settings,
          onProgress: (p) => {
            if (eyeBtn.getAttribute('aria-expanded') === 'true') {
              box.textContent = p;
            }
          }
        });
        cachedZh = result || '（未返回译文）';
        box.dataset.error = '0';
        box.textContent = cachedZh;
      } catch (err) {
        box.dataset.error = '1';
        box.textContent = err?.message || '翻译失败';
      } finally {
        loading = false;
      }
    });

    speakBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      Translator.speakEnglish(
        englishText,
        (errMsg) => {
          setPanelStatus(errMsg, true);
        },
        { settings, lang: getLearningLang() }
      );
    });

    // 语法解析：默认隐藏、绝不自动请求，仅用户点「解析」后展开
    grammarBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isExpanded = grammarBtn.getAttribute('aria-expanded') === 'true';
      if (isExpanded) {
        grammarBox.hidden = true;
        grammarBtn.setAttribute('aria-expanded', 'false');
        return;
      }
      grammarBox.hidden = false;
      grammarBtn.setAttribute('aria-expanded', 'true');
      await loadGrammarAnalysis();
    });

    saveSentenceBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await toggleSavedEntry({
        text: englishText,
        note: cachedZh || '',
        kind: 'sentence',
        tags: ['句子']
      });
    });

    const widgetRef = {
      host,
      syncSavedButtons,
      refreshGrammarIfOpen() {
        if (grammarBtn.getAttribute('aria-expanded') === 'true') {
          loadGrammarAnalysis();
        }
      }
    };
    mountedLearningWidgets.add(widgetRef);
    syncSavedButtons();

    return { host, shadow };
  }

  /**
   * 清理已脱离 DOM 的孤儿控件（避免虚拟列表回收或切换会话后残留）
   */
  function cleanupDetachedWidgets() {
    for (const [ownerEl, entry] of [...textWidgets.entries()]) {
      if (!ownerEl?.isConnected) {
        entry?.widgetHost?.remove();
        textWidgets.delete(ownerEl);
      }
    }
    for (const [ownerEl, entry] of [...voiceWidgets.entries()]) {
      if (!ownerEl?.isConnected) {
        entry?.widgetHost?.remove();
        voiceWidgets.delete(ownerEl);
      }
    }
  }

  /**
   * 检查目标节点是否已有关联的控件（兼容 appendChild 与 afterend，以及跨 open shadow root）
   */
  function hasMountedWidgetFor(el, map) {
    if (!el) return false;
    const entry = map.get(el);
    if (entry?.widgetHost?.isConnected) return true;
    for (const [owner, info] of map.entries()) {
      if (!owner?.isConnected || !info?.widgetHost?.isConnected) continue;
      if (owner === el || Logic.containsComposed(owner, el) || Logic.containsComposed(el, owner)) return true;
    }
    return false;
  }

  /**
   * 扫描并增强对方发来的英文文字消息（优先精确选择器，再走无 data-testid 当前会话兜底；支持 open shadow root 与同源 iframe）
   */
  function scanTextMessages(targetDoc, targetWin, convContext, voiceContainers = new Set(), stats = null) {
    const combinedSelector = Logic.MESSAGE_TEXT_SELECTORS.join(',');
    const nodes = Logic.querySelectorAllDeep(targetDoc, combinedSelector, {
      panelHost,
      shadowRootsSet: convContext?.shadowRootsSet || null
    });
    const refArea = convContext?.messageArea || null;
    const isInsideVoice = (node) => {
      for (const vc of voiceContainers) {
        if (vc === node || Logic.containsComposed(vc, node) || Logic.containsComposed(node, vc)) return true;
      }
      return false;
    };

    const mountTextWidget = (el, text, preferAfterEnd = false) => {
      const ownerDoc = el.ownerDocument || targetDoc;
      const ownerWin = ownerDoc.defaultView || targetWin;
      const prev = textWidgets.get(el);
      const existingHost =
        prev?.widgetHost?.isConnected
          ? prev.widgetHost
          : el.querySelector(':scope > [data-xec="text-controls"]');

      if (prev && prev.sourceText === text && existingHost?.isConnected) {
        if (stats) stats.textMounted++;
        return;
      }

      if (existingHost) existingHost.remove();
      const { host, shadow } = createTextLearningWidget(text, 'text-controls', ownerDoc);
      let mountMode = 'append';
      const parentEl = el.parentElement;
      if (
        preferAfterEnd &&
        Logic.isHorizontalFlex(el, ownerWin) &&
        parentEl &&
        parentEl !== ownerDoc.body &&
        parentEl !== ownerDoc.documentElement
      ) {
        host.dataset.xecMount = 'afterend';
        el.insertAdjacentElement('afterend', host);
        mountMode = 'afterend';
      } else {
        host.dataset.xecMount = 'append';
        el.appendChild(host);
      }
      textWidgets.set(el, { sourceText: text, widgetHost: host, shadow, mountMode });
      if (stats) stats.textMounted++;
    };

    // 1. 原有精确 data-testid 选择器路径（穿透 open shadow root）
    for (const el of nodes) {
      if (Logic.isOwnExtensionNode(el, panelHost)) continue;
      if (Logic.closestComposed(el, '[data-xec], [contenteditable="true"], [contenteditable="plaintext-only"], textarea, input')) {
        continue;
      }
      // 如果内部还嵌套匹配了更精确的子消息文本节点，跳过外层避免重复挂载
      if (Logic.querySelectorAllDeep(el, combinedSelector, { panelHost }).length > 0) continue;
      if (isInsideVoice(el)) continue;

      if (stats) stats.textCandidates++;
      const text = getOriginalMessageText(el);
      const cls = Logic.classifyMessageSender(el, targetWin, { container: refArea });
      const prev = textWidgets.get(el);
      const existingHost =
        prev?.widgetHost?.isConnected
          ? prev.widgetHost
          : el.querySelector(':scope > [data-xec="text-controls"]');

      if (!Logic.shouldAttachForSender(cls)) {
        if (existingHost) existingHost.remove();
        textWidgets.delete(el);
        Logic.recordScanExclusion(stats, '自己消息');
        continue;
      }
      if (!Logic.isIncomingLearningText(text, getLearningLang(), getNativeLang())) {
        if (existingHost) existingHost.remove();
        textWidgets.delete(el);
        Logic.recordScanExclusion(stats, '非目标语言');
        continue;
      }

      mountTextWidget(el, text, false);
    }

    // 2. 无 data-testid 兜底：在当前打开的会话消息区内查找目标语言气泡（排除左侧会话列表、底部输入框、悬浮面板与语音条）
    const fallbackItems = Logic.findFallbackTextMessages(
      targetDoc,
      targetWin,
      convContext,
      panelHost,
      [...voiceContainers],
      stats,
      { learningLang: getLearningLang(), nativeLang: getNativeLang() }
    );
    for (const item of fallbackItems) {
      const { el, text, isVisualBubble } = item;
      if (!el || Logic.isOwnExtensionNode(el, panelHost)) continue;
      if (Logic.closestComposed(el, '[data-xec], [contenteditable="true"], [contenteditable="plaintext-only"], textarea, input')) {
        continue;
      }
      if (isInsideVoice(el)) continue;

      if (stats) stats.textCandidates++;
      const cls = Logic.classifyMessageSender(el, targetWin, { container: refArea });
      const prev = textWidgets.get(el);
      if (!Logic.shouldAttachFallbackCandidate(el, cls, convContext, targetWin, isVisualBubble)) {
        if (prev?.widgetHost?.isConnected) prev.widgetHost.remove();
        textWidgets.delete(el);
        Logic.recordScanExclusion(stats, cls.side === 'outgoing' ? '自己消息' : '方向未知');
        continue;
      }

      // 若该气泡/节点及其祖先或后代已被精确选择器或其他兜底项挂载，跳过避免重复
      if (!prev && hasMountedWidgetFor(el, textWidgets)) continue;
      if (!prev && Logic.querySelectorAllDeep(el, '[data-xec="text-controls"]').length > 0) continue;

      mountTextWidget(el, text, true);
    }
  }

  /**
   * 为单条对方语音消息创建转写控件（仅提取该语音自身音频，严禁 tabCapture 整页录音）
   */
  function createVoiceWidget(voiceEl, convContext = null) {
    const ownerDoc = voiceEl?.ownerDocument || document;
    const host = ownerDoc.createElement('div');
    host.dataset.xec = 'voice-controls';
    host.style.cssText = 'display:block;margin-top:6px;max-width:100%;';
    host.addEventListener('click', (ev) => {
      ev.stopPropagation();
    });

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          display: block;
          font: 12px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif;
          color: #334155;
        }
        .voice-box {
          padding: 7px 10px;
          border-radius: 9px;
          border: 1px solid rgba(29, 155, 240, 0.28);
          background: rgba(29, 155, 240, 0.06);
        }
        .row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        button {
          font: inherit;
          padding: 4px 10px;
          border-radius: 999px;
          border: 1px solid rgba(29, 155, 240, 0.45);
          background: #fff;
          color: #0f62b5;
          cursor: pointer;
          font-weight: 600;
        }
        button:hover {
          background: #e6f4fe;
        }
        button:disabled {
          opacity: 0.6;
          cursor: wait;
        }
        .badge-missing {
          color: #9a3412;
          background: #ffedd5;
          border: 1px solid #fdba74;
          border-radius: 6px;
          padding: 2px 8px;
          font-weight: 600;
        }
        .status {
          font-size: 12px;
          color: #475569;
          margin-top: 5px;
        }
        .status[data-error="1"] {
          color: #b91c1c;
        }
        .transcript {
          margin-top: 6px;
          padding-top: 6px;
          border-top: 1px dashed rgba(15, 98, 181, 0.25);
          color: #0f172a;
          font-size: 13px;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }
        [hidden] {
          display: none !important;
        }
      </style>
      <div class="voice-box">
        <div class="row" data-role="no-key-row" hidden>
          <span class="badge-missing" data-role="no-key-text">未配置转写 Key</span>
          <button type="button" data-action="open-settings">前往设置</button>
        </div>
        <div class="row" data-role="ready-row" hidden>
          <button type="button" data-action="transcribe">转写语音为英文</button>
        </div>
        <div class="status" data-role="status" hidden></div>
        <div class="transcript" data-role="transcript" hidden></div>
        <div data-role="transcript-tools"></div>
      </div>
    `;

    const noKeyRow = shadow.querySelector('[data-role="no-key-row"]');
    const readyRow = shadow.querySelector('[data-role="ready-row"]');
    const openSettingsBtn = shadow.querySelector('[data-action="open-settings"]');
    const transcribeBtn = shadow.querySelector('[data-action="transcribe"]');
    const statusEl = shadow.querySelector('[data-role="status"]');
    const transcriptEl = shadow.querySelector('[data-role="transcript"]');
    const toolsContainer = shadow.querySelector('[data-role="transcript-tools"]');

    function refreshKeyState() {
      const hasKey = Logic.hasTranscriptionKey(settings);
      noKeyRow.hidden = hasKey;
      readyRow.hidden = !hasKey;
    }

    openSettingsBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: 'xec:openOptions' });
    });

    transcribeBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!Logic.hasTranscriptionKey(settings)) {
        refreshKeyState();
        return;
      }

      transcribeBtn.disabled = true;
      statusEl.hidden = false;
      statusEl.dataset.error = '0';
      statusEl.textContent = '正在获取这一条语音的音频…';

      try {
        const providerId = Logic.resolveTranscriptionProvider(settings);
        const audio = await acquireVoiceAudio(voiceEl, convContext, (msg) => {
          statusEl.textContent = msg;
        });
        const rawBuf = audio.buf;
        const rawMime = audio.mime || sniffAudioMime(new Uint8Array(rawBuf, 0, Math.min(64, rawBuf.byteLength))) || 'audio/mp4';
        const mediaDuration = audio.duration;

        const payload = {
          type: 'xec:transcribeAudio',
          durationSeconds: mediaDuration
        };

        if (providerId === 'deepseek') {
          statusEl.textContent = '正在转换音频格式并调用 DeepSeek 转写…';
          const prepared = await prepareAudioForDeepSeek(rawBuf, rawMime, mediaDuration);
          payload.audioBase64 = arrayBufferToBase64(prepared.bytes);
          payload.mimeType = prepared.mimeType;
          payload.filename = prepared.filename;
          if (prepared.durationSeconds != null) {
            payload.durationSeconds = prepared.durationSeconds;
          }
        } else {
          statusEl.textContent = '正在调用转写服务…';
          payload.audioBase64 = arrayBufferToBase64(rawBuf);
          payload.mimeType = rawMime;
          payload.filename = rawMime.includes('webm')
            ? 'voice.webm'
            : rawMime.includes('mp4') || rawMime.includes('m4a') || rawMime.includes('aac')
              ? 'voice.m4a'
              : rawMime.includes('ogg')
                ? 'voice.ogg'
                : rawMime.includes('wav')
                  ? 'voice.wav'
                  : 'voice.mp3';
        }

        const resp = await chrome.runtime.sendMessage(payload);
        if (resp?.code === 'NO_KEY') {
          refreshKeyState();
          statusEl.hidden = true;
          return;
        }
        if (resp?.error) {
          throw new Error(resp.error);
        }

        const transcriptText = String(resp?.text || '').trim();
        if (!transcriptText) {
          throw new Error('未识别到语音文字内容。');
        }

        // 英文转写默认直接显示，中文译文同样通过小眼睛按需点开
        statusEl.hidden = true;
        transcriptEl.hidden = false;
        transcriptEl.textContent = transcriptText;

        toolsContainer.replaceChildren();
        const { host: learningHost } = createTextLearningWidget(transcriptText, 'voice-transcript-controls', ownerDoc);
        toolsContainer.appendChild(learningHost);
        transcribeBtn.textContent = '重新转写';
      } catch (err) {
        statusEl.hidden = false;
        statusEl.dataset.error = '1';
        statusEl.textContent = err?.message || '语音转写失败';
      } finally {
        transcribeBtn.disabled = false;
      }
    });

    refreshKeyState();
    return { host, shadow, refreshKeyState };
  }

  /**
   * 扫描并增强对方发来的语音消息（优先精确选择器，再走无 data-testid 播放键+波形+时长兜底；支持 open shadow root 与同源 iframe）
   */
  function scanVoiceMessages(targetDoc, targetWin, convContext, stats = null) {
    const combinedSelector = Logic.VOICE_MESSAGE_SELECTORS.join(',');
    const rawNodes = Logic.querySelectorAllDeep(targetDoc, combinedSelector, {
      panelHost,
      shadowRootsSet: convContext?.shadowRootsSet || null
    });
    const seenContainers = new Set();
    const refArea = convContext?.messageArea || null;

    const mountVoiceWidget = (container, preferAfterEnd = false) => {
      const ownerDoc = container.ownerDocument || targetDoc;
      const ownerWin = ownerDoc.defaultView || targetWin;
      const prev = voiceWidgets.get(container);
      const existingHost =
        prev?.widgetHost?.isConnected
          ? prev.widgetHost
          : container.querySelector(':scope > [data-xec="voice-controls"]');

      if (prev && existingHost?.isConnected) {
        prev.refreshKeyState();
        if (stats) stats.voiceMounted++;
        return;
      }

      if (existingHost) existingHost.remove();
      const widget = createVoiceWidget(container, convContext);
      let mountMode = 'append';
      const parentEl = container.parentElement;
      if (
        preferAfterEnd &&
        Logic.isHorizontalFlex(container, ownerWin) &&
        parentEl &&
        parentEl !== ownerDoc.body &&
        parentEl !== ownerDoc.documentElement
      ) {
        widget.host.dataset.xecMount = 'afterend';
        widget.host.style.cssText = 'display:block;margin-top:6px;margin-left:6px;max-width:340px;flex-shrink:0;';
        container.insertAdjacentElement('afterend', widget.host);
        mountMode = 'afterend';
      } else {
        widget.host.dataset.xecMount = 'append';
        container.appendChild(widget.host);
      }
      voiceWidgets.set(container, { ...widget, widgetHost: widget.host, mountMode });
      if (stats) stats.voiceMounted++;
    };

    // 1. 原有精确 data-testid / audio 选择器路径（穿透 open shadow root）
    for (const node of rawNodes) {
      if (Logic.isOwnExtensionNode(node, panelHost)) continue;
      if (Logic.closestComposed(node, '[data-xec]')) continue;

      const container =
        node.tagName === 'AUDIO' || node.tagName === 'VIDEO'
          ? Logic.closestComposed(node, '[data-testid="dmVoiceMessage"], [data-testid="voiceMessage"], [data-xec-voice-message]') || Logic.getComposedParent(node)
          : node;

      if (!container || seenContainers.has(container)) continue;
      seenContainers.add(container);

      if (stats) stats.voiceCandidates++;
      const cls = Logic.classifyMessageSender(container, targetWin, { container: refArea });
      const prev = voiceWidgets.get(container);
      const existingHost =
        prev?.widgetHost?.isConnected
          ? prev.widgetHost
          : container.querySelector(':scope > [data-xec="voice-controls"]');

      if (!Logic.shouldAttachForSender(cls)) {
        if (existingHost) existingHost.remove();
        voiceWidgets.delete(container);
        Logic.recordScanExclusion(stats, '自己消息');
        continue;
      }

      mountVoiceWidget(container, false);
    }

    // 2. 无 data-testid 兜底：在当前打开会话区内匹配 <audio> / 语音标签 / 「播放键(含 div/svg) + 波形 + 时长」语音条
    const fallbackVoices = Logic.findFallbackVoiceMessages(targetDoc, targetWin, convContext, panelHost, stats);
    for (const container of fallbackVoices) {
      if (!container || Logic.isOwnExtensionNode(container, panelHost)) continue;
      if (Logic.closestComposed(container, '[data-xec]')) continue;

      let overlapped = false;
      for (const seen of seenContainers) {
        if (seen === container || Logic.containsComposed(seen, container) || Logic.containsComposed(container, seen)) {
          overlapped = true;
          break;
        }
      }
      if (overlapped) continue;
      seenContainers.add(container);

      if (stats) stats.voiceCandidates++;
      const cls = Logic.classifyMessageSender(container, targetWin, { container: refArea });
      const prev = voiceWidgets.get(container);
      if (!Logic.shouldAttachFallbackCandidate(container, cls, convContext, targetWin, true)) {
        if (prev?.widgetHost?.isConnected) prev.widgetHost.remove();
        voiceWidgets.delete(container);
        Logic.recordScanExclusion(stats, cls.side === 'outgoing' ? '自己消息' : '方向未知');
        continue;
      }

      if (!prev && hasMountedWidgetFor(container, voiceWidgets)) continue;
      mountVoiceWidget(container, true);
    }

    return seenContainers;
  }

  /**
   * 定位 X 私信输入框（支持穿透 open shadow root 与同源 iframe，严禁选中扩展自己的输入域与左侧搜索框）
   */
  function findXComposer() {
    if (
      lastFocusedEditor?.isConnected &&
      !Logic.isOwnExtensionNode(lastFocusedEditor, panelHost) &&
      !Logic.isSearchInput(lastFocusedEditor)
    ) {
      return lastFocusedEditor;
    }
    const { docs } = Logic.collectAccessibleDocuments(document, window, panelHost);
    for (const entry of docs) {
      const activeComposer = Logic.findActiveComposer(entry.doc, entry.win, panelHost);
      if (activeComposer) return activeComposer;
    }
    for (const entry of docs) {
      for (const sel of Logic.COMPOSER_SELECTORS) {
        const list = Logic.querySelectorAllDeep(entry.doc, sel, { panelHost }).filter((el) => {
          if (Logic.isOwnExtensionNode(el, panelHost) || Logic.closestComposed(el, '[data-xec]')) return false;
          if (Logic.isSearchInput(el)) return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        if (list.length) return list[list.length - 1];
      }
    }
    return null;
  }

  /**
   * 将译文填入 X 私信输入框（兼容同源 iframe 与 open shadow root）
   * 安全铁律：绝不点击发送按钮、绝不模拟 Enter 键、绝不触发 form submit。
   */
  function insertIntoXComposer(text) {
    const value = String(text || '').trim();
    if (!value) {
      setPanelStatus('请先点击「翻译」生成译文后再填入。', true);
      return false;
    }

    const editor = findXComposer();
    if (!editor) {
      setPanelStatus('未找到 X 私信输入框，可点「复制」后手动粘贴。', true);
      return false;
    }

    const editorDoc = editor.ownerDocument || document;
    const editorWin = editorDoc.defaultView || window;
    editor.focus();

    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
      const proto = Object.getPrototypeOf(editor);
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(editor, value);
      } else {
        editor.value = value;
      }
      editor.dispatchEvent(new editorWin.Event('input', { bubbles: true }));
      editor.dispatchEvent(new editorWin.Event('change', { bubbles: true }));
      setPanelStatus('已填入 X 输入框（未自动发送），请检查后手动发送。');
      return true;
    }

    // contenteditable（Draft.js / Lexical）
    try {
      const range = editorDoc.createRange();
      range.selectNodeContents(editor);
      const sel = editorWin.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);

      let inserted = false;
      if (typeof editorDoc.execCommand === 'function') {
        inserted = editorDoc.execCommand('insertText', false, value);
      }

      if (!inserted || !String(editor.textContent || '').includes(value)) {
        editor.textContent = value;
        const InputEvCtor = editorWin.InputEvent || InputEvent;
        editor.dispatchEvent(
          new InputEvCtor('input', {
            bubbles: true,
            inputType: 'insertText',
            data: value
          })
        );
      }
      setPanelStatus('已填入 X 输入框（未自动发送），请检查后手动发送。');
      return true;
    } catch {
      setPanelStatus('X 输入框限制自动写入，请点击「复制」后手动粘贴。', true);
      return false;
    }
  }

  function updateDirectionUI() {
    if (!panelShadow) return;
    panelShadow.querySelectorAll('[data-dir-mode]').forEach((btn) => {
      const active = btn.dataset.dirMode === directionMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function updateOutputActions() {
    const speakBtn = $('xec-preview-speak-btn');
    const insertBtn = $('xec-insert-btn');
    const copyBtn = $('xec-copy-btn');
    if (!speakBtn || !insertBtn || !copyBtn) return;

    const hasOut = Boolean(lastTranslatedText);
    const isLearningOut = hasOut && lastTranslatedTarget === getLearningLang();
    speakBtn.disabled = !isLearningOut;
    insertBtn.disabled = !hasOut;
    copyBtn.disabled = !hasOut;
  }

  async function runComposerTranslation() {
    const inputEl = $('xec-input');
    const outEl = $('xec-output');
    const dirTagEl = $('xec-output-dir');
    if (!inputEl || !outEl) return;

    const raw = inputEl.value.trim();
    if (!raw) {
      setPanelStatus('请先输入需要翻译的内容。', true);
      return;
    }

    const dir = Logic.detectTranslateDirection(raw, directionMode, getNativeLang(), getLearningLang());
    const dirLabel = `${langLabel(dir.source)} → ${langLabel(dir.target)}`;
    if (dirTagEl) {
      dirTagEl.textContent = dir.resolvedBy === 'auto' ? `${tr('autoDetect', '自动判断')}：${dirLabel}` : dirLabel;
    }

    const translateBtn = $('xec-translate-btn');
    if (translateBtn) translateBtn.disabled = true;
    setPanelStatus(tr('translating', '正在翻译…'));

    try {
      const result = await Translator.translateText({
        text: raw,
        source: dir.source,
        target: dir.target,
        settings,
        onProgress: (p) => setPanelStatus(p)
      });
      lastTranslatedText = result;
      lastTranslatedTarget = dir.target;
      outEl.textContent = result;
      updateOutputActions();
      setPanelStatus(
        dir.target === getLearningLang()
          ? '翻译完成：可先「试听朗读」，满意后再「填入 X 输入框」（不会自动发送）。'
          : '翻译完成。'
      );
    } catch (err) {
      lastTranslatedText = '';
      lastTranslatedTarget = '';
      outEl.textContent = '';
      updateOutputActions();
      setPanelStatus(err?.message || '翻译失败', true);
    } finally {
      if (translateBtn) translateBtn.disabled = false;
    }
  }

  function updatePanelTabUI() {
    if (!panelShadow) return;
    panelShadow.querySelectorAll('[data-panel-tab]').forEach((btn) => {
      const active = btn.dataset.panelTab === activePanelTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const translateView = $('xec-tab-translate');
    const savedView = $('xec-tab-saved');
    if (translateView) translateView.hidden = activePanelTab !== 'translate';
    if (savedView) savedView.hidden = activePanelTab !== 'saved';
  }

  function renderPanelSavedList() {
    if (!panelShadow) return;
    const countEl = $('xec-saved-count');
    const emptyEl = $('xec-saved-empty');
    const listEl = $('xec-saved-list');
    const tagBarEl = $('xec-saved-tag-bar');
    if (!listEl) return;

    const allItems = Array.isArray(savedItems) ? savedItems : [];
    if (countEl) countEl.textContent = String(allItems.length);

    // 渲染顶部 #标签 筛选栏
    if (tagBarEl) {
      tagBarEl.replaceChildren();
      const tagStats = Logic.collectSavedTags(allItems);
      if (activeSavedTagFilter && !tagStats.some((t) => t.tag.toLowerCase() === activeSavedTagFilter.toLowerCase())) {
        activeSavedTagFilter = '';
      }

      const mkFilterBtn = (label, tagVal, isActive) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tag-filter-btn${isActive ? ' active' : ''}`;
        btn.dataset.tagFilter = tagVal;
        btn.textContent = label;
        btn.addEventListener('click', () => {
          activeSavedTagFilter = tagVal;
          renderPanelSavedList();
        });
        return btn;
      };

      tagBarEl.appendChild(mkFilterBtn(`全部 (${allItems.length})`, '', !activeSavedTagFilter));
      for (const { tag, count } of tagStats) {
        tagBarEl.appendChild(
          mkFilterBtn(`#${tag} (${count})`, tag, activeSavedTagFilter.toLowerCase() === tag.toLowerCase())
        );
      }
      tagBarEl.hidden = allItems.length === 0;
    }

    const filtered = Logic.filterSavedItems(allItems, {
      tag: activeSavedTagFilter,
      query: savedSearchQuery
    });

    if (emptyEl) {
      emptyEl.hidden = filtered.length > 0;
      emptyEl.textContent =
        allItems.length === 0
          ? '暂无收藏。可在对方英文消息、语法解析或划词卡片中点击「收藏」保存到本机。'
          : '当前标签或搜索条件下暂无匹配收藏。';
    }
    listEl.replaceChildren();

    for (const item of filtered) {
      if (!item?.text) continue;
      const card = document.createElement('div');
      card.className = 'saved-card';
      card.setAttribute('role', 'listitem');
      card.dataset.savedId = item.id || '';

      const top = document.createElement('div');
      top.className = 'saved-card-top';

      const badge = document.createElement('span');
      badge.className = 'saved-badge';
      badge.textContent = item.kind === 'phrase' ? '词句' : '句子';

      const textEl = document.createElement('div');
      textEl.className = 'saved-text';
      textEl.textContent = item.text;

      top.append(badge, textEl);
      card.appendChild(top);

      if (item.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'saved-note';
        noteEl.textContent = item.note;
        card.appendChild(noteEl);
      }

      if (item.sourceSentence && item.sourceSentence !== item.text) {
        const srcEl = document.createElement('div');
        srcEl.className = 'saved-source';
        srcEl.textContent = `原句：${item.sourceSentence}`;
        card.appendChild(srcEl);
      }

      // 收藏项 #标签 列表
      const tagsRow = document.createElement('div');
      tagsRow.className = 'saved-tags';
      const itemTags = Logic.normalizeTags(item.tags || []);
      for (const tag of itemTags) {
        const pill = document.createElement('span');
        pill.className = 'saved-tag-pill';
        pill.dataset.tag = tag;

        const labelBtn = document.createElement('button');
        labelBtn.type = 'button';
        labelBtn.className = 'tag-label-btn';
        labelBtn.textContent = `#${tag}`;
        labelBtn.title = `按 #${tag} 筛选`;
        labelBtn.addEventListener('click', () => {
          activeSavedTagFilter = activeSavedTagFilter.toLowerCase() === tag.toLowerCase() ? '' : tag;
          renderPanelSavedList();
        });

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'tag-remove-btn';
        rmBtn.dataset.action = 'remove-tag';
        rmBtn.textContent = '×';
        rmBtn.title = `移除 #${tag}`;
        rmBtn.addEventListener('click', () => {
          const next = itemTags.filter((t) => t.toLowerCase() !== tag.toLowerCase());
          updateSavedTagsEntry(item.id || item.text, next);
        });

        pill.append(labelBtn, rmBtn);
        tagsRow.appendChild(pill);
      }

      const addTagBtn = document.createElement('button');
      addTagBtn.type = 'button';
      addTagBtn.className = 'tag-add-btn';
      addTagBtn.dataset.action = 'toggle-tag-editor';
      addTagBtn.textContent = '+ #标签';
      tagsRow.appendChild(addTagBtn);
      card.appendChild(tagsRow);

      // 内联 #标签 编辑器（默认隐藏，点 + #标签 展开）
      const tagEditor = document.createElement('div');
      tagEditor.className = 'tag-editor';
      tagEditor.hidden = true;

      const presetsRow = document.createElement('div');
      presetsRow.className = 'tag-presets';
      for (const preset of Logic.DEFAULT_SAVED_TAGS) {
        const pBtn = document.createElement('button');
        pBtn.type = 'button';
        pBtn.className = 'tag-preset-btn';
        pBtn.dataset.presetTag = preset;
        pBtn.textContent = `#${preset}`;
        pBtn.addEventListener('click', () => {
          updateSavedTagsEntry(item.id || item.text, [...itemTags, preset]);
        });
        presetsRow.appendChild(pBtn);
      }

      const customRow = document.createElement('div');
      customRow.className = 'tag-custom-row';
      const tagInput = document.createElement('input');
      tagInput.type = 'text';
      tagInput.className = 'tag-custom-input';
      tagInput.dataset.role = 'tag-custom-input';
      tagInput.placeholder = '输入自定义 #标签，回车添加';

      const tagConfirmBtn = document.createElement('button');
      tagConfirmBtn.type = 'button';
      tagConfirmBtn.className = 'saved-btn';
      tagConfirmBtn.dataset.action = 'confirm-tag';
      tagConfirmBtn.textContent = '添加';

      const commitCustomTag = () => {
        const val = Logic.normalizeTag(tagInput.value);
        if (!val) return;
        tagInput.value = '';
        updateSavedTagsEntry(item.id || item.text, [...itemTags, val]);
      };

      tagInput.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter' && !ev.isComposing) {
          ev.preventDefault();
          commitCustomTag();
        }
      });
      tagConfirmBtn.addEventListener('click', commitCustomTag);

      customRow.append(tagInput, tagConfirmBtn);
      tagEditor.append(presetsRow, customRow);
      card.appendChild(tagEditor);

      addTagBtn.addEventListener('click', () => {
        tagEditor.hidden = !tagEditor.hidden;
        if (!tagEditor.hidden) tagInput.focus();
      });

      const actions = document.createElement('div');
      actions.className = 'saved-actions';

      const speakBtn = document.createElement('button');
      speakBtn.type = 'button';
      speakBtn.className = 'saved-btn';
      speakBtn.dataset.action = 'speak-saved';
      speakBtn.textContent = '朗读';
      speakBtn.addEventListener('click', () => {
        Translator.speakEnglish(item.text, (errMsg) => setPanelStatus(errMsg, true), { settings });
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'saved-btn danger';
      delBtn.dataset.action = 'delete-saved';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        deleteSavedEntryById(item.id || item.text);
      });

      actions.append(speakBtn, delBtn);
      card.appendChild(actions);
      listEl.appendChild(card);
    }
  }

  /**
   * 悬浮面板可拖动：按住标题栏或「EN · 英语助手」按钮拖到不挡聊天的位置，位置保存在本机
   */
  let panelDragMoved = false;

  function applyPanelPos(pos) {
    if (!panelHost || !pos) return;
    const maxRight = Math.max(0, window.innerWidth - 120);
    const maxBottom = Math.max(0, window.innerHeight - 48);
    const right = Math.min(Math.max(0, Number(pos.right) || 0), maxRight);
    const bottom = Math.min(Math.max(0, Number(pos.bottom) || 0), maxBottom);
    panelHost.style.right = `${right}px`;
    panelHost.style.bottom = `${bottom}px`;
  }

  function enablePanelDrag() {
    if (!panelHost || !panelShadow) return;
    chrome.storage.local
      .get('panelPos')
      .then((d) => {
        if (d?.panelPos) applyPanelPos(d.panelPos);
      })
      .catch(() => {});

    const handles = [panelShadow.querySelector('.head'), $('xec-launcher')].filter(Boolean);
    for (const handle of handles) {
      handle.style.cursor = handle.id === 'xec-launcher' ? 'pointer' : 'move';
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (handle.classList?.contains('head') && e.target.closest?.('button')) return;
        const startX = e.clientX;
        const startY = e.clientY;
        const startRight = parseFloat(panelHost.style.right) || 18;
        const startBottom = parseFloat(panelHost.style.bottom) || 18;
        panelDragMoved = false;

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (!panelDragMoved && Math.abs(dx) + Math.abs(dy) < 5) return;
          panelDragMoved = true;
          applyPanelPos({ right: startRight - dx, bottom: startBottom - dy });
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove, true);
          window.removeEventListener('pointerup', onUp, true);
          if (panelDragMoved) {
            chrome.storage.local
              .set({
                panelPos: {
                  right: parseFloat(panelHost.style.right) || 18,
                  bottom: parseFloat(panelHost.style.bottom) || 18
                }
              })
              .catch(() => {});
            // click 事件在 pointerup 之后触发，稍后再复位
            setTimeout(() => {
              panelDragMoved = false;
            }, 0);
          }
        };
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('pointerup', onUp, true);
      });
    }
  }

  /**
   * 挂载扩展悬浮翻译与收藏面板（Shadow DOM 隔离样式）
   * 仅保留回复互译、试听朗读、安全填入、生词/句子收藏列表与设置入口。
   */
  function mountPanel() {
    if (panelHost?.isConnected) return;

    panelHost = document.createElement('div');
    panelHost.id = 'x-english-companion-root';
    panelHost.dataset.xec = 'panel-root';
    panelHost.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483646;';

    panelShadow = panelHost.attachShadow({ mode: 'open' });
    panelShadow.innerHTML = `
      <style>
        :host {
          all: initial;
          font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
          color: #0f172a;
        }
        * { box-sizing: border-box; }
        #xec-launcher {
          float: right;
          border: 0;
          border-radius: 999px;
          padding: 9px 15px;
          background: #1d9bf0;
          color: #fff;
          font: inherit;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 6px 20px rgba(15, 23, 42, 0.22);
        }
        #xec-launcher:hover { background: #1484d1; }
        #xec-panel {
          width: min(370px, calc(100vw - 32px));
          max-height: 78vh;
          overflow: auto;
          background: #ffffff;
          border: 1px solid #d5e0ec;
          border-radius: 14px;
          box-shadow: 0 12px 36px rgba(15, 23, 42, 0.22);
          padding: 14px;
          margin-bottom: 10px;
        }
        #xec-panel[hidden] { display: none; }
        .head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 10px;
        }
        .title {
          font-size: 14px;
          font-weight: 700;
          margin: 0;
          color: #0f172a;
        }
        .head-actions { display: flex; gap: 6px; }
        .tab-bar {
          display: flex;
          gap: 6px;
          margin-bottom: 10px;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 8px;
        }
        .tab-btn {
          flex: 1;
          font-size: 12.5px;
          padding: 5px 10px;
          border-radius: 8px;
          font-weight: 600;
        }
        .tab-btn.active {
          background: #1d9bf0;
          border-color: #1d9bf0;
          color: #ffffff;
        }
        button {
          font: inherit;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          color: #1e293b;
          border-radius: 8px;
          padding: 5px 10px;
          cursor: pointer;
        }
        button:hover:not(:disabled) { background: #e2e8f0; }
        button:disabled { opacity: 0.48; cursor: not-allowed; }
        button.primary {
          background: #1d9bf0;
          border-color: #1d9bf0;
          color: #fff;
          font-weight: 600;
        }
        button.primary:hover:not(:disabled) { background: #1484d1; }
        .dir-bar {
          display: flex;
          align-items: center;
          gap: 5px;
          margin-bottom: 8px;
          flex-wrap: wrap;
        }
        .dir-btn {
          font-size: 12px;
          padding: 3px 9px;
          border-radius: 999px;
        }
        .dir-btn.active {
          background: #e0f2fe;
          border-color: #1d9bf0;
          color: #0369a1;
          font-weight: 600;
        }
        textarea {
          width: 100%;
          min-height: 74px;
          padding: 9px 10px;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          resize: vertical;
          font: inherit;
          color: #0f172a;
          background: #fff;
        }
        textarea:focus {
          outline: 2px solid rgba(29, 155, 240, 0.25);
          border-color: #1d9bf0;
        }
        .row {
          display: flex;
          align-items: center;
          gap: 7px;
          flex-wrap: wrap;
          margin-top: 8px;
        }
        .label-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin: 12px 0 5px;
          font-size: 12px;
          color: #475569;
        }
        #xec-output {
          min-height: 52px;
          max-height: 140px;
          overflow: auto;
          padding: 9px 10px;
          border-radius: 9px;
          background: #f1f5f9;
          color: #0f3d75;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }
        #xec-saved-search {
          width: 100%;
          padding: 6px 9px;
          margin-bottom: 7px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font: inherit;
          font-size: 12px;
          color: #0f172a;
          background: #fff;
        }
        #xec-saved-search:focus {
          outline: 2px solid rgba(29, 155, 240, 0.25);
          border-color: #1d9bf0;
        }
        #xec-saved-tag-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
          margin-bottom: 8px;
        }
        .tag-filter-btn {
          font-size: 11.5px;
          padding: 2px 8px;
          border-radius: 999px;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          color: #334155;
        }
        .tag-filter-btn.active {
          background: #1d9bf0;
          border-color: #1d9bf0;
          color: #fff;
          font-weight: 600;
        }
        .saved-tags {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 5px;
          margin-top: 6px;
        }
        .saved-tag-pill {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          border-radius: 999px;
          background: #e0f2fe;
          border: 1px solid #bae6fd;
          padding: 1px 6px;
          font-size: 11px;
          color: #0369a1;
        }
        .tag-label-btn,
        .tag-remove-btn {
          border: 0;
          background: transparent;
          padding: 0 2px;
          font-size: 11px;
          color: inherit;
          cursor: pointer;
        }
        .tag-remove-btn:hover { color: #b91c1c; background: transparent; }
        .tag-add-btn {
          font-size: 11px;
          padding: 1px 7px;
          border-radius: 999px;
          border: 1px dashed #94a3b8;
          background: #fff;
          color: #475569;
        }
        .tag-editor {
          margin-top: 6px;
          padding: 6px 8px;
          border-radius: 8px;
          background: #fff;
          border: 1px solid #e2e8f0;
        }
        .tag-presets {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
          margin-bottom: 6px;
        }
        .tag-preset-btn {
          font-size: 11px;
          padding: 2px 7px;
          border-radius: 999px;
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          color: #0f172a;
        }
        .tag-custom-row {
          display: flex;
          gap: 5px;
          align-items: center;
        }
        .tag-custom-input {
          flex: 1;
          min-width: 0;
          padding: 4px 7px;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          font: inherit;
          font-size: 11.5px;
        }
        #xec-saved-empty {
          padding: 16px 10px;
          text-align: center;
          font-size: 12.5px;
          color: #64748b;
          background: #f8fafc;
          border: 1px dashed #cbd5e1;
          border-radius: 10px;
        }
        #xec-saved-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
          max-height: 310px;
          overflow: auto;
        }
        .saved-card {
          padding: 9px 10px;
          border-radius: 9px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
        }
        .saved-card-top {
          display: flex;
          align-items: flex-start;
          gap: 6px;
        }
        .saved-badge {
          font-size: 11px;
          font-weight: 600;
          padding: 1px 6px;
          border-radius: 999px;
          background: #e0f2fe;
          color: #0369a1;
          flex-shrink: 0;
          margin-top: 1px;
        }
        .saved-text {
          font-weight: 600;
          color: #0f172a;
          font-size: 13px;
          overflow-wrap: anywhere;
        }
        .saved-note {
          margin-top: 4px;
          font-size: 12px;
          color: #475569;
          overflow-wrap: anywhere;
        }
        .saved-source {
          margin-top: 3px;
          font-size: 11.5px;
          color: #64748b;
          overflow-wrap: anywhere;
        }
        .saved-actions {
          display: flex;
          gap: 6px;
          margin-top: 7px;
        }
        .saved-btn {
          font-size: 11.5px;
          padding: 3px 9px;
          border-radius: 6px;
        }
        .saved-btn.danger {
          color: #b91c1c;
          border-color: #fecaca;
          background: #fff;
        }
        .saved-btn.danger:hover {
          background: #fef2f2;
        }
        [hidden] { display: none !important; }
        #xec-status {
          margin-top: 9px;
          font-size: 11.5px;
          color: #475569;
          min-height: 18px;
        }
        #xec-status[data-error="1"] { color: #b91c1c; }
        #xec-scan-diag {
          margin-top: 5px;
          padding-top: 5px;
          border-top: 1px dashed #e2e8f0;
          font-size: 10.5px;
          line-height: 1.35;
          color: #64748b;
          word-break: break-word;
        }
      </style>

      <section id="xec-panel" hidden aria-label="译聊 X · FluentX 助手面板">
        <div class="head">
          <h2 class="title" id="xec-panel-title">译聊 X · FluentX</h2>
          <div class="head-actions">
            <button id="xec-settings-btn" type="button">设置</button>
            <button id="xec-close-btn" type="button">收起</button>
          </div>
        </div>

        <div class="tab-bar" role="tablist" aria-label="功能切换">
          <button type="button" class="tab-btn active" role="tab" data-panel-tab="translate" aria-selected="true" id="xec-tab-btn-translate">回复互译</button>
          <button type="button" class="tab-btn" role="tab" data-panel-tab="saved" aria-selected="false" id="xec-tab-btn-saved"><span id="xec-tab-saved-label">收藏列表</span>（<span id="xec-saved-count">0</span>）</button>
        </div>

        <div id="xec-tab-translate" role="tabpanel">
          <div class="dir-bar" role="group" aria-label="翻译方向">
            <button type="button" class="dir-btn active" data-dir-mode="auto" aria-pressed="true" id="xec-dir-auto">自动</button>
            <button type="button" class="dir-btn" data-dir-mode="zh-en" aria-pressed="false" id="xec-dir-nat-lrn">中 → 英</button>
            <button type="button" class="dir-btn" data-dir-mode="en-zh" aria-pressed="false" id="xec-dir-lrn-nat">英 → 中</button>
            <button type="button" class="dir-btn" id="xec-swap-dir-btn" title="切换翻译方向">中 ⇄ 英</button>
          </div>

          <textarea id="xec-input" placeholder="输入母语或目标语言… 点「翻译」后才会翻译"></textarea>

          <div class="row">
            <button id="xec-translate-btn" type="button" class="primary">翻译</button>
            <button id="xec-clear-btn" type="button">清空</button>
          </div>

          <div class="label-row">
            <span id="xec-output-label">译文结果</span>
            <span id="xec-output-dir">自动判断</span>
          </div>
          <div id="xec-output" aria-live="polite"></div>

          <div class="row">
            <button id="xec-preview-speak-btn" type="button" disabled>试听朗读</button>
            <button id="xec-insert-btn" type="button" class="primary" disabled>填入 X 输入框</button>
            <button id="xec-copy-btn" type="button" disabled>复制</button>
          </div>
        </div>

        <div id="xec-tab-saved" role="tabpanel" hidden>
          <input id="xec-saved-search" type="search" placeholder="搜索收藏内容或 #标签…" />
          <div id="xec-saved-tag-bar" role="group" aria-label="标签筛选"></div>
          <div id="xec-saved-empty">暂无收藏。可在对方消息、语法解析或划词卡片中点击「收藏」保存到本机。</div>
          <div id="xec-saved-list" role="list"></div>
        </div>

        <div id="xec-status" role="status">默认本地翻译，私信不发往第三方；填入绝不自动发送。</div>
        <div id="xec-scan-diag" data-role="scan-diag" aria-live="off">扫描：准备中…</div>
      </section>

      <button id="xec-launcher" type="button" aria-expanded="false">FluentX · 译聊</button>
    `;

    document.documentElement.appendChild(panelHost);
    enablePanelDrag();

    $('xec-launcher').addEventListener('click', () => {
      if (panelDragMoved) return; // 刚拖动过，不当作点击
      const panel = $('xec-panel');
      const nextOpen = panel.hidden;
      panel.hidden = !nextOpen;
      $('xec-launcher').setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });

    $('xec-close-btn').addEventListener('click', () => {
      $('xec-panel').hidden = true;
      $('xec-launcher').setAttribute('aria-expanded', 'false');
    });

    $('xec-settings-btn').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'xec:openOptions' });
    });

    panelShadow.querySelectorAll('[data-panel-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePanelTab = btn.dataset.panelTab;
        updatePanelTabUI();
        if (activePanelTab === 'saved') {
          renderPanelSavedList();
        }
      });
    });

    panelShadow.querySelectorAll('[data-dir-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        directionMode = btn.dataset.dirMode;
        updateDirectionUI();
      });
    });

    $('xec-swap-dir-btn').addEventListener('click', () => {
      if (directionMode === 'zh-en') {
        directionMode = 'en-zh';
      } else if (directionMode === 'en-zh') {
        directionMode = 'zh-en';
      } else {
        const currentDir = Logic.detectTranslateDirection($('xec-input')?.value || '', 'auto');
        directionMode = currentDir.source === 'zh' ? 'en-zh' : 'zh-en';
      }
      updateDirectionUI();
    });

    // 严格手动触发：只监听「翻译」按钮点击，绝不监听 textarea input 自动翻译
    $('xec-translate-btn').addEventListener('click', () => {
      runComposerTranslation();
    });

    $('xec-clear-btn').addEventListener('click', () => {
      $('xec-input').value = '';
      $('xec-output').textContent = '';
      lastTranslatedText = '';
      lastTranslatedTarget = '';
      updateOutputActions();
      setPanelStatus('已清空。');
    });

    $('xec-preview-speak-btn').addEventListener('click', () => {
      if (!lastTranslatedText || lastTranslatedTarget !== getLearningLang()) return;
      Translator.speakEnglish(lastTranslatedText, (errMsg) => setPanelStatus(errMsg, true), {
        settings,
        lang: getLearningLang()
      });
    });

    $('xec-saved-search')?.addEventListener('input', (e) => {
      savedSearchQuery = e.target.value || '';
      renderPanelSavedList();
    });

    $('xec-insert-btn').addEventListener('click', () => {
      insertIntoXComposer(lastTranslatedText);
    });

    $('xec-copy-btn').addEventListener('click', async () => {
      if (!lastTranslatedText) return;
      try {
        await navigator.clipboard.writeText(lastTranslatedText);
        setPanelStatus('译文已复制到剪贴板。');
      } catch {
        setPanelStatus('复制失败，请手动选中译文复制。', true);
      }
    });

    updatePanelTabUI();
    updateDirectionUI();
    updateOutputActions();
    applyPanelI18n();
    renderPanelSavedList();
    updateScanDiagnosticsUI(lastScanStats);
  }

  function applyPanelI18n() {
    if (!panelShadow) return;
    const natShort = langShort(getNativeLang());
    const lrnShort = langShort(getLearningLang());
    if ($('xec-panel-title')) $('xec-panel-title').textContent = tr('panelTitle', '译聊 X · FluentX');
    if ($('xec-launcher')) $('xec-launcher').textContent = tr('launcher', 'FluentX · 译聊');
    if ($('xec-settings-btn')) $('xec-settings-btn').textContent = tr('settings', '设置');
    if ($('xec-close-btn')) $('xec-close-btn').textContent = tr('collapse', '收起');
    if ($('xec-tab-btn-translate')) $('xec-tab-btn-translate').textContent = tr('tabTranslate', '回复互译');
    if ($('xec-tab-saved-label')) $('xec-tab-saved-label').textContent = tr('tabSaved', '收藏列表');
    if ($('xec-dir-auto')) $('xec-dir-auto').textContent = tr('dirAuto', '自动');
    if ($('xec-dir-nat-lrn')) $('xec-dir-nat-lrn').textContent = `${natShort} → ${lrnShort}`;
    if ($('xec-dir-lrn-nat')) $('xec-dir-lrn-nat').textContent = `${lrnShort} → ${natShort}`;
    if ($('xec-swap-dir-btn')) $('xec-swap-dir-btn').textContent = `${natShort} ⇄ ${lrnShort}`;
    if ($('xec-input')) $('xec-input').placeholder = tr('inputPlaceholder', '输入母语或目标语言… 点「翻译」后才会翻译');
    if ($('xec-translate-btn')) $('xec-translate-btn').textContent = tr('translateBtn', '翻译');
    if ($('xec-clear-btn')) $('xec-clear-btn').textContent = tr('clearBtn', '清空');
    if ($('xec-output-label')) $('xec-output-label').textContent = tr('outputLabel', '译文结果');
    if ($('xec-preview-speak-btn')) $('xec-preview-speak-btn').textContent = tr('previewSpeak', '试听朗读');
    if ($('xec-insert-btn')) $('xec-insert-btn').textContent = tr('insertBtn', '填入 X 输入框');
    if ($('xec-copy-btn')) $('xec-copy-btn').textContent = tr('copyBtn', '复制');
    if ($('xec-saved-search')) $('xec-saved-search').placeholder = tr('savedSearchPlaceholder', '搜索收藏内容或 #标签…');
  }

  /* ------------------------------------------------------------------
   * v0.5.0 划词即查悬浮卡：在 X 私信中鼠标划选英文生词/短语直接弹窗显示释义
   * ------------------------------------------------------------------ */
  function hideSelectionLookupPopover() {
    if (selectionPopoverHost) {
      selectionPopoverHost.remove();
      selectionPopoverHost = null;
    }
  }

  function showSelectionLookupPopover(term, contextSentence, rect) {
    hideSelectionLookupPopover();

    const host = document.createElement('div');
    host.id = 'xec-selection-popover';
    host.dataset.xec = 'selection-popover';
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const popW = 290;
    const left = Math.max(12, Math.min(vw - popW - 12, (rect?.left || 24)));
    const preferBelow = (rect?.bottom || 120) + 160 <= vh;
    const top = preferBelow
      ? Math.min(vh - 90, (rect?.bottom || 120) + 8)
      : Math.max(12, (rect?.top || 120) - 148);

    host.style.cssText = `position:fixed;left:${Math.round(left)}px;top:${Math.round(top)}px;z-index:2147483647;max-width:${popW}px;width:${popW}px;`;
    host.addEventListener('mousedown', (ev) => ev.stopPropagation());
    host.addEventListener('mouseup', (ev) => ev.stopPropagation());
    host.addEventListener('click', (ev) => ev.stopPropagation());

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          display: block;
          font: 12.5px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif;
          color: #0f172a;
        }
        * { box-sizing: border-box; }
        .card {
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-radius: 12px;
          box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22);
          padding: 10px 12px;
        }
        .head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 6px;
        }
        .term-wrap { min-width: 0; flex: 1; }
        .term {
          font-size: 14px;
          font-weight: 700;
          color: #0f172a;
          overflow-wrap: anywhere;
        }
        .meta {
          font-size: 11.5px;
          color: #64748b;
          margin-top: 1px;
        }
        .actions {
          display: flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }
        button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          height: 24px;
          padding: 0 7px;
          border-radius: 999px;
          border: 1px solid rgba(29, 155, 240, 0.35);
          background: rgba(29, 155, 240, 0.08);
          color: #0f62b5;
          font: inherit;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
        }
        button:hover { background: rgba(29, 155, 240, 0.18); }
        button[aria-pressed="true"] {
          background: #1d9bf0;
          border-color: #1d9bf0;
          color: #ffffff;
        }
        button.close-btn {
          border-color: #cbd5e1;
          background: #f8fafc;
          color: #64748b;
          padding: 0 6px;
        }
        .meaning {
          font-size: 13px;
          color: #1e293b;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }
        .meaning[data-error="1"] { color: #b91c1c; }
        .note {
          margin-top: 5px;
          padding-top: 5px;
          border-top: 1px dashed #e2e8f0;
          font-size: 11.5px;
          color: #475569;
        }
        .example {
          margin-top: 4px;
          font-size: 11.5px;
          color: #0369a1;
          font-style: italic;
        }
        [hidden] { display: none !important; }
      </style>
      <div class="card">
        <div class="head">
          <div class="term-wrap">
            <div class="term" data-role="term"></div>
            <div class="meta" data-role="meta" hidden></div>
          </div>
          <div class="actions">
            <button type="button" data-action="speak" title="朗读">${SVG_SPEAKER}</button>
            <button type="button" data-action="save" aria-pressed="false" title="收藏生词（自动带 #生词 标签）">收藏</button>
            <button type="button" class="close-btn" data-action="close" aria-label="关闭">×</button>
          </div>
        </div>
        <div class="meaning" data-role="meaning">正在查词…</div>
        <div class="note" data-role="note" hidden></div>
        <div class="example" data-role="example" hidden></div>
      </div>
    `;

    const termEl = shadow.querySelector('[data-role="term"]');
    const metaEl = shadow.querySelector('[data-role="meta"]');
    const meaningEl = shadow.querySelector('[data-role="meaning"]');
    const noteEl = shadow.querySelector('[data-role="note"]');
    const exampleEl = shadow.querySelector('[data-role="example"]');
    const speakBtn = shadow.querySelector('[data-action="speak"]');
    const saveBtn = shadow.querySelector('[data-action="save"]');
    const closeBtn = shadow.querySelector('[data-action="close"]');

    termEl.textContent = term;
    let resolvedNote = '';

    const syncSaveBtn = () => {
      const saved = Logic.isTextSaved(savedItems, term);
      saveBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
      saveBtn.textContent = saved ? '已收藏' : '收藏';
    };
    syncSaveBtn();

    speakBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      Translator.speakEnglish(term, (errMsg) => setPanelStatus(errMsg, true), { settings });
    });

    saveBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await toggleSavedEntry({
        text: term,
        note: resolvedNote,
        kind: 'phrase',
        tags: ['生词'],
        sourceSentence: contextSentence || ''
      });
      syncSaveBtn();
    });

    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideSelectionLookupPopover();
    });

    document.documentElement.appendChild(host);
    selectionPopoverHost = host;

    const renderResult = (res) => {
      if (!host.isConnected) return;
      const metaParts = [res?.phonetic, res?.pos].filter(Boolean);
      if (metaParts.length) {
        metaEl.textContent = metaParts.join(' · ');
        metaEl.hidden = false;
      }
      meaningEl.dataset.error = '0';
      meaningEl.textContent = res?.meaning || '（未返回释义）';
      resolvedNote = [res?.pos, res?.meaning, res?.contextNote].filter(Boolean).join(' · ');
      if (res?.contextNote) {
        noteEl.textContent = res.contextNote;
        noteEl.hidden = false;
      }
      if (res?.example) {
        exampleEl.textContent = `例：${res.example}`;
        exampleEl.hidden = false;
      }
    };

    const cacheKey = `${term.toLowerCase()}||${String(contextSentence || '').slice(0, 120)}`;
    if (lookupCache.has(cacheKey)) {
      renderResult(lookupCache.get(cacheKey));
      return;
    }

    (async () => {
      try {
        if (Logic.hasGrammarKey(settings)) {
          const resp = await chrome.runtime.sendMessage({
            type: 'xec:lookupSelection',
            selection: term,
            contextSentence
          });
          if (resp?.result) {
            if (lookupCache.size > 200) lookupCache.clear();
            lookupCache.set(cacheKey, resp.result);
            renderResult(resp.result);
            return;
          }
          if (resp?.error && resp.code !== 'NO_KEY') {
            throw new Error(resp.error);
          }
        }
        // 未配置外部 Key 时降级走本地翻译
        const zh = await Translator.translateText({
          text: term,
          source: getLearningLang(),
          target: getNativeLang(),
          settings
        });
        const fallbackRes = { term, phonetic: '', pos: '', meaning: zh, contextNote: '', example: '' };
        lookupCache.set(cacheKey, fallbackRes);
        renderResult(fallbackRes);
      } catch (err) {
        if (!host.isConnected) return;
        meaningEl.dataset.error = '1';
        meaningEl.textContent = err?.message || '划词查询失败';
      }
    })();
  }

  function resolveActiveSelection(targetDoc, eventPath = []) {
    const win = targetDoc?.defaultView || window;
    // 1. 优先检查事件路径里的 open ShadowRoot（兼容语法解析卡片、语音转写卡片及 X 的 Shadow DOM 气泡）
    for (const node of eventPath) {
      if (node && node.nodeType === 11 && typeof node.getSelection === 'function') {
        try {
          const srSel = node.getSelection();
          if (srSel && !srSel.isCollapsed && String(srSel.toString() || '').trim()) {
            return srSel;
          }
        } catch {}
      }
    }
    // 2. 常规文档 Selection
    try {
      const docSel = win?.getSelection?.();
      if (docSel && !docSel.isCollapsed && String(docSel.toString() || '').trim()) {
        return docSel;
      }
    } catch {}
    return null;
  }

  function handleSelectionLookup(targetDoc, mouseEv = null, eventPath = []) {
    if (!Logic.isChatPath(location.pathname)) return;
    const win = targetDoc?.defaultView || window;
    const sel = resolveActiveSelection(targetDoc, eventPath);
    if (!sel) return;

    const rawText = String(sel.toString() || '').trim().replace(/\s+/g, ' ');
    if (!Logic.isLookupCandidateText(rawText, getLearningLang(), getNativeLang())) return;

    const anchorNode = sel.anchorNode || eventPath[0] || null;
    const anchorEl = anchorNode?.nodeType === 1 ? anchorNode : anchorNode?.parentElement || Logic.getComposedParent(anchorNode);
    if (!anchorEl) return;

    // 仅排除扩展悬浮面板、划词卡片自身、输入框、按钮和导航侧栏；允许在对方原文、语音转写与语法解析卡片内划词
    if (panelHost && (anchorEl === panelHost || Logic.containsComposed(panelHost, anchorEl))) return;
    if (selectionPopoverHost && (anchorEl === selectionPopoverHost || Logic.containsComposed(selectionPopoverHost, anchorEl))) return;
    if (Logic.closestComposed(anchorEl, '#x-english-companion-root, #xec-selection-popover, input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"], button, nav, aside')) {
      return;
    }

    let rect = null;
    try {
      if (sel.rangeCount > 0) {
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (r && (r.width > 0 || r.height > 0)) {
          rect = r;
        }
      }
    } catch {}

    // Shadow DOM 选区有时返回 0x0 边界，回退到鼠标松开时的真实坐标
    if (!rect && mouseEv && (mouseEv.clientX > 0 || mouseEv.clientY > 0)) {
      rect = {
        left: mouseEv.clientX,
        right: mouseEv.clientX,
        top: mouseEv.clientY - 12,
        bottom: mouseEv.clientY + 6
      };
    }
    if (!rect) return;

    // 如果是同源 iframe 里的选区，把坐标换算到顶层视口
    let viewRect = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    if (targetDoc !== document && win?.frameElement) {
      const fr = win.frameElement.getBoundingClientRect();
      viewRect = {
        left: fr.left + rect.left,
        right: fr.left + rect.right,
        top: fr.top + rect.top,
        bottom: fr.top + rect.bottom
      };
    }

    const contextBlock = Logic.closestComposed(anchorEl, '[data-testid="tweetText"], [data-testid="messageText"], .grammar-text, .transcript, div, p');
    const contextSentence = contextBlock ? Logic.extractCleanElementText(contextBlock).slice(0, 400) : '';
    showSelectionLookupPopover(rawText, contextSentence, viewRect);
  }

  function ensureObserveMutationTarget(target) {
    if (!target || !domObserver || observedMutationTargets.has(target)) return;
    try {
      domObserver.observe(target, { childList: true, subtree: true });
      observedMutationTargets.add(target);
    } catch {}
  }

  function bindDocumentEvents(targetDoc) {
    if (!targetDoc || observedSubDocs.has(targetDoc)) return;
    observedSubDocs.add(targetDoc);

    targetDoc.addEventListener('focusin', (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const target = path[0] || e.target;
      if (!target || target.nodeType !== 1 || Logic.isOwnExtensionNode(target, panelHost)) return;
      if (
        target.matches?.(
          'textarea:not([readonly]), [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"][contenteditable]'
        )
      ) {
        lastFocusedEditor = target;
      }
    });

    targetDoc.addEventListener(
      'pointerdown',
      (e) => {
        // 用户亲手点某条对方语音的播放键：记下是哪一条，媒体钩子随后登记的音频就归它
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (!path.length) return;
        for (const [ownerEl, entry] of voiceWidgets.entries()) {
          if (!ownerEl?.isConnected) continue;
          if (entry?.widgetHost && path.includes(entry.widgetHost)) return;
          if (path.includes(ownerEl)) {
            pendingVoiceCapture = { container: ownerEl, t: Date.now(), resolve: null };
            return;
          }
        }
      },
      true
    );

    targetDoc.addEventListener(
      'scroll',
      () => {
        if (Logic.isChatPath(location.pathname)) {
          scheduleScan(220);
        }
      },
      true
    );

    // 使用捕获阶段监听，避免 X 页面 React 事件 stopPropagation 吞掉划词松开事件
    targetDoc.addEventListener(
      'mouseup',
      (e) => {
        if (e.button !== 0) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (selectionPopoverHost && path.includes(selectionPopoverHost)) return;
        const pos = { clientX: e.clientX, clientY: e.clientY };
        setTimeout(() => handleSelectionLookup(targetDoc, pos, path), 20);
      },
      true
    );

    targetDoc.addEventListener(
      'mousedown',
      (e) => {
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (selectionPopoverHost && !path.includes(selectionPopoverHost)) {
          hideSelectionLookupPopover();
        }
      },
      true
    );

    targetDoc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && selectionPopoverHost) {
        hideSelectionLookupPopover();
      }
    });

    if (targetDoc.documentElement) {
      ensureObserveMutationTarget(targetDoc.documentElement);
    }
  }

  function unmountAll() {
    hideSelectionLookupPopover();
    panelHost?.remove();
    panelHost = null;
    panelShadow = null;
    for (const [, entry] of [...textWidgets.entries()]) {
      entry?.widgetHost?.remove();
    }
    for (const [, entry] of [...voiceWidgets.entries()]) {
      entry?.widgetHost?.remove();
    }
    textWidgets.clear();
    voiceWidgets.clear();
    mountedLearningWidgets.clear();
    const { docs } = Logic.collectAccessibleDocuments(document, window, null);
    for (const entry of docs) {
      for (const el of Logic.querySelectorAllDeep(entry.doc, '[data-xec]')) {
        el.remove();
      }
    }
  }

  function runScan() {
    if (!Logic.isChatPath(location.pathname)) {
      unmountAll();
      return;
    }
    mountPanel();
    cleanupDetachedWidgets();

    const stats = Logic.createScanStats();
    const allShadowRoots = new Set();
    const { docs, crossOriginIframes } = Logic.collectAccessibleDocuments(document, window, panelHost);
    stats.rootsScanned = docs.length;
    stats.sameOriginIframes = Math.max(0, docs.length - 1);
    stats.crossOriginIframes = crossOriginIframes;

    const areaHints = [];
    for (const entry of docs) {
      const { doc: targetDoc, win: targetWin, iframeEl } = entry;
      bindDocumentEvents(targetDoc);
      if (iframeEl && !observedIframes.has(iframeEl)) {
        observedIframes.add(iframeEl);
        iframeEl.addEventListener('load', () => scheduleScan(120));
      }

      // 发现并监听该文档下所有 open shadow root，保证 shadow 内动态到达的消息能实时扫描
      const openShadows = Logic.collectOpenShadowRoots(targetDoc, panelHost);
      for (const sr of openShadows) {
        allShadowRoots.add(sr);
        ensureObserveMutationTarget(sr);
      }

      const convContext = Logic.findActiveConversationContext(targetDoc, targetWin, panelHost, {
        shadowRootsSet: allShadowRoots
      });
      if (convContext.composerEl) stats.hasComposer = true;
      if (convContext.areaHint) areaHints.push(convContext.areaHint);

      const voiceContainers = scanVoiceMessages(targetDoc, targetWin, convContext, stats);
      scanTextMessages(targetDoc, targetWin, convContext, voiceContainers, stats);
    }

    stats.shadowRootsEntered = allShadowRoots.size;
    stats.areaHint = areaHints[0] || '未定位';
    updateScanDiagnosticsUI(stats);
  }

  function scheduleScan(delay = 180) {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      runScan();
    }, delay);
  }

  function onRouteMaybeChanged() {
    if (location.pathname !== lastPathname) {
      lastPathname = location.pathname;
      scheduleScan(80);
    }
  }

  function hookSpaNavigation() {
    const origPush = history.pushState;
    const origReplace = history.replaceState;
    history.pushState = function (...args) {
      const ret = origPush.apply(this, args);
      onRouteMaybeChanged();
      return ret;
    };
    history.replaceState = function (...args) {
      const ret = origReplace.apply(this, args);
      onRouteMaybeChanged();
      return ret;
    };
    window.addEventListener('popstate', onRouteMaybeChanged);
  }

  // 顶层文档的 focusin / scroll 统一通过 bindDocumentEvents(document) 注册（兼容 shadow DOM 与同源 iframe）

  // 监听来自 background 的消息（如点击工具栏图标切换面板）
  if (chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'xec:togglePanel' && Logic.isChatPath(location.pathname)) {
        mountPanel();
        const panel = $('xec-panel');
        if (panel) {
          panel.hidden = !panel.hidden;
          $('xec-launcher')?.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
        }
      }
    });
  }

  // 监听设置与本机收藏变更（保存 Key、切换引擎或增删收藏后即时生效）
  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.settings) {
        const prevLangKey = `${getNativeLang()}|${getLearningLang()}`;
        settings = Logic.normalizeSettings(changes.settings.newValue);
        const nextLangKey = `${getNativeLang()}|${getLearningLang()}`;
        Translator.clearTranslationCache();
        grammarCache.clear();
        lookupCache.clear();
        if (prevLangKey !== nextLangKey) {
          for (const [, entry] of [...textWidgets.entries()]) {
            entry?.widgetHost?.remove();
          }
          textWidgets.clear();
          applyPanelI18n();
          renderPanelSavedList();
        }
        for (const ref of [...mountedLearningWidgets]) {
          if (!ref.host?.isConnected) {
            mountedLearningWidgets.delete(ref);
            continue;
          }
          ref.refreshGrammarIfOpen();
        }
        // 即时刷新所有已挂载语音消息的「未配置转写 Key / 就绪」状态
        for (const [ownerEl, entry] of [...voiceWidgets.entries()]) {
          if (!ownerEl?.isConnected || !entry?.widgetHost?.isConnected) {
            entry?.widgetHost?.remove();
            voiceWidgets.delete(ownerEl);
            continue;
          }
          entry.refreshKeyState();
        }
        scheduleScan(50);
      }
      if (area === 'local' && changes.savedItems) {
        savedItems = Array.isArray(changes.savedItems.newValue) ? changes.savedItems.newValue : [];
        syncAllSavedUI();
      }
    });
  }

  async function init() {
    try {
      const stored = await chrome.storage.local.get('settings');
      settings = Logic.normalizeSettings(stored?.settings);
    } catch {
      settings = Logic.normalizeSettings({});
    }

    try {
      const storedSaved = await chrome.storage.local.get('savedItems');
      savedItems = Array.isArray(storedSaved?.savedItems) ? storedSaved.savedItems : [];
    } catch {
      savedItems = [];
    }

    domObserver = new MutationObserver(() => {
      onRouteMaybeChanged();
      if (Logic.isChatPath(location.pathname)) {
        scheduleScan(160);
      }
    });
    bindDocumentEvents(document);
    hookSpaNavigation();
    runScan();

    periodicTimer = setInterval(() => {
      onRouteMaybeChanged();
      if (Logic.isChatPath(location.pathname)) {
        runScan();
      }
    }, 2000);
  }

  // 暴露少量只读测试钩子，便于本地夹具自动化测试立即触发扫描（不影响正常使用）
  window.__XEC_TEST_HOOKS__ = {
    scanNow: runScan,
    getSettings: () => ({ ...settings }),
    getSavedItems: () => [...savedItems],
    getLastScanStats: () => ({
      ...lastScanStats,
      excludedReasons: { ...(lastScanStats?.excludedReasons || {}) }
    }),
    getConversationContext: () => Logic.findActiveConversationContext(document, window, panelHost),
    prepareAudioForDeepSeek
  };

  init();
})();
