import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'marketing');
const FRAMES_DIR = path.join(OUT_DIR, '_frames');
const XHS_DIR = path.join(OUT_DIR, 'xhs-cards');
const X_LOGO_PATH = path.join(OUT_DIR, 'assets/x-logo.png');
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(FRAMES_DIR, { recursive: true });
fs.mkdirSync(XHS_DIR, { recursive: true });

const xLogoBase64 = fs.readFileSync(X_LOGO_PATH).toString('base64');
const X_LOGO_DATA_URI = `data:image/png;base64,${xLogoBase64}`;

const X_ICON_HTML = `<span class="x-icon-box"><img src="${X_LOGO_DATA_URI}" alt="X" /></span>`;
const X_ICON_SM = `<span class="x-icon-sm"><img src="${X_LOGO_DATA_URI}" alt="X" /></span>`;

const SCENES = [
  {
    id: '01-hook',
    xhsId: '01-cover',
    pageTag: '01 / 06',
    badge: '译聊 X · FluentX',
    title: '在 X 上和外国朋友聊天',
    highlight: '看不懂英文？听不懂语音？',
    sub: '把每一次 X 私信，变成你的沉浸式外语实战课',
    visual: `
      <div class="mock-win">
        <div class="mock-top"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>${X_ICON_SM}<span class="mock-url">x.com/i/chat</span></div>
        <div class="chat-body">
          <div class="bubble peer">
            <div>Lol its like any other site babe just way more personal 😅</div>
            <div class="q-badge">❓ 俚语省略句看不懂？</div>
          </div>
          <div class="bubble peer voice-row">
            <div class="play-btn">▶</div>
            <div class="bars"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
            <div class="dur">0:05</div>
            <div class="q-badge">❓ 英语语音听不清？</div>
          </div>
          <div class="bubble self">想用自然口语回复，但怕语法怪怪的…</div>
        </div>
      </div>`
  },
  {
    id: '02-translate-lookup',
    xhsId: '02-translate-lookup',
    pageTag: '02 / 06',
    badge: '亮点 01 · 原文优先 + 划词即查',
    title: '默认先看原文，点小眼睛才出译文',
    highlight: '遇到生词，划词秒出音标和释义',
    sub: '不用复制切窗口问 AI，边聊边记住地道表达',
    visual: `
      <div class="mock-win">
        <div class="mock-top"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>${X_ICON_SM}<span class="mock-url">x.com/i/chat · FluentX</span></div>
        <div class="chat-body">
          <div class="bubble peer">
            <div>Lol its like any other site babe just way more <mark>personal</mark></div>
            <div class="btn-row">
              <span class="pill active">👁 译文</span>
              <span class="pill">🔊 朗读</span>
              <span class="pill">解析</span>
              <span class="pill">收藏</span>
            </div>
            <div class="trans-box">哈哈，其实跟别的网站差不多啦，只是更私人化、更有个人感。</div>
          </div>
          <div class="lookup-pop">
            <div class="lp-head"><strong>personal</strong> <span class="ipa">/ˈpɜːrsənl/ · adj.</span> <span class="lp-save">已收藏 #生词</span></div>
            <div class="lp-mean">私人的；更贴近个人的</div>
            <div class="lp-note">语境：这里指内容更私人化、更有拉近距离的感觉</div>
          </div>
        </div>
      </div>`
  },
  {
    id: '03-grammar-qa',
    xhsId: '03-grammar-qa',
    pageTag: '03 / 06',
    badge: '亮点 02 · 语法解析 + 内联追问',
    title: '点「解析」秒拆句型与常见表达',
    highlight: '有疑问？就在卡片里直接追问 AI',
    sub: '多轮上下文问答，无需离开聊天页面',
    visual: `
      <div class="mock-win">
        <div class="mock-top"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>${X_ICON_SM}<span class="mock-url">语法解析 · 内联追问</span></div>
        <div class="chat-body">
          <div class="grammar-card">
            <div class="g-title">语法结构</div>
            <div class="g-text">口语省略句：way 修饰比较级 more personal，加强语气。</div>
            <div class="g-title" style="margin-top:12px;">常见表达</div>
            <div class="expr"><span><strong>way more</strong> · 远远更……（口语高频）</span><span class="tag-chip">#常见表达</span></div>
            <div class="qa-box">
              <div class="qa-u">问：way more 和 much more 有啥区别？</div>
              <div class="qa-a">答：way more 更口语化、情绪更强，聊天常用，比如 This is way more fun!</div>
              <div class="qa-bar"><span>继续追问这个语法点…</span><span class="qa-btn">提问</span></div>
            </div>
          </div>
        </div>
      </div>`
  },
  {
    id: '04-voice-tts',
    xhsId: '04-voice-tts',
    pageTag: '04 / 06',
    badge: '亮点 03 · 单条语音转写 + 自然发音',
    title: '对方发来英语语音，一键转成文字',
    highlight: '真人感美式神经网络发音，超好听',
    sub: '只抓当前单条语音，绝不整页录屏，安全省心',
    visual: `
      <div class="mock-win">
        <div class="mock-top"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>${X_ICON_SM}<span class="mock-url">语音转写 · 自然朗读</span></div>
        <div class="chat-body">
          <div class="bubble peer voice-row">
            <div class="play-btn">▶</div>
            <div class="bars"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
            <div class="dur">0:05</div>
          </div>
          <div class="voice-card">
            <div class="vc-top"><span class="pill active">转写完成 · 单条语音</span><span class="tts-tag">🔊 DeepSeek Stella / Edge 自然人声</span></div>
            <div class="vc-en">Hey! Are you free to grab coffee sometime this weekend?</div>
            <div class="btn-row" style="margin-top:10px;">
              <span class="pill active">👁 译文</span>
              <span class="pill">🔊 朗读</span>
              <span class="pill">解析</span>
              <span class="pill">收藏</span>
            </div>
            <div class="trans-box">嘿！这周末有空一起喝杯咖啡吗？</div>
          </div>
        </div>
      </div>`
  },
  {
    id: '05-reply-tags',
    xhsId: '05-reply-tags',
    pageTag: '05 / 06',
    badge: '亮点 04 · 回复互译 + #标签 收藏',
    title: '输入母语一键翻成地道回复',
    highlight: '试听后填入输入框，绝不自动发送',
    sub: '面板自由拖动不挡聊天，#标签 归类查找超快',
    visual: `
      <div class="mock-win">
        <div class="mock-top"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>${X_ICON_SM}<span class="mock-url">译聊 X · FluentX 悬浮面板</span></div>
        <div class="panel-grid">
          <div class="mini-panel">
            <div class="mp-title">回复互译</div>
            <div class="mp-in">周末随时有空，你想去哪家？</div>
            <div class="mp-out">I'm free anytime this weekend! Any spot you have in mind?</div>
            <div class="btn-row"><span class="pill">🔊 试听朗读</span><span class="pill active">填入 X 输入框</span></div>
          </div>
          <div class="mini-panel">
            <div class="mp-title">收藏列表 · #标签 归类</div>
            <div class="tag-row"><span class="t active">全部</span><span class="t">#口语</span><span class="t">#生词</span><span class="t">#句型</span></div>
            <div class="saved-row"><strong>way more</strong> <span class="tag-chip">#口语</span><br/><small>远远更……（加强比较级）</small></div>
            <div class="saved-row"><strong>personal</strong> <span class="tag-chip">#生词</span><br/><small>私人的；更贴近个人的</small></div>
          </div>
        </div>
      </div>`
  },
  {
    id: '06-cta',
    xhsId: '06-multilang-cta',
    pageTag: '06 / 06',
    badge: '译聊 X · FluentX v0.6.0',
    title: '覆盖东亚 & 东南亚 7 大主流语言',
    highlight: 'Google Chrome & Microsoft Edge 通用',
    sub: '自带 API Key · 密钥与收藏仅存本机 · 开启你的 X 跨语言聊学之旅',
    visual: `
      <div class="cta-card">
        <div class="cta-brand-row">${X_ICON_HTML}<div><div class="cta-brand-name">译聊 X · FluentX</div><div class="cta-brand-sub">Chrome &amp; Edge 跨语言聊学插件</div></div></div>
        <div class="lang-grid">
          <span class="lang-pill">🇨🇳 简体中文</span>
          <span class="lang-pill">🇺🇸 English</span>
          <span class="lang-pill">🇯🇵 日本語</span>
          <span class="lang-pill">🇰🇷 한국어</span>
          <span class="lang-pill">🇹🇭 ภาษาไทย</span>
          <span class="lang-pill">🇻🇳 Tiếng Việt</span>
          <span class="lang-pill">🇮🇩 Bahasa Indonesia</span>
        </div>
        <div class="browser-row">
          <div class="b-card">🌐 Google Chrome<br/><small>Manifest V3 扩展</small></div>
          <div class="b-card">🔷 Microsoft Edge<br/><small>兼容微软自然人声</small></div>
          <div class="b-card">🔒 隐私安全<br/><small>密钥与收藏仅存本机</small></div>
        </div>
        <div class="cta-btn">立即获取 · 译聊 X · FluentX</div>
      </div>`
  }
];

