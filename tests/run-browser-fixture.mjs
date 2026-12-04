import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function mimeTypeFor(filePath) {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
  if (filePath.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
  if (filePath.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = new URL(req.url, 'http://127.0.0.1').pathname;
      if (urlPath === '/i/chat/v060-multilang') {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-v060-multilang.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath === '/i/chat/v050-learning') {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-v050-learning.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath === '/i/chat/v040-media') {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-v040-media.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath === '/i/chat/v033-edge') {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-v033-edge.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath === '/i/chat/v033-shadow') {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-v033-shadow.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath === '/i/chat/v033-iframe') {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-v033-iframe.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath === '/i/chat-frame-inner') {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-v033-iframe-inner.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath.startsWith('/i/chat/')) {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-ichat-fallback.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath.startsWith('/messages') || urlPath === '/i/chat' || urlPath.startsWith('/chat')) {
        const html = fs.readFileSync(path.join(ROOT, 'tests/fixture-dm.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (urlPath === '/options-test' || urlPath === '/options-test-preserved') {
        const raw = fs.readFileSync(path.join(ROOT, 'extension/options/options.html'), 'utf8');
        const initialSettings =
          urlPath === '/options-test-preserved'
            ? {
                transcriptionProvider: 'deepgram',
                transcriptionKey: 'preserved-dg-key',
                grammarProvider: 'openai',
                grammarBaseUrl: 'https://api.openai.com/v1',
                grammarModel: 'gpt-4o-mini',
                grammarApiKey: 'preserved-oa-key'
              }
            : {};
        const injected = raw
          .replace('<script src="../core/i18n.js"></script>', '<script src="/extension/core/i18n.js"></script>')
          .replace(
          '<script src="options.js"></script>',
          `<script>
            window.__OPT_STORAGE__ = {
              settings: ${JSON.stringify(initialSettings)},
              savedItems: [
                { id: 'opt-item-1', text: 'grab coffee', note: '一起喝杯咖啡', kind: 'phrase', createdAt: 1700000000000 }
              ]
            };
            window.chrome = {
              storage: {
                local: {
                  async get(k) { return { [k]: window.__OPT_STORAGE__[k] }; },
                  async set(o) { Object.assign(window.__OPT_STORAGE__, o); }
                },
                onChanged: { addListener() {} }
              },
              permissions: { async request() { return true; } }
            };
          </script><script src="/extension/options/options.js"></script>`
        );
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(injected);
        return;
      }
      if (urlPath.startsWith('/extension/')) {
        const rel = urlPath.slice('/extension/'.length);
        const full = path.join(ROOT, 'extension', rel);
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          res.writeHead(200, { 'Content-Type': mimeTypeFor(full) });
          res.end(fs.readFileSync(full));
          return;
        }
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function waitForDevToolsPort(proc, stderrChunks) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const joined = stderrChunks.join('');
    const match = joined.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
    if (match) return match[1];
    if (proc.exitCode !== null) {
      throw new Error(`Chrome 提前退出 (code=${proc.exitCode}): ${joined}`);
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`等待 Chrome DevTools 超时: ${stderrChunks.join('')}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(
        `页面执行异常: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`
      );
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function run() {
  const { server, port } = await startStaticServer();
  const tempProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'xec-headless-profile-'));
  const stderrChunks = [];

  const chrome = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--remote-debugging-port=0',
      `--user-data-dir=${tempProfile}`,
      'about:blank'
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  chrome.stderr.on('data', (d) => stderrChunks.push(d.toString()));

  let cdp = null;
  try {
    const browserWsUrl = await waitForDevToolsPort(chrome, stderrChunks);
    const debugPort = new URL(browserWsUrl).port;

    // 打开一个新标签页指向本地模拟 X DM 夹具
    const targetRes = await fetch(
      `http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(`http://127.0.0.1:${port}/messages/1001`)}`,
      { method: 'PUT' }
    );
    const target = await targetRes.json();
    cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // 等待页面与内容脚本初始化
    await new Promise((r) => setTimeout(r, 450));

    // === 场景 1 & 2 & 3：初始扫描，仅对方英文消息挂载小眼睛与朗读，译文默认隐藏 ===
    const initial = await cdp.eval(`(() => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const hasWidget = (id) => Boolean(document.getElementById(id)?.querySelector(':scope > [data-xec="text-controls"]'));
      const w1 = document.getElementById('msg-incoming-1')?.querySelector(':scope > [data-xec="text-controls"]');
      const box1 = w1?.shadowRoot?.querySelector('[data-role="translation"]');
      const eye1 = w1?.shadowRoot?.querySelector('[data-action="toggle-translation"]');
      return {
        incoming1: hasWidget('msg-incoming-1'),
        incoming2: hasWidget('msg-incoming-2'),
        outgoingBlue: hasWidget('msg-outgoing-1'),
        outgoingGeom: hasWidget('msg-outgoing-geom'),
        incomingZh: hasWidget('msg-incoming-zh'),
        box1HiddenByDefault: box1?.hidden,
        eye1Expanded: eye1?.getAttribute('aria-expanded'),
        translatorCallsAtLoad: window.__MOCK_STATE__.translatorCalls.length
      };
    })()`);

    assert.equal(initial.incoming1, true, '对方带头像英文消息应挂载小眼睛控件');
    assert.equal(initial.incoming2, true, '对方连续无头像英文消息应挂载小眼睛控件');
    assert.equal(initial.outgoingBlue, false, '主人自己发的蓝底英文消息不应挂载图标');
    assert.equal(initial.outgoingGeom, false, '主人自己发的右对齐英文消息不应挂载图标');
    assert.equal(initial.incomingZh, false, '对方发来的中文消息不应挂载图标');
    assert.equal(initial.box1HiddenByDefault, true, '译文默认必须隐藏，不能自动展开');
    assert.equal(initial.eye1Expanded, 'false', '小眼睛默认 aria-expanded 必须为 false');
    assert.equal(initial.translatorCallsAtLoad, 0, '加载页面时严禁自动调用翻译');

    // === 场景 4：小眼睛点开显示下方中文译文，再点收起 ===
    const eyeToggle = await cdp.eval(`(async () => {
      const w1 = document.getElementById('msg-incoming-1').querySelector(':scope > [data-xec="text-controls"]');
      const eye = w1.shadowRoot.querySelector('[data-action="toggle-translation"]');
      const box = w1.shadowRoot.querySelector('[data-role="translation"]');
      eye.click();
      await new Promise((r) => setTimeout(r, 80));
      const openState = { hidden: box.hidden, text: box.textContent, expanded: eye.getAttribute('aria-expanded') };
      eye.click();
      await new Promise((r) => setTimeout(r, 40));
      const closedState = { hidden: box.hidden, expanded: eye.getAttribute('aria-expanded') };
      return { openState, closedState };
    })()`);

    assert.equal(eyeToggle.openState.hidden, false, '点击小眼睛后译文框应展开');
    assert.ok(eyeToggle.openState.text.includes('【中文译文】'), '展开后应显示中文译文');
    assert.equal(eyeToggle.openState.expanded, 'true', '展开后 aria-expanded 应为 true');
    assert.equal(eyeToggle.closedState.hidden, true, '再次点击小眼睛后译文应收起');
    assert.equal(eyeToggle.closedState.expanded, 'false', '收起后 aria-expanded 应为 false');

    // === 场景 5：点击英文旁朗读按钮（固定 1x、en-US） ===
    const speakCheck = await cdp.eval(`(() => {
      const w1 = document.getElementById('msg-incoming-1').querySelector(':scope > [data-xec="text-controls"]');
      w1.shadowRoot.querySelector('[data-action="speak"]').click();
      return window.__MOCK_STATE__.speechCalls.at(-1);
    })()`);
    assert.equal(speakCheck.lang, 'en-US', '朗读必须默认美式发音 en-US');
    assert.equal(speakCheck.rate, 1, '朗读必须默认 1 倍速');
    assert.ok(speakCheck.text.includes('grab coffee'), '应朗读该条英文消息正文');

    // === 场景 6 & 7 & 8：新消息到达、向上滚动加载历史消息、切换会话 ===
    const dynamicCheck = await cdp.eval(`(async () => {
      const list = document.getElementById('message-list');

      // 模拟新消息到达
      const newRow = document.createElement('div');
      newRow.className = 'dm-row incoming';
      newRow.dataset.testid = 'messageEntry';
      newRow.innerHTML = '<div class="bubble" data-xec-bubble="1"><div data-testid="tweetText" id="msg-new">Just landed at the airport!</div></div>';
      list.appendChild(newRow);

      // 模拟向上滚动加载历史消息（prepend 到顶部）
      const histRow = document.createElement('div');
      histRow.className = 'dm-row incoming';
      histRow.dataset.testid = 'messageEntry';
      histRow.innerHTML = '<div class="avatar" data-testid="DM_Conversation_Avatar"></div><div class="bubble" data-xec-bubble="1"><div data-testid="tweetText" id="msg-history">Good morning from San Francisco!</div></div>';
      list.prepend(histRow);

      await new Promise((r) => setTimeout(r, 260));
      const newAttached = Boolean(document.getElementById('msg-new')?.querySelector(':scope > [data-xec="text-controls"]'));
      const histAttached = Boolean(document.getElementById('msg-history')?.querySelector(':scope > [data-xec="text-controls"]'));

      // 模拟切换会话（pushState + 替换消息列表）
      history.pushState({}, '', '/messages/2002');
      list.innerHTML = \`
        <div class="dm-row incoming" data-testid="messageEntry">
          <div class="avatar" data-testid="DM_Conversation_Avatar"></div>
          <div class="bubble" data-xec-bubble="1"><div data-testid="tweetText" id="msg-conv2-in">Welcome to the new thread!</div></div>
        </div>
        <div class="dm-row outgoing" data-testid="messageEntry">
          <div class="bubble blue" data-xec-bubble="1"><div data-testid="tweetText" id="msg-conv2-out">Thanks, happy to chat here.</div></div>
        </div>
      \`;
      await new Promise((r) => setTimeout(r, 260));
      return {
        newAttached,
        histAttached,
        conv2In: Boolean(document.getElementById('msg-conv2-in')?.querySelector(':scope > [data-xec="text-controls"]')),
        conv2Out: Boolean(document.getElementById('msg-conv2-out')?.querySelector(':scope > [data-xec="text-controls"]'))
      };
    })()`);

    assert.equal(dynamicCheck.newAttached, true, '新到达的对方英文消息应自动挂小眼睛');
    assert.equal(dynamicCheck.histAttached, true, '向上滚动加载的历史英文消息应自动挂小眼睛');
    assert.equal(dynamicCheck.conv2In, true, '切换会话后新会话的对方英文消息应自动挂小眼睛');
    assert.equal(dynamicCheck.conv2Out, false, '切换会话后自己发的消息不应挂小眼睛');

    // === 场景 9 & 10：面板输入不自动翻、点「翻译」才翻、互译方向、试听、填入且绝不自动发送 ===
    const panelCheck = await cdp.eval(`(async () => {
      const root = document.getElementById('x-english-companion-root').shadowRoot;
      root.getElementById('xec-launcher').click();
      const input = root.getElementById('xec-input');
      const output = root.getElementById('xec-output');
      const translateBtn = root.getElementById('xec-translate-btn');
      const speakBtn = root.getElementById('xec-preview-speak-btn');
      const insertBtn = root.getElementById('xec-insert-btn');

      // 确认面板内无语速/口音切换
      const panelText = root.getElementById('xec-panel').textContent;
      const hasRateOrAccentUI = /(语速|倍速|口音|慢读|美式|英式)/.test(panelText);

      const callsBeforeTyping = window.__MOCK_STATE__.translatorCalls.length;
      input.value = '好的，我下午三点准时到';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 120));
      const callsAfterTyping = window.__MOCK_STATE__.translatorCalls.length;

      // 点「翻译」按钮 -> 中译英
      translateBtn.click();
      await new Promise((r) => setTimeout(r, 80));
      const zhToEnOut = output.textContent;
      const zhToEnCall = window.__MOCK_STATE__.translatorCalls.at(-1);

      // 试听朗读
      const speechBefore = window.__MOCK_STATE__.speechCalls.length;
      speakBtn.click();
      const previewSpeech = window.__MOCK_STATE__.speechCalls.length > speechBefore ? window.__MOCK_STATE__.speechCalls.at(-1) : null;

      // 填入 X 输入框（严禁发送）
      insertBtn.click();
      await new Promise((r) => setTimeout(r, 80));
      const composerText = document.querySelector('[data-testid="dmComposerTextInput"]').textContent.trim();

      // 互译：输入英文 -> 自动判断英译中
      input.value = 'Can we reschedule to Friday morning?';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      translateBtn.click();
      await new Promise((r) => setTimeout(r, 80));
      const enToZhOut = output.textContent;
      const enToZhCall = window.__MOCK_STATE__.translatorCalls.at(-1);

      // 手动切换中⇄英方向按钮检查
      root.getElementById('xec-swap-dir-btn').click();
      const activeModeAfterSwap = root.querySelector('[data-dir-mode].active')?.dataset?.dirMode;

      return {
        hasRateOrAccentUI,
        callsBeforeTyping,
        callsAfterTyping,
        zhToEnOut,
        zhToEnCall,
        previewSpeech,
        composerText,
        guards: window.__TEST_GUARDS__,
        enToZhOut,
        enToZhCall,
        activeModeAfterSwap
      };
    })()`);

    assert.equal(panelCheck.hasRateOrAccentUI, false, '界面不应出现语速或口音切换控件');
    assert.equal(panelCheck.callsAfterTyping, panelCheck.callsBeforeTyping, '输入文字时严禁边打边自动翻译');
    assert.equal(panelCheck.zhToEnCall.source, 'zh', '中文输入应自动判断 source=zh');
    assert.equal(panelCheck.zhToEnCall.target, 'en', '中文输入应自动判断 target=en');
    assert.equal(panelCheck.zhToEnOut, 'Sure, I will be there at three.');
    assert.equal(panelCheck.previewSpeech?.lang, 'en-US', '试听朗读必须为 en-US');
    assert.equal(panelCheck.previewSpeech?.rate, 1, '试听朗读必须为 1 倍速');
    assert.equal(panelCheck.composerText, 'Sure, I will be there at three.', '点击「填入」应把译文写入 X 输入框');
    assert.equal(panelCheck.guards.sendClicks, 0, '严禁自动点击发送按钮');
    assert.equal(panelCheck.guards.enterEvents, 0, '严禁模拟 Enter 键发送');
    assert.equal(panelCheck.guards.formSubmits, 0, '严禁触发任何表单提交');
    assert.equal(panelCheck.enToZhCall.source, 'en', '英文输入应自动判断 source=en');
    assert.equal(panelCheck.enToZhCall.target, 'zh', '英文输入应自动判断 target=zh');
    assert.ok(panelCheck.enToZhOut.includes('【中文译文】'), '英文输入点击翻译应出中文');
    assert.ok(['zh-en', 'en-zh'].includes(panelCheck.activeModeAfterSwap), '中⇄英切换按钮应生效');

    // === 场景 11 & 12：对方语音消息（无 Key 显示「未配置转写 Key」；有 Key 单条转写默认显英文、中文小眼睛点开） ===
    // 先导航回 /messages/1001 以恢复初始语音消息夹具
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/messages/1001` });
    await new Promise((r) => setTimeout(r, 450));

    const voiceCheck = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const inVoice = document.getElementById('voice-incoming-1').querySelector(':scope > [data-xec="voice-controls"]');
      const outVoice = document.getElementById('voice-outgoing-1').querySelector(':scope > [data-xec="voice-controls"]');
      const noKeyRow = inVoice?.shadowRoot?.querySelector('[data-role="no-key-row"]');
      const noKeyText = inVoice?.shadowRoot?.querySelector('[data-role="no-key-text"]')?.textContent?.trim();
      const readyRow = inVoice?.shadowRoot?.querySelector('[data-role="ready-row"]');
      const noKeyVisibleInitially = Boolean(noKeyRow && !noKeyRow.hidden);
      const readyHiddenInitially = Boolean(readyRow && readyRow.hidden);

      // 模拟用户在设置页配置转写 Key
      await window.chrome.storage.local.set({
        settings: { transcriptionProvider: 'openai', transcriptionKey: 'mock-user-key-123' }
      });
      await new Promise((r) => setTimeout(r, 150));

      const readyVisibleWithKey = Boolean(readyRow && !readyRow.hidden);
      const transcribeBtn = inVoice.shadowRoot.querySelector('[data-action="transcribe"]');
      transcribeBtn.click();
      await new Promise((r) => setTimeout(r, 150));

      const transcriptEl = inVoice.shadowRoot.querySelector('[data-role="transcript"]');
      const transcriptTools = inVoice.shadowRoot.querySelector('[data-role="transcript-tools"] [data-xec="voice-transcript-controls"]');
      const zhBox = transcriptTools?.shadowRoot?.querySelector('[data-role="translation"]');
      const zhEye = transcriptTools?.shadowRoot?.querySelector('[data-action="toggle-translation"]');
      const zhHiddenInitially = zhBox?.hidden;

      zhEye.click();
      await new Promise((r) => setTimeout(r, 80));
      const zhAfterClick = { hidden: zhBox.hidden, text: zhBox.textContent };

      return {
        hasInVoiceWidget: Boolean(inVoice),
        hasOutVoiceWidget: Boolean(outVoice),
        noKeyVisibleInitially,
        noKeyText,
        readyHiddenInitially,
        readyVisibleWithKey,
        transcriptVisible: !transcriptEl?.hidden,
        transcriptText: transcriptEl?.textContent,
        zhHiddenInitially,
        zhAfterClick
      };
    })()`);

    assert.equal(voiceCheck.hasInVoiceWidget, true, '对方语音消息应挂载语音转写控件');
    assert.equal(voiceCheck.hasOutVoiceWidget, false, '自己发出的语音消息不应挂载转写控件');
    assert.equal(voiceCheck.noKeyVisibleInitially, true, '未配置 Key 时应显示未配置提示');
    assert.equal(voiceCheck.noKeyText, '未配置转写 Key', '未配置 Key 文案必须精确为「未配置转写 Key」');
    assert.equal(voiceCheck.readyHiddenInitially, true, '未配置 Key 时转写按钮应隐藏');
    assert.equal(voiceCheck.readyVisibleWithKey, true, '配置 Key 后应显示转写按钮');
    assert.equal(voiceCheck.transcriptVisible, true, '转写完成后英文转写应默认显示');
    assert.ok(voiceCheck.transcriptText.includes('five minutes late'), '应展示英文转写正文');
    assert.equal(voiceCheck.zhHiddenInitially, true, '语音英文转写的中文译文默认必须隐藏');
    assert.equal(voiceCheck.zhAfterClick.hidden, false, '点击语音转写旁小眼睛后应展开中文译文');
    assert.ok(voiceCheck.zhAfterClick.text.includes('【中文译文】'), '应显示语音英文转写的中文译文');

    // === 场景 13：设置页检查（顶部「API 设置」与 DeepSeek 默认、服务商切换、无语速/口音/复习项、保存/清空 Key 与删除本机收藏） ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/options-test` });
    await new Promise((r) => setTimeout(r, 300));

    const optCheck = await cdp.eval(`(async () => {
      const bodyText = document.body.textContent;
      const sections = [...document.querySelectorAll('main > section')];
      const firstSectionTitle = sections[0]?.querySelector('h2')?.textContent?.trim() || '';
      const hasDeepSeekInputInFirst = Boolean(sections[0]?.querySelector('#deepseekApiKey'));

      // 检查所有初始默认值
      const initialDefaults = {
        translationEngine: document.getElementById('translationEngine').value,
        externalTranslateProvider: document.getElementById('externalTranslateProvider').value,
        externalTranslateBaseUrl: document.getElementById('externalTranslateBaseUrl').value,
        externalTranslateModel: document.getElementById('externalTranslateModel').value,
        transcriptionProvider: document.getElementById('transcriptionProvider').value,
        grammarProvider: document.getElementById('grammarProvider').value,
        grammarBaseUrl: document.getElementById('grammarBaseUrl').value,
        grammarModel: document.getElementById('grammarModel').value,
        deepseekApiKey: document.getElementById('deepseekApiKey').value,
        transcriptionOptions: [...document.getElementById('transcriptionProvider').options].map((o) => o.value)
      };

      // 切换服务商测试（OpenAI / Groq / Deepgram / 自定义均可切换）
      document.getElementById('deepseekApiKey').value = 'user-shared-deepseek-key';
      document.getElementById('transcriptionProvider').value = 'groq';
      document.getElementById('transcriptionProvider').dispatchEvent(new Event('change'));
      const groqKeyVisible = !document.getElementById('transcriptionOwnFields').hidden;
      document.getElementById('transcriptionKey').value = 'user-local-key-demo';

      document.getElementById('grammarProvider').value = 'openai';
      document.getElementById('grammarProvider').dispatchEvent(new Event('change'));
      const grammarKeyVisibleForOpenAI = !document.getElementById('grammarKeyField').hidden;
      const grammarUrlAfterSwitchToOpenAI = document.getElementById('grammarBaseUrl').value;
      const grammarModelAfterSwitchToOpenAI = document.getElementById('grammarModel').value;
      document.getElementById('grammarApiKey').value = 'user-grammar-key-demo';

      document.getElementById('saveBtn').click();
      await new Promise((r) => setTimeout(r, 80));
      const savedAfterSave = { ...window.__OPT_STORAGE__.settings };
      const statusAfterSave = document.getElementById('status').textContent;

      const savedRowsBeforeDel = document.querySelectorAll('#savedList .saved-item').length;
      document.querySelector('#savedList [data-action="delete-saved"]')?.click();
      await new Promise((r) => setTimeout(r, 60));
      const savedRowsAfterDel = document.querySelectorAll('#savedList .saved-item').length;
      const storedSavedAfterDel = window.__OPT_STORAGE__.savedItems.length;

      document.getElementById('clearKeysBtn').click();
      await new Promise((r) => setTimeout(r, 60));
      const savedAfterClear = { ...window.__OPT_STORAGE__.settings };

      return {
        firstSectionTitle,
        hasDeepSeekInputInFirst,
        initialDefaults,
        groqKeyVisible,
        grammarKeyVisibleForOpenAI,
        grammarUrlAfterSwitchToOpenAI,
        grammarModelAfterSwitchToOpenAI,
        hasRateOrAccent: /(语速|倍速|朗读口音|美式英语|英式英语)/.test(bodyText),
        hasReviewUI: /(复习|闪卡|间隔重复)/.test(bodyText),
        saved: savedAfterSave,
        status: statusAfterSave,
        savedRowsBeforeDel,
        savedRowsAfterDel,
        storedSavedAfterDel,
        savedAfterClear
      };
    })()`);

    assert.equal(optCheck.firstSectionTitle, 'API 设置', '设置页最上面必须是「API 设置」');
    assert.equal(optCheck.hasDeepSeekInputInFirst, true, '「API 设置」中必须有 DeepSeek API Key 输入框');
    assert.equal(optCheck.initialDefaults.translationEngine, 'local', '文字翻译引擎默认必须仍是 Chrome 本地');
    assert.equal(optCheck.initialDefaults.externalTranslateProvider, 'deepseek', '外部翻译默认服务商应为 DeepSeek');
    assert.equal(optCheck.initialDefaults.externalTranslateBaseUrl, 'https://api.deepseek.com', '外部翻译默认 Base URL 应为 https://api.deepseek.com');
    assert.equal(optCheck.initialDefaults.externalTranslateModel, 'deepseek-flash', '外部翻译默认模型应为 deepseek-flash');
    assert.equal(optCheck.initialDefaults.transcriptionProvider, 'deepseek', '语音转写默认服务商应为 DeepSeek');
    assert.equal(optCheck.initialDefaults.grammarProvider, 'deepseek', '语法解析默认服务商应为 DeepSeek');
    assert.equal(optCheck.initialDefaults.grammarBaseUrl, 'https://api.deepseek.com', '语法解析默认 Base URL 应为 https://api.deepseek.com');
    assert.equal(optCheck.initialDefaults.grammarModel, 'deepseek-flash', '语法解析默认模型应为 deepseek-flash');
    assert.equal(optCheck.initialDefaults.deepseekApiKey, '', '默认不得预填或硬编码任何 DeepSeek Key');
    assert.deepEqual(
      optCheck.initialDefaults.transcriptionOptions,
      ['deepseek', 'openai', 'groq', 'deepgram', 'custom'],
      '语音转写必须保留 OpenAI / Groq / Deepgram / 自定义可切换'
    );
    assert.equal(optCheck.groqKeyVisible, true, '切到 Groq 后应显示独立转写 Key 输入框');
    assert.equal(optCheck.grammarKeyVisibleForOpenAI, true, '切到 OpenAI 后应显示独立解析 Key 输入框');
    assert.equal(optCheck.grammarUrlAfterSwitchToOpenAI, 'https://api.openai.com/v1');
    assert.equal(optCheck.grammarModelAfterSwitchToOpenAI, 'gpt-4o-mini');
    assert.equal(optCheck.hasRateOrAccent, false, '设置页不应包含语速或口音切换');
    assert.equal(optCheck.hasReviewUI, false, '设置页不应包含复习/闪卡/间隔重复入口');
    assert.equal(optCheck.saved.deepseekApiKey, 'user-shared-deepseek-key');
    assert.equal(optCheck.saved.transcriptionProvider, 'groq');
    assert.equal(optCheck.saved.transcriptionKey, 'user-local-key-demo');
    assert.equal(optCheck.saved.grammarApiKey, 'user-grammar-key-demo', '设置页应保存解析 API Key 至本机存储');
    assert.equal(optCheck.saved.translationEngine, 'local', '默认翻译引擎应保持 Chrome 本地翻译');
    assert.ok(optCheck.status.includes('已保存'), '保存后应显示成功状态');
    assert.equal(optCheck.savedRowsBeforeDel, 1, '设置页应展示本机收藏列表');
    assert.equal(optCheck.savedRowsAfterDel, 0, '设置页点击删除后收藏项应移除');
    assert.equal(optCheck.storedSavedAfterDel, 0, '设置页删除收藏后本机存储应同步移除');
    assert.equal(optCheck.savedAfterClear.deepseekApiKey, '', '清空全部 Key 应一并清空 DeepSeek API Key');
    assert.equal(optCheck.savedAfterClear.grammarApiKey, '', '清空全部 Key 应一并清空解析 Key');

    // === 场景 13B：storage 已明确保存非 DeepSeek 服务商与 Key 时，设置页加载不得擅自覆盖 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/options-test-preserved` });
    await new Promise((r) => setTimeout(r, 250));
    const preservedCheck = await cdp.eval(`(() => ({
      transcriptionProvider: document.getElementById('transcriptionProvider').value,
      transcriptionKey: document.getElementById('transcriptionKey').value,
      grammarProvider: document.getElementById('grammarProvider').value,
      grammarBaseUrl: document.getElementById('grammarBaseUrl').value,
      grammarApiKey: document.getElementById('grammarApiKey').value,
      externalTranslateProvider: document.getElementById('externalTranslateProvider').value,
      externalTranslateBaseUrl: document.getElementById('externalTranslateBaseUrl').value
    }))()`);
    assert.equal(preservedCheck.transcriptionProvider, 'deepgram', '不得覆盖用户已保存的 Deepgram 服务商');
    assert.equal(preservedCheck.transcriptionKey, 'preserved-dg-key', '不得清空用户已保存的转写 Key');
    assert.equal(preservedCheck.grammarProvider, 'openai', '不得覆盖用户已保存的 OpenAI 解析服务商');
    assert.equal(preservedCheck.grammarBaseUrl, 'https://api.openai.com/v1');
    assert.equal(preservedCheck.grammarApiKey, 'preserved-oa-key');
    assert.equal(preservedCheck.externalTranslateProvider, 'deepseek', 'storage 未保存的项应走新的 DeepSeek 默认');
    assert.equal(preservedCheck.externalTranslateBaseUrl, 'https://api.deepseek.com');

    // === 场景 14 & 15 & 16：语法解析（默认隐藏、无 Key 提示「未配置解析 Key」且其他功能正常、有 Key 展开中文解析）+ 词句/句子收藏、查看与删除 + 无复习入口 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/messages/1001` });
    await new Promise((r) => setTimeout(r, 450));

    const grammarAndSaveCheck = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const w1 = document.getElementById('msg-incoming-1').querySelector(':scope > [data-xec="text-controls"]');
      const grammarBtn = w1.shadowRoot.querySelector('[data-action="toggle-grammar"]');
      const grammarBox = w1.shadowRoot.querySelector('[data-role="grammar"]');
      const eyeBtn = w1.shadowRoot.querySelector('[data-action="toggle-translation"]');
      const translationBox = w1.shadowRoot.querySelector('[data-role="translation"]');
      const saveSentenceBtn = w1.shadowRoot.querySelector('[data-action="save-sentence"]');

      const initialHidden = grammarBox.hidden;
      const grammarCallsBeforeClick = window.__MOCK_STATE__.runtimeMessages.filter((m) => m.type === 'xec:analyzeGrammar').length;

      // 1) 未配置解析 Key 时点击「解析」：应显示「未配置解析 Key」且不发第三方请求
      grammarBtn.click();
      await new Promise((r) => setTimeout(r, 60));
      const noKeyOpenHidden = grammarBox.hidden;
      const noKeyText = grammarBox.querySelector('[data-role="grammar-no-key-text"]')?.textContent?.trim();
      const grammarCallsWithoutKey = window.__MOCK_STATE__.runtimeMessages.filter((m) => m.type === 'xec:analyzeGrammar').length;

      // 2) 未配置解析 Key 时验证其他功能正常（小眼睛翻译 + 朗读 + 收藏句子）
      eyeBtn.click();
      await new Promise((r) => setTimeout(r, 80));
      const translationWorksWithoutGrammarKey = !translationBox.hidden && translationBox.textContent.includes('【中文译文】');
      const speechBefore = window.__MOCK_STATE__.speechCalls.length;
      w1.shadowRoot.querySelector('[data-action="speak"]').click();
      const speakWorksWithoutGrammarKey = window.__MOCK_STATE__.speechCalls.length === speechBefore + 1;

      saveSentenceBtn.click();
      await new Promise((r) => setTimeout(r, 60));
      const sentenceSavedPressed = saveSentenceBtn.getAttribute('aria-pressed');
      const sentenceSavedCount = window.__MOCK_STATE__.storage.savedItems.length;

      // 收起解析
      grammarBtn.click();
      await new Promise((r) => setTimeout(r, 40));
      const collapsedAfterSecondClick = grammarBox.hidden;

      // 3) 配置解析 Key 后点开「解析」：展开中文语法结构与常见表达
      await window.chrome.storage.local.set({
        settings: { grammarApiKey: 'mock-grammar-key-999', grammarBaseUrl: 'https://api.openai.com/v1', grammarModel: 'gpt-4o-mini' }
      });
      await new Promise((r) => setTimeout(r, 60));

      grammarBtn.click();
      await new Promise((r) => setTimeout(r, 120));
      const grammarCallsWithKey = window.__MOCK_STATE__.runtimeMessages.filter((m) => m.type === 'xec:analyzeGrammar').length;
      const structureText = grammarBox.querySelector('[data-role="grammar-structure"]')?.textContent || '';
      const exprBtns = [...grammarBox.querySelectorAll('[data-action="save-phrase"]')];
      const firstPhrase = exprBtns[0]?.dataset?.phrase || '';

      // 4) 点击解析里的常见表达「收藏」
      exprBtns[0]?.click();
      await new Promise((r) => setTimeout(r, 80));
      const phraseBtnPressedAfterSave = exprBtns[0]?.getAttribute('aria-pressed');
      const savedItemsAfterPhrase = [...window.__MOCK_STATE__.storage.savedItems];

      // 5) 打开悬浮面板，切换到「收藏列表」查看并删除
      const panelRoot = document.getElementById('x-english-companion-root').shadowRoot;
      panelRoot.getElementById('xec-launcher').click();
      panelRoot.querySelector('[data-panel-tab="saved"]').click();
      await new Promise((r) => setTimeout(r, 60));

      const panelFullText = panelRoot.getElementById('xec-panel').textContent;
      const widgetFullText = w1.shadowRoot.textContent;
      const savedCountBadgeBeforeDel = panelRoot.getElementById('xec-saved-count').textContent;
      const savedCardTextsBeforeDel = [...panelRoot.querySelectorAll('#xec-saved-list .saved-text')].map((el) => el.textContent);

      // 删除第一条（应为刚收藏的词句 grab coffee）
      panelRoot.querySelector('#xec-saved-list [data-action="delete-saved"]').click();
      await new Promise((r) => setTimeout(r, 80));

      const savedCountBadgeAfterDel = panelRoot.getElementById('xec-saved-count').textContent;
      const savedItemsAfterDel = [...window.__MOCK_STATE__.storage.savedItems];
      const phraseBtnPressedAfterDel = exprBtns[0]?.getAttribute('aria-pressed');

      return {
        hasGrammarBtn: Boolean(grammarBtn),
        initialHidden,
        grammarCallsBeforeClick,
        noKeyOpenHidden,
        noKeyText,
        grammarCallsWithoutKey,
        translationWorksWithoutGrammarKey,
        speakWorksWithoutGrammarKey,
        sentenceSavedPressed,
        sentenceSavedCount,
        collapsedAfterSecondClick,
        grammarCallsWithKey,
        structureText,
        firstPhrase,
        phraseBtnPressedAfterSave,
        savedCountAfterPhrase: savedItemsAfterPhrase.length,
        savedCountBadgeBeforeDel,
        savedCardTextsBeforeDel,
        savedCountBadgeAfterDel,
        savedCountAfterDel: savedItemsAfterDel.length,
        phraseBtnPressedAfterDel,
        hasReviewInPanel: /(复习|闪卡|间隔重复)/.test(panelFullText),
        hasReviewInWidget: /(复习|闪卡|间隔重复)/.test(widgetFullText)
      };
    })()`);

    assert.equal(grammarAndSaveCheck.hasGrammarBtn, true, '对方英文消息旁必须存在「解析」入口');
    assert.equal(grammarAndSaveCheck.initialHidden, true, '语法解析默认必须隐藏，点开才显示');
    assert.equal(grammarAndSaveCheck.grammarCallsBeforeClick, 0, '加载页面时严禁自动调用解析接口');
    assert.equal(grammarAndSaveCheck.noKeyOpenHidden, false, '点开「解析」后解析框应显示');
    assert.equal(grammarAndSaveCheck.noKeyText, '未配置解析 Key', '未配置解析 Key 时必须显示「未配置解析 Key」');
    assert.equal(grammarAndSaveCheck.grammarCallsWithoutKey, 0, '未配置解析 Key 时绝不能发网络请求');
    assert.equal(grammarAndSaveCheck.translationWorksWithoutGrammarKey, true, '未配置解析 Key 时小眼睛翻译仍应正常');
    assert.equal(grammarAndSaveCheck.speakWorksWithoutGrammarKey, true, '未配置解析 Key 时朗读仍应正常');
    assert.equal(grammarAndSaveCheck.sentenceSavedPressed, 'true', '点击英文消息旁「收藏」后应标记为已收藏');
    assert.equal(grammarAndSaveCheck.sentenceSavedCount, 1, '收藏英文句子应保存到本机存储');
    assert.equal(grammarAndSaveCheck.collapsedAfterSecondClick, true, '再次点击「解析」应收起解析框');
    assert.equal(grammarAndSaveCheck.grammarCallsWithKey, 1, '配置解析 Key 并点击「解析」后应触发解析接口');
    assert.ok(grammarAndSaveCheck.structureText.includes('一般疑问句'), '解析结果应以中文展示语法结构');
    assert.equal(grammarAndSaveCheck.firstPhrase, 'grab coffee', '解析结果应列出常见表达');
    assert.equal(grammarAndSaveCheck.phraseBtnPressedAfterSave, 'true', '解析里的词句点击「收藏」后应标记为已收藏');
    assert.equal(grammarAndSaveCheck.savedCountAfterPhrase, 2, '收藏句子与解析词句后本机存储应有 2 条记录');
    assert.equal(grammarAndSaveCheck.savedCountBadgeBeforeDel, '2', '面板收藏列表计数应为 2');
    assert.ok(grammarAndSaveCheck.savedCardTextsBeforeDel.includes('grab coffee'), '面板收藏列表应展示收藏的词句');
    assert.ok(
      grammarAndSaveCheck.savedCardTextsBeforeDel.some((t) => t.includes('grab coffee after the meeting')),
      '面板收藏列表应展示收藏的英文句子'
    );
    assert.equal(grammarAndSaveCheck.savedCountBadgeAfterDel, '1', '删除后收藏计数应减为 1');
    assert.equal(grammarAndSaveCheck.savedCountAfterDel, 1, '删除后本机存储应仅剩 1 条');
    assert.equal(grammarAndSaveCheck.phraseBtnPressedAfterDel, 'false', '删除收藏后对应解析词句按钮应同步恢复未收藏');
    assert.equal(grammarAndSaveCheck.hasReviewInPanel, false, '扩展面板不应存在复习/闪卡/间隔重复入口');
    assert.equal(grammarAndSaveCheck.hasReviewInWidget, false, '消息学习控件不应存在复习/闪卡/间隔重复入口');

    // === 场景 17 & 18 & 19：DeepSeek 共享 Key 三项联动、空 Key 拦截、浏览器内真实 WAV 转换与不支持格式/超时长提示 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/messages/1001` });
    await new Promise((r) => setTimeout(r, 450));

    const deepSeekE2E = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();

      // 1) 切到外部翻译但顶部 DeepSeek Key 为空：点小眼睛应报明确未配置提示且不发 xec:translate 请求
      await window.chrome.storage.local.set({
        settings: {
          translationEngine: 'external',
          externalTranslateProvider: 'deepseek',
          transcriptionProvider: 'deepseek',
          grammarProvider: 'deepseek',
          deepseekApiKey: '',
          externalTranslateKey: 'other-provider-key-should-not-be-used'
        }
      });
      await new Promise((r) => setTimeout(r, 80));

      const w2 = document.getElementById('msg-incoming-2').querySelector(':scope > [data-xec="text-controls"]');
      const eye2 = w2.shadowRoot.querySelector('[data-action="toggle-translation"]');
      const box2 = w2.shadowRoot.querySelector('[data-role="translation"]');
      const translateMsgsBefore = window.__MOCK_STATE__.runtimeMessages.filter((m) => m.type === 'xec:translate').length;
      eye2.click();
      await new Promise((r) => setTimeout(r, 80));
      const noKeyExternalErr = box2.textContent;
      const translateMsgsAfterNoKey = window.__MOCK_STATE__.runtimeMessages.filter((m) => m.type === 'xec:translate').length;
      eye2.click(); // 收起

      // 2) 只填顶部共享 deepseekApiKey（不填三个独立 Key），验证外部翻译、语法解析、语音转写三项全部生效
      await window.chrome.storage.local.set({
        settings: {
          translationEngine: 'external',
          externalTranslateProvider: 'deepseek',
          transcriptionProvider: 'deepseek',
          grammarProvider: 'deepseek',
          deepseekApiKey: 'shared-ds-key-e2e'
        }
      });
      await new Promise((r) => setTimeout(r, 100));

      eye2.click();
      await new Promise((r) => setTimeout(r, 100));
      const externalTranslatedWithSharedKey = box2.textContent;

      const grammarBtn2 = w2.shadowRoot.querySelector('[data-action="toggle-grammar"]');
      const grammarBox2 = w2.shadowRoot.querySelector('[data-role="grammar"]');
      grammarBtn2.click();
      await new Promise((r) => setTimeout(r, 100));
      const grammarTextWithSharedKey = grammarBox2.textContent;

      const inVoice = document.getElementById('voice-incoming-1').querySelector(':scope > [data-xec="voice-controls"]');
      const voiceReadyWithSharedKey = !inVoice.shadowRoot.querySelector('[data-role="ready-row"]').hidden;
      inVoice.shadowRoot.querySelector('[data-action="transcribe"]').click();
      await new Promise((r) => setTimeout(r, 150));
      const voiceTranscriptWithSharedKey = inVoice.shadowRoot.querySelector('[data-role="transcript"]').textContent;

      // 3) 测试浏览器内 Web Audio API 真实将 32-bit float WAV（非 16-bit PCM）转为标准 16kHz 16-bit PCM WAV
      const sr = 24000;
      const frames = 2400; // 0.1s
      const floatBuf = new ArrayBuffer(44 + frames * 4);
      const dv = new DataView(floatBuf);
      const writeS = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
      writeS(0, 'RIFF'); dv.setUint32(4, 36 + frames * 4, true); writeS(8, 'WAVE');
      writeS(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 3, true); // IEEE float
      dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true);
      dv.setUint16(32, 4, true); dv.setUint16(34, 32, true);
      writeS(36, 'data'); dv.setUint32(40, frames * 4, true);
      for (let i = 0; i < frames; i++) {
        dv.setFloat32(44 + i * 4, Math.sin(2 * Math.PI * 440 * i / sr) * 0.25, true);
      }
      const converted = await window.__XEC_TEST_HOOKS__.prepareAudioForDeepSeek(floatBuf, 'audio/wav', 0.1);
      const convertedInspection = window.XECLogic.inspectDeepSeekAudioBytes(converted.bytes, 'audio/wav');

      // 4) 注入一条模拟不可解码的 MP4 语音消息，点转写应明确提示不被 DeepSeek 接受且不发 xec:transcribeAudio
      const badRow = document.createElement('div');
      badRow.className = 'dm-row incoming';
      badRow.dataset.testid = 'messageEntry';
      badRow.innerHTML = \`
        <div class="avatar" data-testid="DM_Conversation_Avatar"></div>
        <div class="bubble" data-testid="dmVoiceMessage" id="voice-bad-mp4">
          <span>Voice message · 0:05</span>
          <audio controls src="data:audio/mp4;base64,AAAAGGZ0eXBNNEEgAAAAAE00QSBpc29t"></audio>
        </div>
      \`;
      document.getElementById('message-list').appendChild(badRow);
      window.__XEC_TEST_HOOKS__.scanNow();

      const badVoiceWidget = document.getElementById('voice-bad-mp4').querySelector(':scope > [data-xec="voice-controls"]');
      const transcribeMsgsBeforeBad = window.__MOCK_STATE__.runtimeMessages.filter((m) => m.type === 'xec:transcribeAudio').length;
      badVoiceWidget.shadowRoot.querySelector('[data-action="transcribe"]').click();
      await new Promise((r) => setTimeout(r, 180));
      const badVoiceErrorText = badVoiceWidget.shadowRoot.querySelector('[data-role="status"]').textContent;
      const transcribeMsgsAfterBad = window.__MOCK_STATE__.runtimeMessages.filter((m) => m.type === 'xec:transcribeAudio').length;

      // 5) 超过 120 秒时长应明确拒绝
      let overDurationErr = '';
      try {
        await window.__XEC_TEST_HOOKS__.prepareAudioForDeepSeek(floatBuf, 'audio/wav', 135);
      } catch (e) {
        overDurationErr = e.message;
      }

      return {
        noKeyExternalErr,
        translateMsgsBefore,
        translateMsgsAfterNoKey,
        externalTranslatedWithSharedKey,
        grammarTextWithSharedKey,
        voiceReadyWithSharedKey,
        voiceTranscriptWithSharedKey,
        convertedFlag: converted.converted,
        convertedOk: convertedInspection.ok,
        convertedFormat: convertedInspection.format,
        badVoiceErrorText,
        transcribeMsgsBeforeBad,
        transcribeMsgsAfterBad,
        overDurationErr
      };
    })()`);

    assert.ok(deepSeekE2E.noKeyExternalErr.includes('未配置外部翻译 Key'), 'DeepSeek Key 为空时外部翻译应给出明确未配置提示');
    assert.equal(deepSeekE2E.translateMsgsAfterNoKey, deepSeekE2E.translateMsgsBefore, 'DeepSeek Key 为空时外部翻译不得发网络请求');
    assert.ok(deepSeekE2E.externalTranslatedWithSharedKey.includes('[EXTERNAL:en->zh]'), '配置共享 DeepSeek Key 后外部翻译应正常');
    assert.ok(deepSeekE2E.grammarTextWithSharedKey.includes('一般疑问句'), '配置共享 DeepSeek Key 后语法解析应正常');
    assert.equal(deepSeekE2E.voiceReadyWithSharedKey, true, '配置共享 DeepSeek Key 后语音转写应就绪');
    assert.ok(deepSeekE2E.voiceTranscriptWithSharedKey.includes('five minutes late'), '配置共享 DeepSeek Key 后语音转写应正常');
    assert.equal(deepSeekE2E.convertedFlag, true, '非 16-bit PCM WAV 应触发 Web Audio 真实转码');
    assert.equal(deepSeekE2E.convertedOk, true, '转换后的 WAV 应通过 16-bit PCM WAV 校验');
    assert.equal(deepSeekE2E.convertedFormat, 'wav-pcm16');
    assert.ok(deepSeekE2E.badVoiceErrorText.includes('不被 DeepSeek 语音接口接受'), '不支持且不可解码的音频格式必须给出明确失败提示');
    assert.equal(deepSeekE2E.transcribeMsgsAfterBad, deepSeekE2E.transcribeMsgsBeforeBad, '不支持格式绝不得假装能转或发上传请求');
    assert.ok(deepSeekE2E.overDurationErr.includes('120 秒'), '超过 120 秒必须明确拦截提示');

    // === 场景 20：无 data-testid 的 /i/chat/... 模拟页面兜底验证（文字四按钮 + 语音转写入口 + 严格排除侧栏/头部/输入框/自己消息） ===
    await cdp.send('Page.navigate', {
      url: `http://127.0.0.1:${port}/i/chat/753821925084758017-2118269136438714368`
    });
    await new Promise((r) => setTimeout(r, 480));

    const fallbackCheck = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const ctx = window.__XEC_TEST_HOOKS__.getConversationContext();

      const findTextWidgetIn = (id) => document.getElementById(id)?.querySelector('[data-xec="text-controls"]');
      const findVoiceWidgetIn = (id) => document.getElementById(id)?.querySelector('[data-xec="voice-controls"]');

      const wPeer1 = findTextWidgetIn('ichat-row-peer-1');
      const wPeer2 = findTextWidgetIn('ichat-row-peer-2');
      const wSelf1 = findTextWidgetIn('ichat-row-self-1');
      const wSelf2 = findTextWidgetIn('ichat-row-self-2');
      const wPeerZh = findTextWidgetIn('ichat-row-peer-zh');
      const vPeer1 = findVoiceWidgetIn('ichat-row-voice-peer-1');
      const vPeerNoAudio = findVoiceWidgetIn('ichat-row-voice-peer-noaudio');
      const vSelf = findVoiceWidgetIn('ichat-row-voice-self');

      const navWidgets = document.querySelector('nav').querySelectorAll('[data-xec]').length;
      const sidebarWidgets = document.getElementById('left-thread-sidebar').querySelectorAll('[data-xec]').length;
      const headerWidgets = document.getElementById('active-chat-header').querySelectorAll('[data-xec]').length;
      const composerWidgets = document.getElementById('active-chat-composer').querySelectorAll('[data-xec]').length;
      const sysBannerWidgets = document.getElementById('sys-encrypted').querySelectorAll('[data-xec]').length;
      const dateDividerWidgets = document.getElementById('sys-date').querySelectorAll('[data-xec]').length;
      const voiceRowTextWidgets = document.getElementById('ichat-row-voice-peer-1').querySelectorAll('[data-xec="text-controls"]').length;

      // 校验 peer1 四个控件（小眼睛默认收起、朗读 1x en-US、解析、收藏）且正文不含角落时间戳 3:42 PM
      const eyeBtn1 = wPeer1?.shadowRoot?.querySelector('[data-action="toggle-translation"]');
      const transBox1 = wPeer1?.shadowRoot?.querySelector('[data-role="translation"]');
      const speakBtn1 = wPeer1?.shadowRoot?.querySelector('[data-action="speak"]');
      const grammarBtn1 = wPeer1?.shadowRoot?.querySelector('[data-action="toggle-grammar"]');
      const grammarBox1 = wPeer1?.shadowRoot?.querySelector('[data-role="grammar"]');
      const saveBtn1 = wPeer1?.shadowRoot?.querySelector('[data-action="save-sentence"]');

      const transHiddenBeforeClick = transBox1?.hidden;
      const transCallsAtLoad = window.__MOCK_STATE__.translatorCalls.length;

      eyeBtn1.click();
      await new Promise((r) => setTimeout(r, 80));
      const transAfterClick = { hidden: transBox1.hidden, text: transBox1.textContent };

      speakBtn1.click();
      const speechCall1 = window.__MOCK_STATE__.speechCalls.at(-1);

      // 收藏句子
      saveBtn1.click();
      await new Promise((r) => setTimeout(r, 60));
      const savedAfterClick = window.__MOCK_STATE__.storage.savedItems.length;

      // 无 Key 时点解析
      grammarBtn1.click();
      await new Promise((r) => setTimeout(r, 60));
      const grammarNoKeyText = grammarBox1.textContent.trim();

      // 配置共享 DeepSeek Key 后：解析展开 + 0:05 语音单条转写 + 无 <audio> 0:07 语音给明确先播放提示
      await window.chrome.storage.local.set({
        settings: { deepseekApiKey: 'shared-ds-key-ichat' }
      });
      await new Promise((r) => setTimeout(r, 120));
      const grammarWithKeyText = grammarBox1.textContent;

      const v1Ready = !vPeer1.shadowRoot.querySelector('[data-role="ready-row"]').hidden;
      vPeer1.shadowRoot.querySelector('[data-action="transcribe"]').click();
      await new Promise((r) => setTimeout(r, 150));
      const v1Transcript = vPeer1.shadowRoot.querySelector('[data-role="transcript"]').textContent;
      const v1TranscriptTools = vPeer1.shadowRoot.querySelector('[data-role="transcript-tools"] [data-xec="voice-transcript-controls"]');
      const v1ZhHiddenByDefault = v1TranscriptTools?.shadowRoot?.querySelector('[data-role="translation"]')?.hidden;

      const noAudioBtn = vPeerNoAudio.shadowRoot.querySelector('[data-action="transcribe"]');
      noAudioBtn.click();
      for (let i = 0; i < 40 && noAudioBtn.disabled; i++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      const vNoAudioPrompt = vPeerNoAudio.shadowRoot.querySelector('[data-role="status"]').textContent;

      // 面板互译填入：必须写入底部输入框而非左侧搜索框，且绝不自动发送
      const panelRoot = document.getElementById('x-english-companion-root').shadowRoot;
      panelRoot.getElementById('xec-launcher').click();
      panelRoot.getElementById('xec-input').value = '好的，我们一起过一下';
      panelRoot.getElementById('xec-translate-btn').click();
      await new Promise((r) => setTimeout(r, 80));
      panelRoot.getElementById('xec-insert-btn').click();
      await new Promise((r) => setTimeout(r, 80));
      const composerValue = document.getElementById('ichat-composer-input').textContent.trim();
      const searchValue = document.getElementById('sidebar-search-input').value;

      // 动态追加一条无 data-testid 的新对方英文气泡，应自动挂上四控件
      const newRow = document.createElement('div');
      newRow.className = 'msg-row peer';
      newRow.id = 'ichat-row-dynamic';
      newRow.innerHTML = '<div class="msg-col"><div class="msg-bubble"><div class="msg-body" dir="auto">Thanks, talk to you soon!</div></div></div>';
      document.getElementById('chat-message-scroll').appendChild(newRow);
      await new Promise((r) => setTimeout(r, 260));
      const dynamicAttached = Boolean(findTextWidgetIn('ichat-row-dynamic'));

      return {
        pathname: location.pathname,
        testidCount: document.querySelectorAll('[data-testid]').length,
        hasPanel: Boolean(document.getElementById('x-english-companion-root')),
        convRootId: ctx?.conversationRoot?.id || '',
        messageAreaId: ctx?.messageArea?.id || '',
        composerRegionId: ctx?.composerRegion?.id || '',
        hasPeer1: Boolean(wPeer1),
        hasPeer2: Boolean(wPeer2),
        hasSelf1: Boolean(wSelf1),
        hasSelf2: Boolean(wSelf2),
        hasPeerZh: Boolean(wPeerZh),
        hasVoicePeer1: Boolean(vPeer1),
        voicePeer1MountMode: vPeer1?.dataset?.xecMount || '',
        hasVoicePeerNoAudio: Boolean(vPeerNoAudio),
        hasVoiceSelf: Boolean(vSelf),
        navWidgets,
        sidebarWidgets,
        headerWidgets,
        composerWidgets,
        sysBannerWidgets,
        dateDividerWidgets,
        voiceRowTextWidgets,
        hasAllFourButtons: Boolean(eyeBtn1 && speakBtn1 && grammarBtn1 && saveBtn1),
        transHiddenBeforeClick,
        transCallsAtLoad,
        transAfterClick,
        speechCall1,
        savedAfterClick,
        grammarNoKeyText,
        grammarWithKeyText,
        v1Ready,
        v1Transcript,
        v1ZhHiddenByDefault,
        vNoAudioPrompt,
        composerValue,
        searchValue,
        guards: window.__TEST_GUARDS__,
        dynamicAttached
      };
    })()`);

    assert.equal(fallbackCheck.pathname, '/i/chat/753821925084758017-2118269136438714368', '新夹具路径必须为 /i/chat/...');
    assert.equal(fallbackCheck.testidCount, 0, '无 data-testid 夹具中不得包含任何 data-testid');
    assert.equal(fallbackCheck.hasPanel, true, '右下角悬浮面板应出现');
    assert.equal(fallbackCheck.convRootId, 'active-chat-pane', '应准确锁定右侧当前会话区');
    assert.equal(fallbackCheck.messageAreaId, 'chat-message-scroll', '应准确收窄到消息滚动区');
    assert.equal(fallbackCheck.composerRegionId, 'active-chat-composer', '应准确划出底部输入框区域');
    assert.equal(fallbackCheck.navWidgets, 0, '左侧导航栏严禁挂载任何控件');
    assert.equal(fallbackCheck.sidebarWidgets, 0, '左侧会话列表严禁挂载任何控件');
    assert.equal(fallbackCheck.headerWidgets, 0, '当前会话顶部栏严禁挂载任何控件');
    assert.equal(fallbackCheck.composerWidgets, 0, '底部输入框严禁挂载任何控件');
    assert.equal(fallbackCheck.sysBannerWidgets, 0, '居中加密提示横幅严禁挂载任何控件');
    assert.equal(fallbackCheck.dateDividerWidgets, 0, '日期分割线严禁挂载任何控件');
    assert.equal(fallbackCheck.voiceRowTextWidgets, 0, '语音条不应被文字兜底重复挂载 text-controls');
    assert.equal(fallbackCheck.hasPeer1, true, '无 data-testid 对方英文气泡 1 应挂上学习控件');
    assert.equal(fallbackCheck.hasPeer2, true, '无 data-testid 对方连续英文气泡 2 应挂上学习控件');
    assert.equal(fallbackCheck.hasAllFourButtons, true, '文字气泡旁必须具备小眼睛/朗读/解析/收藏四个入口');
    assert.equal(fallbackCheck.hasSelf1, false, '自己发的蓝底英文消息不应挂载控件');
    assert.equal(fallbackCheck.hasSelf2, false, '自己发的右对齐非蓝底英文消息不应挂载控件');
    assert.equal(fallbackCheck.hasPeerZh, false, '对方发的中文消息不应挂载控件');
    assert.equal(fallbackCheck.transHiddenBeforeClick, true, '无 data-testid 兜底挂载的中文译文默认必须隐藏');
    assert.equal(fallbackCheck.transCallsAtLoad, 0, '加载时绝不自动翻译');
    assert.equal(fallbackCheck.transAfterClick.hidden, false, '点开小眼睛后应显示中文译文');
    assert.ok(fallbackCheck.transAfterClick.text.includes('【中文译文】'), '译文内容应正确');
    assert.ok(!fallbackCheck.transAfterClick.text.includes('3:42 PM'), '翻译文本不应混入独立时间戳');
    assert.equal(fallbackCheck.speechCall1?.lang, 'en-US', '朗读必须为美式 en-US');
    assert.equal(fallbackCheck.speechCall1?.rate, 1, '朗读必须为 1 倍速');
    assert.ok(fallbackCheck.speechCall1?.text.includes('review the proposal'), '应朗读气泡英文正文');
    assert.ok(!fallbackCheck.speechCall1?.text.includes('3:42 PM'), '朗读文本不应混入独立时间戳');
    assert.equal(fallbackCheck.savedAfterClick, 1, '点击收藏应保存至本机列表');
    assert.ok(fallbackCheck.grammarNoKeyText.includes('未配置解析 Key'), '未配置解析 Key 时应给出明确提示');
    assert.ok(fallbackCheck.grammarWithKeyText.includes('一般过去时疑问句'), '配置共享 DeepSeek Key 后解析应展开');
    assert.equal(fallbackCheck.hasVoicePeer1, true, '左侧 0:05 语音条（播放键+波形+时长）必须挂上转写入口');
    assert.equal(fallbackCheck.voicePeer1MountMode, 'afterend', '横向 flex 语音条应以 afterend 挂载避免挤坏波形');
    assert.equal(fallbackCheck.hasVoicePeerNoAudio, true, '无 <audio> 的纯 DOM 语音条（播放键+波形+0:07）也必须挂上转写入口');
    assert.equal(fallbackCheck.hasVoiceSelf, false, '自己发出的语音条不应挂上转写入口');
    assert.equal(fallbackCheck.v1Ready, true, '配置共享 DeepSeek Key 后语音转写按钮应就绪');
    assert.ok(fallbackCheck.v1Transcript.includes('new X chat page'), '点击转写应只取单条语音完成转写');
    assert.equal(fallbackCheck.v1ZhHiddenByDefault, true, '语音英文转写的中文译文默认必须隐藏');
    assert.ok(fallbackCheck.vNoAudioPrompt.includes('请先点击播放该语音'), '未渲染 <audio> 时应提示先播放，严禁用 tabCapture');
    assert.equal(fallbackCheck.composerValue, 'Sure, let us review it together.', '面板填入应精准写入底部私信输入框');
    assert.equal(fallbackCheck.searchValue, '', '面板填入绝不能误填左侧搜索框');
    assert.equal(fallbackCheck.guards.sendClicks, 0, '填入绝不自动点击发送');
    assert.equal(fallbackCheck.guards.enterEvents, 0, '填入绝不触发 Enter 发送');
    assert.equal(fallbackCheck.dynamicAttached, true, '动态新增的无 data-testid 对方英文气泡应自动挂载四控件');

    // === 场景 21：v0.3.3 真实漏挂条件修正验证（data-testid=conversation 会话根 + role=button / a[href] 祖先气泡 + 无 dir=auto 透明纯文本 + div/svg 播放键 0:05 语音条 + 面板诊断行不挡按钮） ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/i/chat/v033-edge` });
    await new Promise((r) => setTimeout(r, 480));

    const edgeCheck = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const ctx = window.__XEC_TEST_HOOKS__.getConversationContext();
      const stats = window.__XEC_TEST_HOOKS__.getLastScanStats();

      const findTextIn = (id) => document.getElementById(id)?.querySelector('[data-xec="text-controls"]');
      const findVoiceIn = (id) => document.getElementById(id)?.querySelector('[data-xec="voice-controls"]');

      const wRoleBtn = findTextIn('edge-row-role-btn');
      const wLink = findTextIn('edge-row-link-wrap');
      const wPlainLeft = findTextIn('edge-row-plain-left');
      const wPlainRight = findTextIn('edge-row-plain-right');
      const wSelfBlue = findTextIn('edge-row-self-blue');
      const vDivSvg = findVoiceIn('edge-row-voice-divsvg');
      const vSelf = findVoiceIn('edge-row-voice-self');

      const sidebarWidgets = document.getElementById('edge-sidebar').querySelectorAll('[data-xec]').length;
      const headerWidgets = document.getElementById('edge-header').querySelectorAll('[data-xec]').length;
      const composerWidgets = document.getElementById('edge-composer').querySelectorAll('[data-xec]').length;
      const sysBannerWidgets = document.getElementById('edge-sys-banner').querySelectorAll('[data-xec]').length;

      // 点击祖先为 role="button" 与 a[href] 的气泡小眼睛：应正常展开译文且不冒泡触发外层点击/跳转
      wRoleBtn?.shadowRoot?.querySelector('[data-action="toggle-translation"]')?.click();
      wLink?.shadowRoot?.querySelector('[data-action="toggle-translation"]')?.click();
      await new Promise((r) => setTimeout(r, 100));
      const roleBtnTrans = wRoleBtn?.shadowRoot?.querySelector('[data-role="translation"]')?.textContent || '';
      const linkTrans = wLink?.shadowRoot?.querySelector('[data-role="translation"]')?.textContent || '';

      // 校验面板诊断行存在、内容清晰、字号小且不遮挡面板内任何原有按钮
      const panelRoot = document.getElementById('x-english-companion-root').shadowRoot;
      panelRoot.getElementById('xec-launcher').click();
      await new Promise((r) => setTimeout(r, 50));
      const diagEl = panelRoot.getElementById('xec-scan-diag');
      const diagRect = diagEl.getBoundingClientRect();
      const diagFontSize = parseFloat(getComputedStyle(diagEl).fontSize || '0');
      const panelButtons = [...panelRoot.querySelectorAll('#xec-panel button')].filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const overlapsAnyButton = panelButtons.some((btn) => {
        const br = btn.getBoundingClientRect();
        return !(diagRect.right <= br.left || diagRect.left >= br.right || diagRect.bottom <= br.top || diagRect.top >= br.bottom);
      });

      return {
        convRootId: ctx?.conversationRoot?.id || '',
        hasRoleBtn: Boolean(wRoleBtn),
        hasLink: Boolean(wLink),
        hasPlainLeft: Boolean(wPlainLeft),
        hasPlainRight: Boolean(wPlainRight),
        hasSelfBlue: Boolean(wSelfBlue),
        hasVoiceDivSvg: Boolean(vDivSvg),
        hasVoiceSelf: Boolean(vSelf),
        sidebarWidgets,
        headerWidgets,
        composerWidgets,
        sysBannerWidgets,
        roleBtnTrans,
        linkTrans,
        edgeEvents: window.__EDGE_EVENTS__,
        stats,
        diagText: diagEl.textContent.trim(),
        diagFontSize,
        diagVisible: diagRect.width > 0 && diagRect.height > 0,
        overlapsAnyButton,
        panelHasForbidden: /(复习|闪卡|间隔重复|语速|倍速|口音|慢读)/.test(panelRoot.getElementById('xec-panel').textContent)
      };
    })()`);

    assert.equal(edgeCheck.convRootId, 'active-conv-root', 'data-testid="conversation" 作为当前打开会话根时绝不能被排除');
    assert.equal(edgeCheck.sidebarWidgets, 0, '左侧紧凑 data-testid="conversation" 会话列表卡片仍必须被排除');
    assert.equal(edgeCheck.headerWidgets, 0, '顶部栏必须保持 0 控件');
    assert.equal(edgeCheck.composerWidgets, 0, '底部输入框必须保持 0 控件');
    assert.equal(edgeCheck.sysBannerWidgets, 0, '居中系统横幅必须保持 0 控件');
    assert.equal(edgeCheck.hasRoleBtn, true, '祖先是 role="button" 的对方英文气泡必须能挂上控件');
    assert.equal(edgeCheck.hasLink, true, '祖先是 a[href] 的对方英文气泡必须能挂上控件');
    assert.equal(edgeCheck.hasPlainLeft, true, '无 dir="auto"、非 <p>、透明无底色的靠左对方英文消息必须能挂上控件');
    assert.equal(edgeCheck.hasPlainRight, false, '无底色但右对齐的自己英文消息绝不能误挂');
    assert.equal(edgeCheck.hasSelfBlue, false, '自己蓝底英文消息绝不能误挂');
    assert.equal(edgeCheck.hasVoiceDivSvg, true, '播放键为纯 div+svg（无 button/role=button）且含波形与 0:05 时必须识别为语音条并挂上转写入口');
    assert.equal(edgeCheck.hasVoiceSelf, false, '自己右对齐的 div+svg 语音条绝不能误挂');
    assert.ok(edgeCheck.roleBtnTrans.includes('【中文译文】'), 'role="button" 内气泡点小眼睛应正常译出中文');
    assert.ok(edgeCheck.linkTrans.includes('【中文译文】'), 'a[href] 内气泡点小眼睛应正常译出中文');
    assert.equal(edgeCheck.edgeEvents.roleBtnClicks, 0, '点击小眼睛不得冒泡触发外层 role="button"');
    assert.equal(edgeCheck.edgeEvents.linkClicks, 0, '点击小眼睛不得冒泡触发外层 a[href]');
    assert.equal(edgeCheck.diagVisible, true, '面板底部的扫描诊断行必须可见');
    assert.ok(edgeCheck.diagFontSize <= 12, '诊断行字号应很小（<=12px）');
    assert.equal(edgeCheck.overlapsAnyButton, false, '诊断行绝不能遮挡面板原有任何按钮');
    assert.ok(edgeCheck.diagText.includes('文字 3') && edgeCheck.diagText.includes('语音 1'), `诊断行应准确汇报文字 3 与语音 1，实际: ${edgeCheck.diagText}`);
    assert.equal(edgeCheck.panelHasForbidden, false, '面板内不得出现任何禁止文案');

    // === 场景 22：Open Shadow Root 内的对方英文气泡、语音条与底部输入框 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/i/chat/v033-shadow` });
    await new Promise((r) => setTimeout(r, 480));

    const shadowCheck = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const sr = document.getElementById('shadow-chat-host').shadowRoot;
      const wPeer = sr.getElementById('sr-row-peer-text')?.querySelector('[data-xec="text-controls"]');
      const wSelf = sr.getElementById('sr-row-self-text')?.querySelector('[data-xec="text-controls"]');
      const vPeer = sr.getElementById('sr-row-peer-voice')?.querySelector('[data-xec="voice-controls"]');
      const sidebarWidgets = document.getElementById('shadow-page-sidebar').querySelectorAll('[data-xec]').length;

      // 点开 shadow 内气泡小眼睛 + 单条语音转写
      wPeer?.shadowRoot?.querySelector('[data-action="toggle-translation"]')?.click();
      await new Promise((r) => setTimeout(r, 80));
      const peerTrans = wPeer?.shadowRoot?.querySelector('[data-role="translation"]')?.textContent || '';

      vPeer?.shadowRoot?.querySelector('[data-action="transcribe"]')?.click();
      await new Promise((r) => setTimeout(r, 140));
      const voiceTranscript = vPeer?.shadowRoot?.querySelector('[data-role="transcript"]')?.textContent || '';

      // 动态向 open shadow root 内追加对方英文气泡，应被 Shadow MutationObserver 自动捕获并挂载
      const dynRow = document.createElement('div');
      dynRow.className = 'row peer';
      dynRow.id = 'sr-row-dynamic';
      dynRow.innerHTML = '<div class="bubble"><span>Just sent you the calendar invite!</span></div>';
      sr.getElementById('sr-scroll').appendChild(dynRow);
      await new Promise((r) => setTimeout(r, 260));
      const dynAttached = Boolean(sr.getElementById('sr-row-dynamic')?.querySelector('[data-xec="text-controls"]'));

      // 面板填入 open shadow root 内的底部输入框（绝不自动发送）
      const panelRoot = document.getElementById('x-english-companion-root').shadowRoot;
      panelRoot.getElementById('xec-launcher').click();
      panelRoot.getElementById('xec-input').value = '好的，我已经准备好演示了';
      panelRoot.getElementById('xec-translate-btn').click();
      await new Promise((r) => setTimeout(r, 80));
      panelRoot.getElementById('xec-insert-btn').click();
      await new Promise((r) => setTimeout(r, 80));
      const composerValue = sr.getElementById('sr-composer-input').textContent.trim();
      const diagText = panelRoot.getElementById('xec-scan-diag').textContent.trim();
      const stats = window.__XEC_TEST_HOOKS__.getLastScanStats();

      return {
        hasPeerText: Boolean(wPeer),
        hasSelfText: Boolean(wSelf),
        hasPeerVoice: Boolean(vPeer),
        sidebarWidgets,
        peerTrans,
        voiceTranscript,
        dynAttached,
        composerValue,
        guards: window.__TEST_GUARDS__,
        diagText,
        stats
      };
    })()`);

    assert.equal(shadowCheck.hasPeerText, true, 'open shadow root 内的对方英文气泡必须挂上四控件');
    assert.equal(shadowCheck.hasSelfText, false, 'open shadow root 内的自己蓝底消息绝不能误挂');
    assert.equal(shadowCheck.hasPeerVoice, true, 'open shadow root 内的对方语音条必须挂上转写入口');
    assert.equal(shadowCheck.sidebarWidgets, 0, '宿主页左侧会话列表必须保持 0 控件');
    assert.ok(shadowCheck.peerTrans.includes('【中文译文】'), 'open shadow root 内气泡小眼睛应正常翻译');
    assert.ok(shadowCheck.voiceTranscript.includes('open shadow root'), 'open shadow root 内语音条应正常单条转写');
    assert.equal(shadowCheck.dynAttached, true, 'open shadow root 内动态新增的对方消息应自动挂载');
    assert.equal(shadowCheck.composerValue, 'Yes, I am ready for the demo.', '面板填入应能跨入 open shadow root 写入输入框');
    assert.equal(shadowCheck.guards.sendClicks, 0, 'open shadow root 填入绝不自动发送');
    assert.equal(shadowCheck.guards.enterEvents, 0, 'open shadow root 填入绝不触发 Enter');
    assert.ok(shadowCheck.stats.shadowRootsEntered >= 1 && shadowCheck.diagText.includes('shadow:'), `诊断行应汇报进入 shadow root，实际: ${shadowCheck.diagText}`);

    // === 场景 23：同源 iframe 内的对方英文气泡、语音条与底部输入框 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/i/chat/v033-iframe` });
    await new Promise((r) => setTimeout(r, 600));

    const iframeCheck = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const iframe = document.getElementById('chat-iframe');
      const idoc = iframe.contentDocument;
      const iwin = iframe.contentWindow;

      const wPeer = idoc.getElementById('iframe-row-peer-text')?.querySelector('[data-xec="text-controls"]');
      const wSelf = idoc.getElementById('iframe-row-self-text')?.querySelector('[data-xec="text-controls"]');
      const vPeer = idoc.getElementById('iframe-row-peer-voice')?.querySelector('[data-xec="voice-controls"]');
      const sidebarWidgets = document.getElementById('iframe-host-sidebar').querySelectorAll('[data-xec]').length;
      const iframePanelCount = idoc.querySelectorAll('#x-english-companion-root').length;

      wPeer?.shadowRoot?.querySelector('[data-action="toggle-translation"]')?.click();
      await new Promise((r) => setTimeout(r, 80));
      const peerTrans = wPeer?.shadowRoot?.querySelector('[data-role="translation"]')?.textContent || '';

      vPeer?.shadowRoot?.querySelector('[data-action="transcribe"]')?.click();
      await new Promise((r) => setTimeout(r, 140));
      const voiceTranscript = vPeer?.shadowRoot?.querySelector('[data-role="transcript"]')?.textContent || '';

      // 顶层面板填入同源 iframe 内的底部输入框（绝不自动发送）
      const panelRoot = document.getElementById('x-english-companion-root').shadowRoot;
      panelRoot.getElementById('xec-launcher').click();
      panelRoot.getElementById('xec-input').value = '好的，提前 15 分钟没问题';
      panelRoot.getElementById('xec-translate-btn').click();
      await new Promise((r) => setTimeout(r, 80));
      panelRoot.getElementById('xec-insert-btn').click();
      await new Promise((r) => setTimeout(r, 80));
      const composerValue = idoc.getElementById('iframe-composer-input').textContent.trim();
      const diagText = panelRoot.getElementById('xec-scan-diag').textContent.trim();
      const stats = window.__XEC_TEST_HOOKS__.getLastScanStats();

      return {
        hasPeerText: Boolean(wPeer),
        hasSelfText: Boolean(wSelf),
        hasPeerVoice: Boolean(vPeer),
        sidebarWidgets,
        iframePanelCount,
        peerTrans,
        voiceTranscript,
        composerValue,
        iframeGuards: iwin.__IFRAME_GUARDS__,
        diagText,
        stats
      };
    })()`);

    assert.equal(iframeCheck.hasPeerText, true, '同源 iframe 内的对方英文气泡必须挂上四控件');
    assert.equal(iframeCheck.hasSelfText, false, '同源 iframe 内的自己蓝底消息绝不能误挂');
    assert.equal(iframeCheck.hasPeerVoice, true, '同源 iframe 内的对方语音条必须挂上转写入口');
    assert.equal(iframeCheck.sidebarWidgets, 0, '顶层左侧会话列表必须保持 0 控件');
    assert.equal(iframeCheck.iframePanelCount, 0, '同源 iframe 内不应重复挂载悬浮面板');
    assert.ok(iframeCheck.peerTrans.includes('【中文译文】'), '同源 iframe 内气泡小眼睛应正常翻译');
    assert.ok(iframeCheck.voiceTranscript.includes('same-origin iframe'), '同源 iframe 内语音条应正常单条转写');
    assert.equal(iframeCheck.composerValue, 'Sure, 15 minutes earlier works for me.', '顶层面板填入应能跨入同源 iframe 写入底部输入框');
    assert.equal(iframeCheck.iframeGuards.sendClicks, 0, '同源 iframe 填入绝不自动发送');
    assert.equal(iframeCheck.iframeGuards.enterEvents, 0, '同源 iframe 填入绝不触发 Enter');
    assert.equal(iframeCheck.stats.sameOriginIframes, 1, '扫描统计应记录进入 1 个同源 iframe');
    assert.ok(iframeCheck.diagText.includes('iframe:1'), `诊断行应汇报进入同源 iframe，实际: ${iframeCheck.diagText}`);

    // === 场景 24（v0.4.0）：主世界媒体钩子自动静音抓脱离 DOM 的 new Audio(blob) 语音、纯链接过滤、本地翻译自动兜底 DeepSeek、面板拖动 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/i/chat/v040-media` });
    await new Promise((r) => setTimeout(r, 450));

    const v040Check = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const textWidget = document.getElementById('v040-row-text').querySelector('[data-xec="text-controls"]');
      const bareLinkWidget = document.getElementById('v040-row-barelink').querySelector('[data-xec="text-controls"]');
      const voiceWidget = document.getElementById('v040-row-voice-detached').querySelector('[data-xec="voice-controls"]');

      // 1) 本地 Translator 不可用但已填 DeepSeek Key：点小眼睛自动兜底外部翻译
      textWidget.shadowRoot.querySelector('[data-action="toggle-translation"]').click();
      await new Promise((r) => setTimeout(r, 120));
      const fallbackZh = textWidget.shadowRoot.querySelector('[data-role="translation"]').textContent;
      const translateMsg = window.__MOCK_STATE__.runtimeMessages.find((m) => m.type === 'xec:translate');

      // 2) 无 <audio> DOM 语音条：直接点「转写语音为英文」触发自动静音点击播放并捕获 detached new Audio(blob)
      const tBtn = voiceWidget.shadowRoot.querySelector('[data-action="transcribe"]');
      tBtn.click();
      for (let i = 0; i < 40 && tBtn.disabled; i++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      const transcript = voiceWidget.shadowRoot.querySelector('[data-role="transcript"]').textContent;
      const transcribeMsg = window.__MOCK_STATE__.runtimeMessages.find((m) => m.type === 'xec:transcribeAudio');

      // 3) 面板拖动：打开面板，拖动标题栏，校验位置变化且保存到本机 storage
      const panelHost = document.getElementById('x-english-companion-root');
      const panelShadow = panelHost.shadowRoot;
      panelShadow.getElementById('xec-launcher').click();
      const head = panelShadow.querySelector('.head');
      const beforeRight = parseFloat(panelHost.style.right) || 18;
      const beforeBottom = parseFloat(panelHost.style.bottom) || 18;
      head.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 600, clientY: 500 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 520, clientY: 420 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 520, clientY: 420 }));
      await new Promise((r) => setTimeout(r, 40));
      const afterRight = parseFloat(panelHost.style.right);
      const afterBottom = parseFloat(panelHost.style.bottom);

      return {
        hasTextWidget: Boolean(textWidget),
        hasBareLinkWidget: Boolean(bareLinkWidget),
        hasVoiceWidget: Boolean(voiceWidget),
        fallbackZh,
        translateFallbackFlag: Boolean(translateMsg?.fallback),
        playTriggered: window.__V040_PLAY_COUNT__,
        transcript,
        transcribeHasBase64: Boolean(transcribeMsg?.audioBase64),
        transcribeMime: transcribeMsg?.mimeType || '',
        beforeRight,
        beforeBottom,
        afterRight,
        afterBottom,
        savedPos: window.__MOCK_STATE__.storage.panelPos || null
      };
    })()`);

    assert.equal(v040Check.hasTextWidget, true, 'v0.4.0 正常英文消息应挂载学习控件');
    assert.equal(v040Check.hasBareLinkWidget, false, 'v0.4.0 无协议纯链接（onlyfans.com/...）不应挂载学习控件');
    assert.equal(v040Check.hasVoiceWidget, true, 'v0.4.0 无 <audio> DOM 语音条应挂载转写入口');
    assert.ok(v040Check.fallbackZh.includes('【DeepSeek兜底译文】'), '本地翻译不可用且已填 DeepSeek Key 时应自动兜底');
    assert.equal(v040Check.translateFallbackFlag, true, '自动兜底应带 fallback: true 标记');
    assert.ok(v040Check.playTriggered >= 1, '直接点转写应自动触发该条语音播放键以捕获音频');
    assert.ok(v040Check.transcript.includes('quick voice note'), `脱离 DOM 的 new Audio(blob) 语音应成功转写，实际: ${v040Check.transcript}`);
    assert.equal(v040Check.transcribeHasBase64, true, '转写请求应包含音频 base64 数据');
    assert.equal(v040Check.transcribeMime, 'audio/wav', 'DeepSeek 转写应送出合规 audio/wav');
    assert.ok(v040Check.afterRight > v040Check.beforeRight, '向左拖动标题栏后 panel right 应增大');
    assert.ok(v040Check.afterBottom > v040Check.beforeBottom, '向上拖动标题栏后 panel bottom 应增大');
    assert.ok(v040Check.savedPos && v040Check.savedPos.right === v040Check.afterRight, '拖动后的面板位置应保存到本机 storage');

    // === 场景 25（v0.5.0）：语法追问问答框 + 划词即查浮卡 + 收藏 #标签 分类筛选 + DeepSeek 神经网络朗读 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/i/chat/v050-learning` });
    await new Promise((r) => setTimeout(r, 450));

    const v050Check = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const w = document.getElementById('v050-row-1').querySelector('[data-xec="text-controls"]');

      // 1) 点「解析」并在内联追问框里按回车提问（绝不冒泡给 X）
      w.shadowRoot.querySelector('[data-action="toggle-grammar"]').click();
      await new Promise((r) => setTimeout(r, 120));
      const qaInput = w.shadowRoot.querySelector('[data-role="grammar-qa-input"]');
      qaInput.value = 'way more 和 much more 有啥区别？';
      qaInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 120));
      const qaMsgs = [...w.shadowRoot.querySelectorAll('[data-role="grammar-qa-list"] .qa-msg')].map((el) => el.textContent);

      // 2) 划词选中 "personal" -> 弹出划词即查卡片 -> 点朗读(触发 DeepSeek TTS) & 点收藏(自动带 #生词)
      const span = document.getElementById('v050-span-1');
      const textNode = span.firstChild;
      const idx = textNode.nodeValue.indexOf('personal');
      const range = document.createRange();
      range.setStart(textNode, idx);
      range.setEnd(textNode, idx + 'personal'.length);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      span.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      await new Promise((r) => setTimeout(r, 160));

      const pop = document.getElementById('xec-selection-popover');
      const popTerm = pop?.shadowRoot?.querySelector('[data-role="term"]')?.textContent || '';
      const popMeta = pop?.shadowRoot?.querySelector('[data-role="meta"]')?.textContent || '';
      const popMeaning = pop?.shadowRoot?.querySelector('[data-role="meaning"]')?.textContent || '';
      pop?.shadowRoot?.querySelector('[data-action="speak"]')?.click();
      await new Promise((r) => setTimeout(r, 60));
      pop?.shadowRoot?.querySelector('[data-action="save"]')?.click();
      await new Promise((r) => setTimeout(r, 80));

      // 2B) 回归验证：在语法解析卡片 Shadow DOM 内划选 "way more" 也能弹出划词卡片
      const grammarTextEl = w.shadowRoot.querySelector('.grammar-text');
      const gNode = grammarTextEl?.firstChild;
      let grammarLookupTerm = '';
      if (gNode && gNode.nodeValue && gNode.nodeValue.includes('way')) {
        const gIdx = gNode.nodeValue.indexOf('way');
        const gRange = document.createRange();
        gRange.setStart(gNode, gIdx);
        gRange.setEnd(gNode, gIdx + 'way'.length);
        const gSel = w.shadowRoot.getSelection ? w.shadowRoot.getSelection() : window.getSelection();
        gSel.removeAllRanges();
        gSel.addRange(gRange);
        grammarTextEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true, button: 0, clientX: 200, clientY: 200 }));
        await new Promise((r) => setTimeout(r, 140));
        grammarLookupTerm = document.getElementById('xec-selection-popover')?.shadowRoot?.querySelector('[data-role="term"]')?.textContent || '';
      }

      // 3) 打开面板 -> 收藏列表 -> 给 personal 添加自定义 #口语 标签 -> 点 #口语 筛选
      const panelShadow = document.getElementById('x-english-companion-root').shadowRoot;
      panelShadow.getElementById('xec-launcher').click();
      panelShadow.querySelector('[data-panel-tab="saved"]').click();
      await new Promise((r) => setTimeout(r, 80));

      const firstCard = panelShadow.querySelector('#xec-saved-list .saved-card');
      firstCard.querySelector('[data-action="toggle-tag-editor"]').click();
      const customInput = firstCard.querySelector('[data-role="tag-custom-input"]');
      customInput.value = '#口语';
      firstCard.querySelector('[data-action="confirm-tag"]').click();
      await new Promise((r) => setTimeout(r, 80));

      const tagBarBtns = [...panelShadow.querySelectorAll('#xec-saved-tag-bar .tag-filter-btn')].map((b) => b.textContent);
      const oralFilterBtn = [...panelShadow.querySelectorAll('#xec-saved-tag-bar .tag-filter-btn')].find((b) => b.dataset.tagFilter === '口语');
      oralFilterBtn?.click();
      await new Promise((r) => setTimeout(r, 40));
      const filteredCount = panelShadow.querySelectorAll('#xec-saved-list .saved-card').length;

      return {
        hasQaInput: Boolean(qaInput),
        qaMsgs,
        leakedEnter: window.__V050_LEAKED_ENTER__,
        hasPopover: Boolean(pop),
        popTerm,
        popMeta,
        popMeaning,
        grammarLookupTerm,
        ttsCalled: window.__MOCK_STATE__.runtimeMessages.some((m) => m.type === 'xec:synthesizeSpeech'),
        savedItems: window.__MOCK_STATE__.storage.savedItems,
        tagBarBtns,
        filteredCount
      };
    })()`);

    assert.equal(v050Check.hasQaInput, true, '语法解析卡片内应渲染追问输入框');
    assert.ok(v050Check.qaMsgs.some((m) => m.includes('比 much more 更口语')), '语法追问应显示 AI 回答');
    assert.equal(v050Check.leakedEnter, 0, '在语法追问框按 Enter 绝不能冒泡到 X 页面');
    assert.equal(v050Check.hasPopover, true, '划选英文生词应弹出划词即查卡片');
    assert.equal(v050Check.popTerm, 'personal');
    assert.equal(v050Check.grammarLookupTerm, 'way', '在语法解析卡片 Shadow DOM 内划选英文词也应弹出划词卡片');
    assert.ok(v050Check.popMeta.includes('/ˈpɜːrsənl/'), '划词卡片应展示音标');
    assert.ok(v050Check.popMeaning.includes('私人的'), '划词卡片应展示中文释义');
    assert.equal(v050Check.ttsCalled, true, '已配置 DeepSeek Key 时朗读应优先调用 DeepSeek 神经网络 TTS');
    assert.equal(v050Check.savedItems.length, 1, '划词卡片点击收藏应保存到本机');
    assert.ok(v050Check.savedItems[0].tags.includes('生词'), '划词收藏应自动带 #生词 标签');
    assert.ok(v050Check.savedItems[0].tags.includes('口语'), '添加自定义 #口语 标签应持久化');
    assert.ok(v050Check.tagBarBtns.some((t) => t.includes('#生词')) && v050Check.tagBarBtns.some((t) => t.includes('#口语')), '收藏列表顶部应展示 #标签 筛选条');
    assert.equal(v050Check.filteredCount, 1, '点击 #口语 筛选后应准确筛选出对应收藏');

    // === 场景 26（v0.6.0）：译聊 X · FluentX 品牌 + 日语母语界面 + 切换学习泰语动态重扫 ===
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/i/chat/v060-multilang` });
    await new Promise((r) => setTimeout(r, 450));

    const v060Check = await cdp.eval(`(async () => {
      window.__XEC_TEST_HOOKS__.scanNow();
      const panelShadow = document.getElementById('x-english-companion-root').shadowRoot;
      const jaTranslateBtn = panelShadow.getElementById('xec-translate-btn').textContent;
      const jaDirNatLrn = panelShadow.getElementById('xec-dir-nat-lrn').textContent;
      const enWidgetWhenLearningEn = Boolean(document.getElementById('v060-row-en').querySelector('[data-xec="text-controls"]'));
      const thWidgetWhenLearningEn = Boolean(document.getElementById('v060-row-th').querySelector('[data-xec="text-controls"]'));

      // 切换为中文母语 + 学习泰语 -> 自动重扫，品牌标题显示 译聊 X · FluentX，泰语气泡挂上控件
      await window.chrome.storage.local.set({
        settings: { nativeLang: 'zh', learningLang: 'th', deepseekApiKey: 'shared-ds-key-v060' }
      });
      await new Promise((r) => setTimeout(r, 220));
      window.__XEC_TEST_HOOKS__.scanNow();

      const zhBrandTitle = panelShadow.getElementById('xec-panel-title').textContent;
      const zhDirNatLrn = panelShadow.getElementById('xec-dir-nat-lrn').textContent;
      const thWidgetWhenLearningTh = Boolean(document.getElementById('v060-row-th').querySelector('[data-xec="text-controls"]'));

      return {
        jaTranslateBtn,
        jaDirNatLrn,
        enWidgetWhenLearningEn,
        thWidgetWhenLearningEn,
        zhBrandTitle,
        zhDirNatLrn,
        thWidgetWhenLearningTh
      };
    })()`);

    assert.equal(v060Check.jaTranslateBtn, '翻訳', '母语设为日语时面板按钮应切换为日文「翻訳」');
    assert.equal(v060Check.jaDirNatLrn, '日 → EN', '方向按钮应动态显示 日 → EN');
    assert.equal(v060Check.enWidgetWhenLearningEn, true, '学习英语时英文气泡应挂载控件');
    assert.equal(v060Check.thWidgetWhenLearningEn, false, '学习英语时泰语气泡不应误挂');
    assert.equal(v060Check.zhBrandTitle, '译聊 X · FluentX', '中文界面面板标题应为 译聊 X · FluentX');
    assert.equal(v060Check.zhDirNatLrn, '中 → ไทย', '学习泰语时方向按钮应显示 中 → ไทย');
    assert.equal(v060Check.thWidgetWhenLearningTh, true, '学习泰语时泰语气泡必须挂载控件');

    console.log('PASS headless Chrome DOM fixture tests (26/26 scenarios verified, incl. v0.6.0 FluentX multilang/Edge)');
  } finally {
    cdp?.close();
    if (chrome.exitCode === null) {
      chrome.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try { chrome.kill('SIGKILL'); } catch {}
          resolve();
        }, 3000);
        chrome.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    server.close();
    try {
      fs.rmSync(tempProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL headless Chrome fixture test:', err);
  process.exit(1);
});
