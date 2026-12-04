/**
 * X English Companion - 页面主世界（MAIN world）媒体钩子（v0.4.0）
 *
 * 为什么需要：X 新版私信的语音条常常不把 <audio> 放进 DOM（用 new Audio()、复用播放器、
 * 解密后的 blob:、MediaSource 分片或 Web Audio 播放），隔离世界的内容脚本在 DOM 里找不到音频源。
 * 本脚本在页面主世界里登记「被播放 / 被解码的那一段音频」，只在内容脚本按某一条语音请求时才交出字节。
 *
 * 边界：
 * - 不录制标签页、不用 tabCapture，不读麦克风。
 * - 只登记音频/视频类 Blob、MSE 分片和 decodeAudioData 的输入，单条上限 12 MiB，最多保留最近 40 条。
 * - 不向任何服务器发送数据；字节只通过 window.postMessage 交给本扩展的内容脚本。
 */
(() => {
  'use strict';

  if (window.__XEC_MEDIA_HOOKED__) return;
  try {
    Object.defineProperty(window, '__XEC_MEDIA_HOOKED__', { value: true });
  } catch {
    window.__XEC_MEDIA_HOOKED__ = true;
  }

  const MAX_BYTES = 12 * 1024 * 1024;
  const MIN_BYTES = 512;
  const MAX_ENTRIES = 40;
  const TAG = '__xec';

  // 同源 iframe 统一登记到顶层窗口，顶层负责回应内容脚本的请求
  let hostWin = window;
  try {
    if (window.top && window.top !== window && window.top.location.origin === window.location.origin) {
      hostWin = window.top;
    }
  } catch {
    hostWin = window;
  }

  const reg =
    hostWin.__XEC_MEDIA_REG__ ||
    (hostWin.__XEC_MEDIA_REG__ = {
      seq: 0,
      entries: [], // { id, t, kind, url, mime, size, duration, ref }
      blobByUrl: new Map(),
      msByUrl: new Map(),
      lastPlayed: null, // { el, restoreMuted }
      armMuteUntil: 0
    });

  const isTop = hostWin === window;

  function post(payload) {
    try {
      hostWin.postMessage({ [TAG]: true, ...payload }, window.location.origin);
    } catch {}
  }

  function isMediaLikeMime(type) {
    const t = String(type || '').toLowerCase();
    if (!t) return true; // 解密后的 Blob 常常没有 type
    if (t.startsWith('audio/') || t.startsWith('video/')) return true;
    if (t === 'application/octet-stream' || t === 'binary/octet-stream') return true;
    return false;
  }

  function looksLikeBlob(v) {
    return Boolean(v && typeof v === 'object' && typeof v.arrayBuffer === 'function' && typeof v.size === 'number');
  }

  function looksLikeMediaSource(v) {
    if (!v || typeof v !== 'object') return false;
    const ctorName = v.constructor && v.constructor.name;
    return ctorName === 'MediaSource' || ctorName === 'ManagedMediaSource';
  }

  function pushEntry(entry) {
    entry.id = `m${++reg.seq}`;
    entry.t = Date.now();
    reg.entries.push(entry);
    while (reg.entries.length > MAX_ENTRIES) {
      const old = reg.entries.shift();
      if (old && old.url) {
        reg.blobByUrl.delete(old.url);
      }
    }
    return entry;
  }

  function publicEntry(entry, eventType) {
    return {
      type: 'media-event',
      event: eventType,
      entry: {
        id: entry.id,
        t: entry.t,
        kind: entry.kind,
        url: entry.kind === 'http' ? entry.url : '',
        mime: entry.mime || '',
        size: entry.size || 0,
        duration: entry.duration || null
      }
    };
  }

  // ---- 1. URL.createObjectURL：登记音视频类 Blob 与 MediaSource ----
  const origCreateObjectURL = URL.createObjectURL;
  if (typeof origCreateObjectURL === 'function') {
    URL.createObjectURL = function (obj) {
      const url = origCreateObjectURL.apply(this, arguments);
      try {
        if (looksLikeBlob(obj)) {
          if (obj.size >= MIN_BYTES && obj.size <= MAX_BYTES && isMediaLikeMime(obj.type)) {
            reg.blobByUrl.set(url, { blob: obj, t: Date.now() });
            if (reg.blobByUrl.size > MAX_ENTRIES) {
              const firstKey = reg.blobByUrl.keys().next().value;
              reg.blobByUrl.delete(firstKey);
            }
          }
        } else if (looksLikeMediaSource(obj)) {
          let rec = obj.__xecRec;
          if (!rec) {
            rec = { chunks: [], size: 0, mime: '' };
            try {
              Object.defineProperty(obj, '__xecRec', { value: rec });
            } catch {}
          }
          reg.msByUrl.set(url, rec);
        }
      } catch {}
      return url;
    };
  }

  // ---- 2. MediaSource / SourceBuffer：收集 MSE 分片（仅音频或小体积） ----
  try {
    const MS = window.MediaSource || window.ManagedMediaSource;
    if (MS && MS.prototype && typeof MS.prototype.addSourceBuffer === 'function') {
      const origAdd = MS.prototype.addSourceBuffer;
      MS.prototype.addSourceBuffer = function (mime) {
        const sb = origAdd.apply(this, arguments);
        try {
          let rec = this.__xecRec;
          if (!rec) {
            rec = { chunks: [], size: 0, mime: '' };
            Object.defineProperty(this, '__xecRec', { value: rec });
          }
          if (!rec.mime || String(mime).startsWith('audio/')) rec.mime = String(mime || '');
          Object.defineProperty(sb, '__xecRec', { value: rec });
          Object.defineProperty(sb, '__xecMime', { value: String(mime || '') });
        } catch {}
        return sb;
      };
    }
    const SB = window.SourceBuffer;
    if (SB && SB.prototype && typeof SB.prototype.appendBuffer === 'function') {
      const origAppend = SB.prototype.appendBuffer;
      SB.prototype.appendBuffer = function (data) {
        try {
          const rec = this.__xecRec;
          const mime = String(this.__xecMime || '');
          // 视频轨不收（体积大且不是语音），只收音频轨或未知轨
          if (rec && !mime.startsWith('video/')) {
            const view =
              data instanceof ArrayBuffer
                ? new Uint8Array(data)
                : data && data.buffer
                  ? new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength)
                  : null;
            if (view && rec.size + view.byteLength <= MAX_BYTES) {
              rec.chunks.push(view.slice());
              rec.size += view.byteLength;
              if (!rec.mime) rec.mime = mime;
            }
          }
        } catch {}
        return origAppend.apply(this, arguments);
      };
    }
  } catch {}

  // ---- 3. HTMLMediaElement.play：登记真正开始播放的那段音频（含 detached new Audio()） ----
  function describeMediaElement(el) {
    const src = String(el.currentSrc || el.src || el.getAttribute?.('src') || '');
    let resolved = src;
    if (!resolved && typeof el.querySelector === 'function') {
      const s = el.querySelector('source[src]');
      if (s) resolved = s.src || s.getAttribute('src') || '';
    }
    if (!resolved) return null;
    const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
    if (reg.blobByUrl.has(resolved)) {
      const { blob } = reg.blobByUrl.get(resolved);
      return { kind: 'blob', url: resolved, mime: blob.type || '', size: blob.size, duration, ref: blob };
    }
    if (reg.msByUrl.has(resolved)) {
      const rec = reg.msByUrl.get(resolved);
      return { kind: 'mse', url: resolved, mime: rec.mime || '', size: rec.size, duration, ref: rec };
    }
    if (/^blob:/i.test(resolved)) {
      return { kind: 'blob-url', url: resolved, mime: '', size: 0, duration, ref: null };
    }
    if (/^data:audio\//i.test(resolved)) {
      return { kind: 'data', url: resolved, mime: resolved.slice(5, resolved.indexOf(';')), size: resolved.length, duration, ref: null };
    }
    if (/^https?:\/\//i.test(resolved)) {
      return { kind: 'http', url: resolved, mime: '', size: 0, duration, ref: null };
    }
    return null;
  }

  function onMediaPlay(el) {
    try {
      if (!el || el.__xecIgnore) return;
      // 大画面视频不是语音，不登记
      if (el.tagName === 'VIDEO' && el.isConnected) {
        const r = el.getBoundingClientRect();
        if (r.width > 160 && r.height > 120) return;
      }
      if (Date.now() < reg.armMuteUntil) {
        reg.lastPlayed = { el, restoreMuted: el.muted };
        try {
          el.muted = true;
        } catch {}
      } else {
        reg.lastPlayed = { el, restoreMuted: null };
      }
      const desc = describeMediaElement(el);
      if (!desc) return;
      const entry = pushEntry(desc);
      post(publicEntry(entry, 'play'));
    } catch {}
  }

  try {
    const HME = window.HTMLMediaElement;
    if (HME && HME.prototype && typeof HME.prototype.play === 'function') {
      const origPlay = HME.prototype.play;
      HME.prototype.play = function () {
        onMediaPlay(this);
        return origPlay.apply(this, arguments);
      };
    }
  } catch {}

  // autoplay 或页面内部直接触发的播放（不经过 play()）也兜一下
  try {
    window.addEventListener(
      'play',
      (ev) => {
        const el = ev.target;
        if (!el || (el.tagName !== 'AUDIO' && el.tagName !== 'VIDEO')) return;
        const last = reg.entries[reg.entries.length - 1];
        if (last && Date.now() - last.t < 300) return; // play() 钩子刚登记过
        onMediaPlay(el);
      },
      true
    );
  } catch {}

  // ---- 4. Web Audio：登记 decodeAudioData 与预解码 AudioBufferSourceNode.start ----
  try {
    const BAC = window.BaseAudioContext || window.AudioContext;
    if (BAC && BAC.prototype && typeof BAC.prototype.decodeAudioData === 'function') {
      const origDecode = BAC.prototype.decodeAudioData;
      BAC.prototype.decodeAudioData = function (buf) {
        try {
          if (!window.__XEC_SELF_DECODE__ && buf instanceof ArrayBuffer && buf.byteLength >= MIN_BYTES && buf.byteLength <= MAX_BYTES) {
            const copy = buf.slice(0); // 原 buffer 解码后会被 detach，先复制
            const entry = pushEntry({ kind: 'buffer', url: '', mime: '', size: copy.byteLength, duration: null, ref: copy });
            post(publicEntry(entry, 'decode'));
          }
        } catch {}
        return origDecode.apply(this, arguments);
      };
    }
    const ABSN = window.AudioBufferSourceNode;
    if (ABSN && ABSN.prototype && typeof ABSN.prototype.start === 'function') {
      const origStart = ABSN.prototype.start;
      ABSN.prototype.start = function () {
        try {
          const ab = this.buffer;
          if (ab && typeof ab.getChannelData === 'function' && ab.duration >= 0.3 && ab.duration <= 180) {
            const entry = pushEntry({
              kind: 'audiobuffer',
              url: '',
              mime: 'audio/wav',
              size: ab.length * 2,
              duration: ab.duration,
              ref: ab
            });
            post(publicEntry(entry, 'webaudio-start'));
          }
        } catch {}
        return origStart.apply(this, arguments);
      };
    }
  } catch {}

  function encodeAudioBufferToWav(ab) {
    const numCh = ab.numberOfChannels || 1;
    const len = ab.length || 0;
    const srcRate = ab.sampleRate || 16000;
    const mono = new Float32Array(len);
    for (let c = 0; c < numCh; c++) {
      const ch = ab.getChannelData(c);
      for (let i = 0; i < len; i++) mono[i] += ch[i] / numCh;
    }
    const dstRate = 16000;
    const ratio = srcRate / dstRate;
    const outLen = Math.max(1, Math.round(len / ratio));
    const buf = new ArrayBuffer(44 + outLen * 2);
    const view = new DataView(buf);
    const writeStr = (o, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + outLen * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, dstRate, true);
    view.setUint32(28, dstRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, outLen * 2, true);
    let off = 44;
    for (let i = 0; i < outLen; i++) {
      const idx = Math.min(len - 1, Math.floor(i * ratio));
      const v = Math.max(-1, Math.min(1, mono[idx] || 0));
      view.setInt16(off, v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff), true);
      off += 2;
    }
    return buf;
  }

  // ---- 5. 只有顶层回应内容脚本请求 ----
  if (!isTop) return;

  async function readEntryBytes(entry) {
    if (entry.kind === 'blob' && entry.ref) {
      return { buffer: await entry.ref.arrayBuffer(), mime: entry.ref.type || entry.mime || '' };
    }
    if (entry.kind === 'buffer' && entry.ref) {
      return { buffer: entry.ref.slice(0), mime: entry.mime || '' };
    }
    if (entry.kind === 'audiobuffer' && entry.ref) {
      return { buffer: encodeAudioBufferToWav(entry.ref), mime: 'audio/wav' };
    }
    if (entry.kind === 'mse' && entry.ref) {
      const rec = entry.ref;
      if (!rec.size) throw new Error('该条语音的分片尚未加载完成，请让它播放一两秒后再试。');
      const out = new Uint8Array(rec.size);
      let off = 0;
      for (const c of rec.chunks) {
        out.set(c, off);
        off += c.byteLength;
      }
      const mime = String(rec.mime || '').split(';')[0] || 'audio/mp4';
      return { buffer: out.buffer, mime };
    }
    if (entry.kind === 'blob-url' || entry.kind === 'data') {
      const res = await fetch(entry.url);
      const blob = await res.blob();
      return { buffer: await blob.arrayBuffer(), mime: blob.type || entry.mime || '' };
    }
    if (entry.kind === 'http') {
      const res = await fetch(entry.url, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      return { buffer: await blob.arrayBuffer(), mime: blob.type || '' };
    }
    throw new Error('未知的音频来源类型');
  }

  window.addEventListener('message', async (ev) => {
    const data = ev.data;
    if (ev.source !== window || !data || data[TAG] !== true) return;

    if (data.type === 'media-arm-mute') {
      reg.armMuteUntil = Date.now() + Math.max(0, Math.min(8000, Number(data.ms) || 0));
      return;
    }

    if (data.type === 'media-stop-last') {
      reg.armMuteUntil = 0;
      const last = reg.lastPlayed;
      if (last && last.el) {
        try {
          last.el.pause();
          last.el.currentTime = 0;
        } catch {}
        if (last.restoreMuted !== null) {
          try {
            last.el.muted = last.restoreMuted;
          } catch {}
        }
      }
      return;
    }

    if (data.type === 'media-get') {
      const reqId = data.reqId;
      const entry = reg.entries.find((e) => e.id === data.id);
      if (!entry) {
        post({ type: 'media-data', reqId, ok: false, error: '该条语音的音频登记已过期，请重新点播放后再转写。' });
        return;
      }
      try {
        const { buffer, mime } = await readEntryBytes(entry);
        try {
          hostWin.postMessage({ [TAG]: true, type: 'media-data', reqId, ok: true, buffer, mime, kind: entry.kind, duration: entry.duration }, window.location.origin, [buffer]);
        } catch {
          post({ type: 'media-data', reqId, ok: true, buffer, mime, kind: entry.kind, duration: entry.duration });
        }
      } catch (err) {
        post({
          type: 'media-data',
          reqId,
          ok: false,
          url: entry.kind === 'http' ? entry.url : '',
          error: String(err && err.message ? err.message : err)
        });
      }
    }
  });
})();