const SHARED_STYLES = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Noto Sans", "Segoe UI", sans-serif;
    background: radial-gradient(circle at 18% 18%, #123160 0%, #071121 52%, #030712 100%);
    color: #f8fafc;
  }
  .x-icon-box {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 68px;
    height: 68px;
    border-radius: 18px;
    overflow: hidden;
    background: #000000;
    border: 1.5px solid rgba(255, 255, 255, 0.22);
    box-shadow: 0 10px 28px rgba(29, 155, 240, 0.35);
    flex-shrink: 0;
  }
  .x-icon-box img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.18);
  }
  .x-icon-sm {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: 7px;
    overflow: hidden;
    background: #000;
    margin-left: 8px;
    flex-shrink: 0;
  }
  .x-icon-sm img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.18);
  }
  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 24px;
  }
  .badge {
    display: inline-block;
    padding: 9px 20px;
    border-radius: 999px;
    background: rgba(29, 155, 240, 0.18);
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #7dd3fc;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .highlight {
    font-weight: 800;
    background: linear-gradient(90deg, #38bdf8, #818cf8);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .mock-win {
    background: #ffffff;
    color: #0f172a;
    border-radius: 26px;
    box-shadow: 0 30px 84px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .mock-top {
    height: 52px;
    background: #f1f5f9;
    border-bottom: 1px solid #e2e8f0;
    display: flex;
    align-items: center;
    padding: 0 20px;
    gap: 9px;
  }
  .dot { width: 13px; height: 13px; border-radius: 50%; }
  .dot.r { background: #ef4444; }
  .dot.y { background: #f59e0b; }
  .dot.g { background: #22c55e; }
  .mock-url { margin-left: 6px; font-size: 18px; color: #475569; font-weight: 700; }
  .chat-body { padding: 30px; display: flex; flex-direction: column; gap: 20px; }
  .bubble { padding: 18px 22px; border-radius: 20px; font-size: 23px; line-height: 1.48; max-width: 90%; }
  .bubble.peer { background: #eff3f4; color: #0f1419; align-self: flex-start; }
  .bubble.self { background: #1d9bf0; color: #ffffff; align-self: flex-end; }
  .q-badge {
    display: inline-block; margin-top: 10px; padding: 6px 14px; border-radius: 10px;
    background: #fef2f2; border: 1px solid #fecaca; color: #dc2626; font-size: 18px; font-weight: 700;
  }
  .voice-row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .play-btn {
    width: 46px; height: 46px; border-radius: 50%; background: #1d9bf0; color: #fff;
    display: flex; align-items: center; justify-content: center; font-size: 19px; flex-shrink: 0;
  }
  .bars { display: flex; align-items: center; gap: 5px; height: 32px; }
  .bars span { width: 5px; border-radius: 3px; background: #475569; height: 14px; }
  .bars span:nth-child(2n) { height: 26px; }
  .bars span:nth-child(3n) { height: 18px; }
  .bars span:nth-child(5n) { height: 32px; }
  .dur { font-size: 19px; font-weight: 700; color: #475569; }
  mark { background: #bae6fd; color: #0c4a6e; padding: 2px 6px; border-radius: 6px; }
  .btn-row { display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
  .pill {
    padding: 6px 15px; border-radius: 999px; border: 1px solid rgba(29, 155, 240, 0.35);
    background: rgba(29, 155, 240, 0.1); color: #0369a1; font-size: 18px; font-weight: 700;
  }
  .pill.active { background: #1d9bf0; color: #fff; border-color: #1d9bf0; }
  .trans-box {
    margin-top: 12px; padding: 13px 16px; border-radius: 12px; background: #ffffff;
    border-left: 5px solid #1d9bf0; font-size: 21px; color: #1e293b;
  }
  .lookup-pop {
    align-self: flex-end; width: 540px; max-width: 100%; background: #ffffff;
    border: 2px solid #38bdf8; border-radius: 18px; padding: 18px 22px;
    box-shadow: 0 16px 36px rgba(15, 23, 42, 0.15);
  }
  .lp-head { display: flex; align-items: center; gap: 10px; font-size: 23px; margin-bottom: 8px; flex-wrap: wrap; }
  .ipa { font-size: 18px; color: #64748b; }
  .lp-save { margin-left: auto; font-size: 16px; padding: 4px 11px; border-radius: 999px; background: #1d9bf0; color: #fff; font-weight: 700; }
  .lp-mean { font-size: 22px; font-weight: 700; color: #0f172a; margin-bottom: 6px; }
  .lp-note { font-size: 18px; color: #475569; }
  .grammar-card {
    background: #f8fafc; border: 1px solid #e2e8f0; border-left: 6px solid #0ea5e9;
    border-radius: 18px; padding: 22px 24px;
  }
  .g-title { font-size: 19px; font-weight: 800; color: #0369a1; margin-bottom: 6px; }
  .g-text { font-size: 21px; color: #1e293b; line-height: 1.5; }
  .expr {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    background: #fff; border: 1px solid #cbd5e1; border-radius: 12px;
    padding: 11px 15px; font-size: 20px; margin-top: 6px;
  }
  .tag-chip { font-size: 16px; padding: 3px 10px; border-radius: 999px; background: #e0f2fe; color: #0369a1; font-weight: 700; flex-shrink: 0; }
  .qa-box { margin-top: 16px; padding-top: 14px; border-top: 2px dashed #bae6fd; display: flex; flex-direction: column; gap: 10px; }
  .qa-u { align-self: flex-end; background: rgba(29, 155, 240, 0.14); color: #0c4a6e; padding: 10px 15px; border-radius: 12px; font-size: 19px; font-weight: 600; }
  .qa-a { background: #ffffff; border: 1px solid #cbd5e1; color: #0f172a; padding: 11px 15px; border-radius: 12px; font-size: 19px; line-height: 1.5; }
  .qa-bar { display: flex; align-items: center; justify-content: space-between; background: #fff; border: 1px solid #94a3b8; border-radius: 12px; padding: 9px 15px; font-size: 18px; color: #94a3b8; }
  .qa-btn { background: #1d9bf0; color: #fff; padding: 5px 15px; border-radius: 8px; font-weight: 700; }
  .voice-card { background: #f0f9ff; border: 2px solid #bae6fd; border-radius: 18px; padding: 22px 24px; }
  .vc-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
  .tts-tag { font-size: 17px; font-weight: 700; color: #0369a1; }
  .vc-en { font-size: 25px; font-weight: 700; color: #0f172a; line-height: 1.4; }
  .panel-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; padding: 26px; }
  .mini-panel { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 18px; padding: 18px; display: flex; flex-direction: column; gap: 11px; }
  .mp-title { font-size: 21px; font-weight: 800; color: #0f172a; }
  .mp-in { background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 12px; font-size: 19px; color: #334155; }
  .mp-out { background: #e0f2fe; border-radius: 12px; padding: 12px; font-size: 19px; font-weight: 700; color: #0c4a6e; }
  .tag-row { display: flex; gap: 8px; flex-wrap: wrap; }
  .t { font-size: 16px; padding: 5px 11px; border-radius: 999px; background: #fff; border: 1px solid #cbd5e1; color: #334155; font-weight: 600; }
  .t.active { background: #1d9bf0; color: #fff; border-color: #1d9bf0; }
  .saved-row { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 11px 13px; font-size: 19px; line-height: 1.45; }
  .saved-row small { color: #64748b; font-size: 16px; }
  .cta-card {
    background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(56, 189, 248, 0.35);
    border-radius: 28px; padding: 38px 36px; display: flex; flex-direction: column;
    gap: 26px; align-items: center; box-shadow: 0 30px 90px rgba(0, 0, 0, 0.45);
  }
  .cta-brand-row { display: flex; align-items: center; gap: 18px; }
  .cta-brand-name { font-size: 34px; font-weight: 900; color: #fff; }
  .cta-brand-sub { font-size: 18px; color: #7dd3fc; font-weight: 600; margin-top: 2px; }
  .lang-grid { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
  .lang-pill {
    padding: 10px 20px; border-radius: 999px; background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(148, 163, 184, 0.35); font-size: 22px; font-weight: 700; color: #f1f5f9;
  }
  .browser-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; width: 100%; }
  .b-card {
    background: rgba(29, 155, 240, 0.14); border: 1px solid rgba(56, 189, 248, 0.4);
    border-radius: 18px; padding: 20px 14px; text-align: center;
    font-size: 21px; font-weight: 800; color: #fff; line-height: 1.45;
  }
  .b-card small { font-size: 16px; font-weight: 500; color: #bae6fd; }
  .cta-btn {
    padding: 16px 42px; border-radius: 999px; background: linear-gradient(90deg, #1d9bf0, #6366f1);
    color: #ffffff; font-size: 26px; font-weight: 800; box-shadow: 0 14px 36px rgba(29, 155, 240, 0.45);
  }
`;

function buildLandscapeHtml(scene) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  ${SHARED_STYLES}
  body {
    width: 1920px; height: 1080px;
    display: flex; align-items: center; justify-content: space-between;
    padding: 80px 100px; gap: 68px;
  }
  .left { width: 740px; flex-shrink: 0; }
  h1 { font-size: 54px; line-height: 1.24; font-weight: 800; color: #ffffff; margin-bottom: 16px; }
  .highlight { font-size: 44px; line-height: 1.3; margin-bottom: 24px; }
  .sub { font-size: 27px; line-height: 1.55; color: #cbd5e1; }
  .right { flex: 1; display: flex; justify-content: center; align-items: center; }
  .mock-win, .cta-card { width: 900px; }
</style>
</head>
<body>
  <div class="left">
    <div class="brand-lockup">${X_ICON_HTML}<span class="badge">${scene.badge}</span></div>
    <h1>${scene.title}</h1>
    <div class="highlight">${scene.highlight}</div>
    <div class="sub">${scene.sub}</div>
  </div>
  <div class="right">${scene.visual}</div>
</body>
</html>`;
}

function buildXhsVerticalHtml(scene) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  ${SHARED_STYLES}
  body {
    width: 1080px; height: 1440px;
    display: flex; flex-direction: column; justify-content: space-between;
    padding: 64px 60px 56px;
  }
  .top-bar {
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 28px;
  }
  .top-left { display: flex; align-items: center; gap: 16px; }
  .page-num {
    font-size: 22px; font-weight: 800; color: #94a3b8;
    padding: 8px 18px; border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.55);
  }
  .hero { margin-bottom: 34px; }
  h1 { font-size: 54px; line-height: 1.22; font-weight: 900; color: #ffffff; margin-bottom: 14px; }
  .highlight { font-size: 46px; line-height: 1.28; margin-bottom: 18px; }
  .sub { font-size: 27px; line-height: 1.5; color: #cbd5e1; }
  .stage {
    flex: 1;
    display: flex; align-items: center; justify-content: center;
  }
  .mock-win, .cta-card { width: 960px; }
  .panel-grid { grid-template-columns: 1fr; gap: 16px; padding: 24px; }
  .footer {
    margin-top: 28px;
    display: flex; align-items: center; justify-content: space-between;
    font-size: 21px; color: #94a3b8; font-weight: 600;
    border-top: 1px solid rgba(148, 163, 184, 0.2);
    padding-top: 20px;
  }
  .footer strong { color: #e2e8f0; }
</style>
</head>
<body>
  <div>
    <div class="top-bar">
      <div class="top-left">${X_ICON_HTML}<span class="badge">${scene.badge}</span></div>
      <div class="page-num">${scene.pageTag}</div>
    </div>
    <div class="hero">
      <h1>${scene.title}</h1>
      <div class="highlight">${scene.highlight}</div>
      <div class="sub">${scene.sub}</div>
    </div>
  </div>
  <div class="stage">${scene.visual}</div>
  <div class="footer">
    <span><strong>译聊 X · FluentX</strong> · Chrome &amp; Edge 通用</span>
    <span>左滑看更多功能 →</span>
  </div>
</body>
</html>`;
}

function generateAmbientBgmWav(filePath, durationSec = 34, sampleRate = 44100) {
  const total = durationSec * sampleRate;
  const buf = new ArrayBuffer(44 + total * 2);
  const view = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); view.setUint32(4, 36 + total * 2, true); ws(8, 'WAVE');
  ws(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  ws(36, 'data'); view.setUint32(40, total * 2, true);

  const chords = [
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [220.0, 261.63, 329.63, 392.0]
  ];

  let off = 44;
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const chord = chords[Math.floor(t / 3) % chords.length];
    const barPos = t % 3;
    const env = Math.min(1, barPos / 0.25) * Math.min(1, (3 - barPos) / 0.35);
    const masterFade = Math.min(1, t / 1.2) * Math.min(1, (durationSec - t) / 1.8);

    let sample = 0;
    for (let k = 0; k < chord.length; k++) {
      sample += Math.sin(2 * Math.PI * chord[k] * t) * (k === 0 ? 0.14 : 0.08);
    }
    const beatPos = t % 0.75;
    const arpFreq = chord[Math.floor(t / 0.75) % chord.length] * 2;
    sample += Math.sin(2 * Math.PI * arpFreq * t) * 0.07 * Math.exp(-beatPos * 4.5);

    const val = Math.max(-0.9, Math.min(0.9, sample * env * masterFade));
    view.setInt16(off, Math.round(val * 32767), true);
    off += 2;
  }
  fs.writeFileSync(filePath, Buffer.from(buf));
}

async function waitForDevToolsPort(proc, stderrChunks) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const m = stderrChunks.join('').match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
    if (m) return m[1];
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('等待 Chrome DevTools 超时');
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

async function main() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const idx = Number(u.searchParams.get('i') || '0');
    const mode = u.searchParams.get('mode') || '16x9';
    const scene = SCENES[idx] || SCENES[0];
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(mode === 'xhs' ? buildXhsVerticalHtml(scene) : buildLandscapeHtml(scene));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  const tempProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'fluentx-media-'));
  const stderrChunks = [];
  const chrome = spawn(
    CHROME_BIN,
    ['--headless=new', '--no-first-run', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${tempProfile}`, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  chrome.stderr.on('data', (d) => stderrChunks.push(d.toString()));

  let cdp = null;
  try {
    const ws = await waitForDevToolsPort(chrome, stderrChunks);
    const debugPort = new URL(ws).port;
    const targetRes = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' });
    const target = await targetRes.json();
    cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');

    // 1. 渲染 6 张 1920x1080 视频帧（含 X 图标）
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    const pngPaths = [];
    for (let i = 0; i < SCENES.length; i++) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?mode=16x9&i=${i}` });
      await new Promise((r) => setTimeout(r, 320));
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const p = path.join(FRAMES_DIR, `${SCENES[i].id}.png`);
      fs.writeFileSync(p, Buffer.from(data, 'base64'));
      pngPaths.push(p);
      console.log(`Rendered 16x9 ${i + 1}/6: ${SCENES[i].id}.png`);
    }

    // 2. 渲染 6 张 1080x1440 (3:4) 小红书分页图（含 X 图标）
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1440, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < SCENES.length; i++) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?mode=xhs&i=${i}` });
      await new Promise((r) => setTimeout(r, 320));
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const p = path.join(XHS_DIR, `${SCENES[i].xhsId}.png`);
      fs.writeFileSync(p, Buffer.from(data, 'base64'));
      console.log(`Rendered XHS 3:4 ${i + 1}/6: ${SCENES[i].xhsId}.png`);
    }

    // 3. 合成带 X 图标的 1080p MP4 宣传视频
    const bgmPath = path.join(FRAMES_DIR, 'bgm.wav');
    generateAmbientBgmWav(bgmPath, 34);

    const outMp4 = path.join(OUT_DIR, 'fluentx-promo-16x9.mp4');
    const args = ['-y'];
    for (const p of pngPaths) args.push('-loop', '1', '-t', '6', '-i', p);
    args.push('-i', bgmPath);

    const fc = [
      `[0:v]scale=2048:1152,zoompan=z='min(zoom+0.0005,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=180:s=1920x1080:fps=30,format=yuv420p,setsar=1[v0]`,
      `[1:v]scale=2048:1152,zoompan=z='min(zoom+0.0005,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=180:s=1920x1080:fps=30,format=yuv420p,setsar=1[v1]`,
      `[2:v]scale=2048:1152,zoompan=z='min(zoom+0.0005,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=180:s=1920x1080:fps=30,format=yuv420p,setsar=1[v2]`,
      `[3:v]scale=2048:1152,zoompan=z='min(zoom+0.0005,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=180:s=1920x1080:fps=30,format=yuv420p,setsar=1[v3]`,
      `[4:v]scale=2048:1152,zoompan=z='min(zoom+0.0005,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=180:s=1920x1080:fps=30,format=yuv420p,setsar=1[v4]`,
      `[5:v]scale=2048:1152,zoompan=z='min(zoom+0.0005,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=180:s=1920x1080:fps=30,format=yuv420p,setsar=1[v5]`,
      `[v0][v1]xfade=transition=fade:duration=0.5:offset=5.5[x01]`,
      `[x01][v2]xfade=transition=fade:duration=0.5:offset=11.0[x02]`,
      `[x02][v3]xfade=transition=fade:duration=0.5:offset=16.5[x03]`,
      `[x03][v4]xfade=transition=fade:duration=0.5:offset=22.0[x04]`,
      `[x04][v5]xfade=transition=fade:duration=0.5:offset=27.5[vout]`
    ].join(';');

    args.push(
      '-filter_complex', fc,
      '-map', '[vout]',
      '-map', '6:a',
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      '-movflags', '+faststart',
      outMp4
    );

    execFileSync('/opt/homebrew/bin/ffmpeg', args, { stdio: 'inherit' });
    console.log(`SUCCESS video + 6 XHS cards generated!`);
  } finally {
    cdp?.close();
    if (chrome.exitCode === null) chrome.kill('SIGTERM');
    server.close();
    try { fs.rmSync(tempProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FAIL media build:', err);
  process.exit(1);
});
