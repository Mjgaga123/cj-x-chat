import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  DEEPSEEK_ASR_ENDPOINT,
  DEEPSEEK_BASE_URL,
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_MAX_AUDIO_BYTES,
  DEEPSEEK_TTS_ENDPOINT,
  DEFAULT_SETTINGS as PROVIDER_DEFAULT_SETTINGS,
  analyzeGrammarWithApi,
  askGrammarFollowUpWithApi,
  inspectDeepSeekAudio,
  lookupSelectionWithApi,
  normalizeSettings,
  parseGrammarResponse,
  synthesizeSpeechWithDeepSeek,
  transcribeWithProvider,
  translateWithExternalApi
} from '../extension/background/providers.js';

const require = createRequire(import.meta.url);
const I18n = require('../extension/core/i18n.js');
const Logic = require('../extension/core/logic.js');
const Translator = require('../extension/core/translator.js');

// 1. 路径匹配测试
assert.equal(Logic.isChatPath('/messages'), true);
assert.equal(Logic.isChatPath('/messages/123456-789012'), true);
assert.equal(Logic.isChatPath('/i/chat'), true);
assert.equal(Logic.isChatPath('/i/chat/thread-42'), true);
assert.equal(Logic.isChatPath('/chat'), true);
assert.equal(Logic.isChatPath('/chat/99'), true);
assert.equal(Logic.isChatPath('/home'), false);
assert.equal(Logic.isChatPath('/messages_archive'), false);
assert.equal(Logic.isChatPath('/'), false);

// 2. 英文消息识别测试
assert.equal(Logic.isIncomingEnglishText('Hey, are you free to hop on a quick call tomorrow?'), true);
assert.equal(Logic.isIncomingEnglishText('Sounds good! 😊'), true);
assert.equal(Logic.isIncomingEnglishText('你好，明天有空开会吗？'), false);
assert.equal(Logic.isIncomingEnglishText('OK，明天见！'), false);
assert.equal(Logic.isIncomingEnglishText('https://example.com/some-english-slug'), false);
assert.equal(Logic.isIncomingEnglishText('Seen'), false);
assert.equal(Logic.isIncomingEnglishText('12:45 PM'), false);

// 3. 互译方向判断测试
assert.deepEqual(Logic.detectTranslateDirection('我明天下午三点有空', 'auto'), {
  source: 'zh',
  target: 'en',
  resolvedBy: 'auto'
});
assert.deepEqual(Logic.detectTranslateDirection('I am free at 3pm tomorrow.', 'auto'), {
  source: 'en',
  target: 'zh',
  resolvedBy: 'auto'
});
assert.deepEqual(Logic.detectTranslateDirection('Hello', 'zh-en'), {
  source: 'zh',
  target: 'en',
  resolvedBy: 'manual'
});
assert.deepEqual(Logic.detectTranslateDirection('你好', 'en-zh'), {
  source: 'en',
  target: 'zh',
  resolvedBy: 'manual'
});

// 4. 蓝色气泡判定
assert.equal(Logic.isOutgoingAccentBlue('rgb(29, 155, 240)'), true);
assert.equal(Logic.isOutgoingAccentBlue('rgb(239, 243, 244)'), false);
assert.equal(Logic.isOutgoingAccentBlue('rgb(47, 51, 54)'), false);

// 5. 转写服务商可替换接口测试
await assert.rejects(
  () =>
    transcribeWithProvider({
      audioBytes: new Uint8Array([1, 2, 3]),
      settings: { transcriptionProvider: 'openai', transcriptionKey: '' }
    }),
  (err) => err.message === '未配置转写 Key' && err.code === 'NO_KEY'
);

// Mock OpenAI
{
  let capturedUrl = '';
  let capturedAuth = '';
  const res = await transcribeWithProvider({
    audioBytes: new Uint8Array([10, 20, 30]),
    mimeType: 'audio/mp4',
    filename: 'clip.m4a',
    settings: { transcriptionProvider: 'openai', transcriptionKey: 'test-key-openai' },
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedAuth = init.headers.Authorization;
      return {
        ok: true,
        status: 200,
        json: async () => ({ text: 'Hi from OpenAI voice note.' })
      };
    }
  });
  assert.equal(capturedUrl, 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(capturedAuth, 'Bearer test-key-openai');
  assert.equal(res.text, 'Hi from OpenAI voice note.');
}

// Mock Groq
{
  let capturedUrl = '';
  const res = await transcribeWithProvider({
    audioBytes: new Uint8Array([10, 20, 30]),
    settings: { transcriptionProvider: 'groq', transcriptionKey: 'test-key-groq' },
    fetchImpl: async (url) => {
      capturedUrl = url;
      return {
        ok: true,
        status: 200,
        json: async () => ({ text: 'Fast whisper on Groq.' })
      };
    }
  });
  assert.equal(capturedUrl, 'https://api.groq.com/openai/v1/audio/transcriptions');
  assert.equal(res.text, 'Fast whisper on Groq.');
}

// Mock Deepgram
{
  let capturedUrl = '';
  let capturedAuth = '';
  const res = await transcribeWithProvider({
    audioBytes: new Uint8Array([10, 20, 30]),
    mimeType: 'audio/webm',
    settings: { transcriptionProvider: 'deepgram', transcriptionKey: 'test-key-dg' },
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedAuth = init.headers.Authorization;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: {
            channels: [{ alternatives: [{ transcript: 'Deepgram Nova transcript.' }] }]
          }
        })
      };
    }
  });
  assert.ok(capturedUrl.startsWith('https://api.deepgram.com/v1/listen?'));
  assert.equal(capturedAuth, 'Token test-key-dg');
  assert.equal(res.text, 'Deepgram Nova transcript.');
}

// Mock external text translation
{
  let capturedBody = null;
  const out = await translateWithExternalApi({
    text: '明天见',
    source: 'zh',
    target: 'en',
    settings: {
      externalTranslateKey: 'test-key-tr',
      externalTranslateBaseUrl: 'https://api.openai.com/v1',
      externalTranslateModel: 'gpt-4o-mini'
    },
    fetchImpl: async (_url, init) => {
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: 'See you tomorrow!' } }]
        })
      };
    }
  });
  assert.equal(capturedBody.model, 'gpt-4o-mini');
  assert.equal(out, 'See you tomorrow!');
}

// 6. 语法解析 Key 检查与接口单元测试
assert.equal(Logic.hasGrammarKey({ grammarProvider: 'openai', grammarApiKey: '' }), false);
assert.equal(Logic.hasGrammarKey({ grammarProvider: 'openai', grammarApiKey: '   ' }), false);
assert.equal(Logic.hasGrammarKey({ grammarProvider: 'openai', grammarApiKey: 'demo-grammar-key' }), true);
assert.equal(Logic.hasGrammarKey({ deepseekApiKey: '' }), false);
assert.equal(Logic.hasGrammarKey({ deepseekApiKey: 'demo-ds-key' }), true);
assert.equal(Logic.hasGrammarKey({ grammarProvider: 'deepseek', deepseekApiKey: '', grammarApiKey: 'old-oa-key' }), false);

await assert.rejects(
  () =>
    analyzeGrammarWithApi({
      text: 'Would you like to grab coffee after the meeting?',
      settings: { grammarApiKey: '' }
    }),
  (err) => err.message === '未配置解析 Key' && err.code === 'NO_KEY'
);

{
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedBody = null;
  const parsed = await analyzeGrammarWithApi({
    text: 'Would you like to grab coffee after the meeting?',
    settings: {
      grammarApiKey: 'test-grammar-key',
      grammarBaseUrl: 'https://api.openai.com/v1',
      grammarModel: 'gpt-4o-mini'
    },
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedAuth = init.headers.Authorization;
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  structure: '一般疑问句：Would you like to + 动词原形，用于礼貌发出邀请。',
                  expressions: [
                    { phrase: 'grab coffee', meaning: '一起喝杯咖啡', note: '口语中常代替 drink coffee' }
                  ],
                  summary: '礼貌轻松的职场邀约表达。'
                })
              }
            }
          ]
        })
      };
    }
  });
  assert.equal(capturedUrl, 'https://api.openai.com/v1/chat/completions');
  assert.equal(capturedAuth, 'Bearer test-grammar-key');
  assert.equal(capturedBody.model, 'gpt-4o-mini');
  assert.ok(parsed.structure.includes('Would you like to'));
  assert.equal(parsed.expressions.length, 1);
  assert.equal(parsed.expressions[0].phrase, 'grab coffee');
  assert.equal(parsed.expressions[0].meaning, '一起喝杯咖啡');
}

// 容错解析（Markdown JSON 围栏 & 非 JSON 纯文本降级）
{
  const fenced = parseGrammarResponse('```json\n{"structure":"主谓宾结构","expressions":[{"phrase":"run late","meaning":"迟到"}]}\n```');
  assert.equal(fenced.structure, '主谓宾结构');
  assert.equal(fenced.expressions[0].phrase, 'run late');

  const fallback = parseGrammarResponse('这句话是礼貌邀请句型。');
  assert.equal(fallback.structure, '这句话是礼貌邀请句型。');
  assert.deepEqual(fallback.expressions, []);
}

// 7. 生词/句子收藏纯逻辑单元测试（保存、去重、查看、删除）
{
  let list = [];
  const r1 = Logic.upsertSavedItem(list, {
    text: 'Would you like to grab coffee?',
    note: '要不要一起喝杯咖啡？',
    kind: 'sentence'
  });
  assert.equal(r1.added, true);
  assert.equal(r1.items.length, 1);
  list = r1.items;

  const r2 = Logic.upsertSavedItem(list, {
    text: 'grab coffee',
    note: '一起喝杯咖啡',
    kind: 'phrase',
    sourceSentence: 'Would you like to grab coffee?'
  });
  assert.equal(r2.added, true);
  assert.equal(r2.items.length, 2);
  list = r2.items;

  assert.equal(Logic.isTextSaved(list, 'GRAB   COFFEE'), true);
  assert.equal(Logic.isTextSaved(list, 'something else'), false);

  // 重复收藏同词句应合并更新而不是重复堆叠
  const rDup = Logic.upsertSavedItem(list, {
    text: 'grab coffee',
    note: '口语：喝杯咖啡',
    kind: 'phrase'
  });
  assert.equal(rDup.added, false);
  assert.equal(rDup.updated, true);
  assert.equal(rDup.items.length, 2);
  assert.equal(rDup.items[0].note, '口语：喝杯咖啡');
  list = rDup.items;

  // 按 ID 删除
  const targetId = list[0].id;
  const rDel1 = Logic.removeSavedItem(list, targetId);
  assert.equal(rDel1.removed, true);
  assert.equal(rDel1.items.length, 1);
  assert.equal(Logic.isTextSaved(rDel1.items, 'grab coffee'), false);

  // 按文本删除
  const rDel2 = Logic.removeSavedItem(rDel1.items, 'Would you like to grab coffee?');
  assert.equal(rDel2.removed, true);
  assert.equal(rDel2.items.length, 0);
}

// 8. v0.3.1 DeepSeek 默认配置、共享 Key 与历史 storage 保护测试
{
  assert.equal(Logic.DEFAULT_SETTINGS.translationEngine, 'local', '文字翻译引擎默认必须保持 Chrome 本地');
  assert.equal(Logic.DEFAULT_SETTINGS.externalTranslateProvider, 'deepseek');
  assert.equal(Logic.DEFAULT_SETTINGS.externalTranslateBaseUrl, 'https://api.deepseek.com');
  assert.equal(Logic.DEFAULT_SETTINGS.externalTranslateModel, 'deepseek-flash');
  assert.equal(Logic.DEFAULT_SETTINGS.grammarProvider, 'deepseek');
  assert.equal(Logic.DEFAULT_SETTINGS.grammarBaseUrl, 'https://api.deepseek.com');
  assert.equal(Logic.DEFAULT_SETTINGS.grammarModel, 'deepseek-flash');
  assert.equal(Logic.DEFAULT_SETTINGS.transcriptionProvider, 'deepseek');
  assert.equal(Logic.DEFAULT_SETTINGS.deepseekApiKey, '');

  assert.equal(PROVIDER_DEFAULT_SETTINGS.translationEngine, 'local');
  assert.equal(PROVIDER_DEFAULT_SETTINGS.externalTranslateBaseUrl, DEEPSEEK_BASE_URL);
  assert.equal(PROVIDER_DEFAULT_SETTINGS.externalTranslateModel, DEEPSEEK_DEFAULT_MODEL);
  assert.equal(PROVIDER_DEFAULT_SETTINGS.grammarBaseUrl, DEEPSEEK_BASE_URL);
  assert.equal(PROVIDER_DEFAULT_SETTINGS.grammarModel, DEEPSEEK_DEFAULT_MODEL);
  assert.equal(PROVIDER_DEFAULT_SETTINGS.transcriptionProvider, 'deepseek');

  // storage 无项时走 DeepSeek 默认；已有明确保存的服务商与 Key 不被覆盖
  const fresh = normalizeSettings({});
  assert.equal(fresh.transcriptionProvider, 'deepseek');
  assert.equal(fresh.externalTranslateProvider, 'deepseek');
  assert.equal(fresh.grammarProvider, 'deepseek');

  const preserved = normalizeSettings({
    transcriptionProvider: 'deepgram',
    transcriptionKey: 'saved-dg-key',
    grammarBaseUrl: 'https://api.openai.com/v1',
    grammarModel: 'gpt-4o-mini',
    grammarApiKey: 'saved-oa-grammar-key'
  });
  assert.equal(preserved.transcriptionProvider, 'deepgram', '不得覆盖用户已明确保存的转写服务商');
  assert.equal(preserved.transcriptionKey, 'saved-dg-key', '不得清空已保存的 Key');
  assert.equal(preserved.grammarProvider, 'openai', '兼容旧版已保存 OpenAI 解析配置');
  assert.equal(preserved.grammarApiKey, 'saved-oa-grammar-key');
}

// 9. DeepSeek 对话接口（外部翻译 & 语法解析）默认地址、模型与共享 Key
{
  let called = 0;
  await assert.rejects(
    () =>
      translateWithExternalApi({
        text: 'Hello',
        source: 'en',
        target: 'zh',
        settings: { deepseekApiKey: '', externalTranslateKey: 'unused-other-key' },
        fetchImpl: async () => {
          called++;
          return { ok: true, status: 200, json: async () => ({}) };
        }
      }),
    (err) => err.code === 'NO_KEY' && err.message.includes('未配置外部翻译 Key')
  );
  assert.equal(called, 0, 'DeepSeek Key 为空时不得发外部翻译请求');

  let trUrl = '';
  let trAuth = '';
  let trBody = null;
  const translated = await translateWithExternalApi({
    text: '你好',
    source: 'zh',
    target: 'en',
    settings: { deepseekApiKey: 'shared-ds-key' },
    fetchImpl: async (url, init) => {
      trUrl = url;
      trAuth = init.headers.Authorization;
      trBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: 'Hello!' } }] })
      };
    }
  });
  assert.equal(trUrl, 'https://api.deepseek.com/chat/completions', '对话地址应为 https://api.deepseek.com/chat/completions，不拼多余 /v1');
  assert.equal(trAuth, 'Bearer shared-ds-key');
  assert.equal(trBody.model, 'deepseek-flash');
  assert.equal(translated, 'Hello!');

  let grUrl = '';
  let grAuth = '';
  let grBody = null;
  const gr = await analyzeGrammarWithApi({
    text: 'Keep me posted.',
    settings: { deepseekApiKey: 'shared-ds-key' },
    fetchImpl: async (url, init) => {
      grUrl = url;
      grAuth = init.headers.Authorization;
      grBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  structure: '祈使句：Keep + 宾语 + 过去分词作宾补。',
                  expressions: [{ phrase: 'keep me posted', meaning: '随时告诉我最新进展', note: '常用口语' }]
                })
              }
            }
          ]
        })
      };
    }
  });
  assert.equal(grUrl, 'https://api.deepseek.com/chat/completions');
  assert.equal(grAuth, 'Bearer shared-ds-key');
  assert.equal(grBody.model, 'deepseek-flash');
  assert.equal(gr.expressions[0].phrase, 'keep me posted');
}

// 10. DeepSeek 语音专用接口（POST https://api.deepseek.com/v1/tools/asr，multipart 字段 file，返回 JSON.text）与格式/时长/体积限制
{
  // 10.1 生成合法 16-bit PCM WAV（1 秒 16kHz 单声道）
  const wav1s = Logic.encodeMonoPcm16Wav(new Float32Array(16000), 16000);
  const wavCheck = inspectDeepSeekAudio(wav1s, 'audio/wav');
  assert.equal(wavCheck.ok, true);
  assert.equal(wavCheck.format, 'wav-pcm16');

  // 10.2 缺 Key 拦截且不发请求
  let fetchCount = 0;
  await assert.rejects(
    () =>
      transcribeWithProvider({
        audioBytes: wav1s,
        mimeType: 'audio/wav',
        settings: { deepseekApiKey: '', transcriptionKey: 'some-other-key' },
        fetchImpl: async () => {
          fetchCount++;
          return { ok: true, status: 200, json: async () => ({ text: 'should not happen' }) };
        }
      }),
    (err) => err.message === '未配置转写 Key' && err.code === 'NO_KEY'
  );
  assert.equal(fetchCount, 0);

  // 10.3 合法 WAV 请求 DeepSeek 专用 ASR 接口
  let asrUrl = '';
  let asrMethod = '';
  let asrAuth = '';
  let formFieldNames = [];
  let fileField = null;
  const dsRes = await transcribeWithProvider({
    audioBytes: wav1s,
    mimeType: 'audio/wav',
    filename: 'voice.wav',
    settings: { deepseekApiKey: 'shared-ds-key' },
    fetchImpl: async (url, init) => {
      asrUrl = url;
      asrMethod = init.method;
      asrAuth = init.headers.Authorization;
      formFieldNames = [...init.body.keys()];
      fileField = init.body.get('file');
      return {
        ok: true,
        status: 200,
        json: async () => ({ text: 'DeepSeek ASR works.' })
      };
    }
  });
  assert.equal(asrUrl, DEEPSEEK_ASR_ENDPOINT);
  assert.equal(asrUrl, 'https://api.deepseek.com/v1/tools/asr');
  assert.ok(!asrUrl.includes('/audio/transcriptions'), '绝不可拼成 OpenAI /v1/audio/transcriptions');
  assert.equal(asrMethod, 'POST');
  assert.equal(asrAuth, 'Bearer shared-ds-key');
  assert.deepEqual(formFieldNames, ['file'], 'multipart 字段名应为 file');
  assert.ok(fileField && fileField.size === wav1s.byteLength);
  assert.equal(dsRes.provider, 'deepseek');
  assert.equal(dsRes.text, 'DeepSeek ASR works.');

  // 10.4 合法 Ogg Opus 可通过校验并调用 DeepSeek ASR
  const oggOpusBytes = new Uint8Array(64);
  oggOpusBytes.set([...Buffer.from('OggS')], 0);
  oggOpusBytes.set([...Buffer.from('OpusHead')], 28);
  const oggCheck = inspectDeepSeekAudio(oggOpusBytes, 'audio/ogg');
  assert.equal(oggCheck.ok, true);
  assert.equal(oggCheck.format, 'ogg-opus');

  // 10.5 不支持的格式（mp4/m4a、webm、mp3、非 16-bit WAV、非 Opus Ogg）必须拒绝且不发网络请求
  const fakeMp4 = new Uint8Array(32);
  fakeMp4.set([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20], 0); // ftypM4A
  let badFetchCalls = 0;
  await assert.rejects(
    () =>
      transcribeWithProvider({
        audioBytes: fakeMp4,
        mimeType: 'audio/mp4',
        filename: 'voice.m4a',
        settings: { deepseekApiKey: 'shared-ds-key' },
        fetchImpl: async () => {
          badFetchCalls++;
          return { ok: true, status: 200, json: async () => ({ text: '' }) };
        }
      }),
    (err) => err.code === 'UNSUPPORTED_AUDIO_FORMAT' && err.message.includes('不被 DeepSeek 语音接口接受')
  );
  assert.equal(badFetchCalls, 0);

  const fakeWebm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01]);
  assert.equal(inspectDeepSeekAudio(fakeWebm, 'audio/webm').code, 'UNSUPPORTED_AUDIO_FORMAT');

  const fakeMp3 = new Uint8Array(32);
  fakeMp3.set([...Buffer.from('ID3')], 0);
  assert.equal(inspectDeepSeekAudio(fakeMp3, 'audio/mpeg').code, 'UNSUPPORTED_AUDIO_FORMAT');

  // 非 16-bit PCM WAV（改为 32-bit float audioFormat=3）
  const floatWav = new Uint8Array(wav1s);
  const floatView = new DataView(floatWav.buffer);
  floatView.setUint16(20, 3, true);
  floatView.setUint16(34, 32, true);
  assert.equal(inspectDeepSeekAudio(floatWav, 'audio/wav').code, 'UNSUPPORTED_AUDIO_FORMAT');

  // 10.6 超过 120 秒必须拒绝
  await assert.rejects(
    () =>
      transcribeWithProvider({
        audioBytes: wav1s,
        mimeType: 'audio/wav',
        durationSeconds: 125,
        settings: { deepseekApiKey: 'shared-ds-key' },
        fetchImpl: async () => {
          badFetchCalls++;
          return { ok: true, status: 200, json: async () => ({ text: '' }) };
        }
      }),
    (err) => err.code === 'AUDIO_TOO_LONG' && err.message.includes('120 秒')
  );

  // 通过 WAV 头部真实 121 秒（121s @ 8kHz 16-bit mono = 1,936,000 bytes < 8 MiB）也必须拒绝
  const longWav = Logic.encodeMonoPcm16Wav(new Float32Array(8000 * 121), 8000);
  assert.equal(inspectDeepSeekAudio(longWav, 'audio/wav').code, 'AUDIO_TOO_LONG');

  // 10.7 超过 8 MiB 必须拒绝
  const tooBig = new Uint8Array(DEEPSEEK_MAX_AUDIO_BYTES + 1);
  assert.equal(inspectDeepSeekAudio(tooBig, 'audio/wav').code, 'AUDIO_TOO_LARGE');
  assert.equal(badFetchCalls, 0);
}

// 11. v0.3.2 无 data-testid 兜底核心纯逻辑测试（非消息文案过滤、颜色/透明度判断、搜索框排除）
{
  assert.equal(Logic.isLikelyNonMessageText('Messages are end-to-end encrypted.'), true);
  assert.equal(Logic.isLikelyNonMessageText('Dec 3, 2026'), true);
  assert.equal(Logic.isLikelyNonMessageText('0:05'), true);
  assert.equal(Logic.isLikelyNonMessageText('0:05 / 0:12'), true);
  assert.equal(Logic.isLikelyNonMessageText('Voice message · 0:06'), true);
  assert.equal(Logic.isLikelyNonMessageText('@alice_dev'), true);
  assert.equal(Logic.isLikelyNonMessageText('View profile'), true);
  assert.equal(Logic.isLikelyNonMessageText('Hey! Did you get a chance to review the proposal?'), false);
  assert.equal(Logic.isLikelyNonMessageText('Sounds good!'), false);

  assert.equal(Logic.isTransparentColor('rgba(0, 0, 0, 0)'), true);
  assert.equal(Logic.isTransparentColor('transparent'), true);
  assert.equal(Logic.isTransparentColor('rgb(239, 243, 244)'), false);
  assert.equal(Logic.colorsDiffer('rgb(239, 243, 244)', 'rgb(255, 255, 255)'), true);
  assert.equal(Logic.colorsDiffer('rgb(255, 255, 255)', 'rgb(255, 255, 255)'), false);

  const mockSearchEl = {
    nodeType: 1,
    type: 'search',
    getAttribute(attr) {
      if (attr === 'aria-label') return 'Search Direct Messages';
      return '';
    },
    closest() {
      return null;
    }
  };
  const mockComposerEl = {
    nodeType: 1,
    getAttribute(attr) {
      if (attr === 'aria-label') return 'Start a new message';
      if (attr === 'role') return 'textbox';
      return '';
    },
    closest() {
      return null;
    }
  };
  assert.equal(Logic.isSearchInput(mockSearchEl), true, '搜索框必须被排除');
  assert.equal(Logic.isSearchInput(mockComposerEl), false, '私信输入框不应被误判为搜索框');
}

// 12. v0.3.3 现代 CSS 颜色解析与扫描诊断摘要纯逻辑测试
{
  assert.deepEqual(Logic.parseRgba('rgb(239 243 244)'), { r: 239, g: 243, b: 244, a: 1 });
  assert.deepEqual(Logic.parseRgba('rgb(29 155 240 / 50%)'), { r: 29, g: 155, b: 240, a: 0.5 });
  assert.equal(Logic.isTransparentColor('rgb(239 243 244 / 0)'), true);
  assert.equal(Logic.isTransparentColor('oklch(0.95 0.01 240)'), false);
  assert.equal(Logic.isTransparentColor('oklch(0.95 0.01 240 / 0)'), true);
  assert.equal(Logic.colorsDiffer('oklch(0.95 0.01 240)', 'rgb(255, 255, 255)'), true);
  assert.equal(Logic.isOutgoingAccentBlue('rgb(29 155 240)'), true);

  const stats = Logic.createScanStats();
  stats.textMounted = 2;
  stats.voiceMounted = 1;
  stats.shadowRootsEntered = 1;
  stats.sameOriginIframes = 1;
  Logic.recordScanExclusion(stats, '自己消息');
  Logic.recordScanExclusion(stats, '自己消息');
  Logic.recordScanExclusion(stats, '非英文');
  const diagText = Logic.formatScanDiagnostics(stats);
  assert.ok(diagText.includes('文字 2'), '诊断行应包含对方文字计数');
  assert.ok(diagText.includes('语音 1'), '诊断行应包含对方语音计数');
  assert.ok(diagText.includes('shadow:1'), '诊断行应展示进入的 shadow 根数');
  assert.ok(diagText.includes('iframe:1'), '诊断行应展示进入的同源 iframe 数');
  assert.ok(diagText.includes('自己消息2'), '诊断行应包含主要排除原因');
  assert.equal(/(复习|闪卡|间隔重复|语速|倍速|口音|慢读)/.test(diagText), false, '诊断行不得包含禁止文案');
}

// 13. v0.4.0 裸域名与无协议链接过滤测试
{
  assert.equal(Logic.isIncomingEnglishText('onlyfans.com/gabbycaivo/c21'), false, '无协议纯链接不应被当成英文消息');
  assert.equal(Logic.isIncomingEnglishText('www.example.org/hello/world'), false, 'www 纯链接不应被当成英文消息');
  assert.equal(Logic.isIncomingEnglishText('x.com/alice/status/123456'), false, '域名+路径纯链接不应被当成英文消息');
  assert.equal(Logic.isIncomingEnglishText('Check out onlyfans.com/abc when you have time'), true, '包含链接的正常英文句子仍应保留');
}

// 14. v0.5.0 收藏 #标签、划词判定、精选美式音色、语法追问、划词查询与 DeepSeek TTS 单元测试
{
  // 14.1 #标签 规范化、合并、更新与筛选
  assert.deepEqual(Logic.normalizeTags(['#口语', '口语', '  #生词  ', '']), ['口语', '生词']);
  let taggedList = [];
  taggedList = Logic.upsertSavedItem(taggedList, { text: 'way more', note: '远远更', kind: 'phrase', tags: ['#口语'] }).items;
  taggedList = Logic.upsertSavedItem(taggedList, { text: 'personal', note: '私人的', kind: 'phrase', tags: ['生词'] }).items;
  taggedList = Logic.updateSavedItemTags(taggedList, 'way more', ['口语', '#地道表达']).items;
  const tagCounts = Logic.collectSavedTags(taggedList);
  assert.ok(tagCounts.some((t) => t.tag === '口语' && t.count === 1));
  assert.ok(tagCounts.some((t) => t.tag === '地道表达' && t.count === 1));
  assert.equal(Logic.filterSavedItems(taggedList, { tag: '#地道表达' }).length, 1);
  assert.equal(Logic.filterSavedItems(taggedList, { query: '#生词' }).length, 1);

  // 14.2 划词候选判定
  assert.equal(Logic.isLookupCandidateText('personal'), true);
  assert.equal(Logic.isLookupCandidateText('way more'), true);
  assert.equal(Logic.isLookupCandidateText('你好世界'), false);
  assert.equal(Logic.isLookupCandidateText('onlyfans.com/abc/123'), false);
  assert.equal(Logic.isLookupCandidateText('one two three four five six seven eight nine ten'), false);

  // 14.3 精选自然美式音色（过滤 macOS 搞怪音色 Albert / Bad News）
  const picked = Translator.pickUsEnglishVoice([
    { name: 'Albert', lang: 'en-US', localService: true },
    { name: 'Bad News', lang: 'en-US', localService: true },
    { name: 'Samantha', lang: 'en-US', localService: true },
    { name: 'Google US English', lang: 'en-US', localService: false }
  ]);
  assert.equal(picked?.name, 'Google US English', '应优先选择 Google US English 并避开 Albert/Bad News');

  const pickedLocal = Translator.pickUsEnglishVoice([
    { name: 'Albert', lang: 'en-US', localService: true },
    { name: 'Bells', lang: 'en-US', localService: true },
    { name: 'Samantha', lang: 'en-US', localService: true }
  ]);
  assert.equal(pickedLocal?.name, 'Samantha', '本地音色应跳过 Albert/Bells 选中 Samantha');

  // 14.4 语法追问接口
  let qaBody = null;
  const qaAns = await askGrammarFollowUpWithApi({
    sentence: 'Lol its like any other site babe just way more personal',
    grammarResult: { structure: '口语省略句', expressions: [{ phrase: 'way more', meaning: '远远更' }] },
    history: [],
    question: 'way more 和 much more 有什么区别？',
    settings: { deepseekApiKey: 'shared-ds-key' },
    fetchImpl: async (_url, init) => {
      qaBody = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'way more 更口语化、语气更强。' } }] }) };
    }
  });
  assert.ok(qaAns.includes('口语化'));
  assert.ok(qaBody.messages.some((m) => m.content.includes('way more 和 much more')));

  // 14.5 划词查询接口
  const lookupRes = await lookupSelectionWithApi({
    selection: 'personal',
    contextSentence: 'just way more personal',
    settings: { deepseekApiKey: 'shared-ds-key' },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                term: 'personal',
                phonetic: '/ˈpɜːrsənl/',
                pos: 'adj.',
                meaning: '私人的；更贴近个人的',
                contextNote: '这里指内容更私人化、更有距离感拉近的感觉',
                example: 'It feels much more personal.'
              })
            }
          }
        ]
      })
    })
  });
  assert.equal(lookupRes.phonetic, '/ˈpɜːrsənl/');
  assert.equal(lookupRes.pos, 'adj.');
  assert.ok(lookupRes.meaning.includes('私人的'));

  // 14.6 DeepSeek TTS 接口契约
  let ttsUrl = '';
  let ttsBody = null;
  const ttsOut = await synthesizeSpeechWithDeepSeek({
    text: 'Hello from X chat.',
    voiceId: 'stella',
    settings: { deepseekApiKey: 'shared-ds-key' },
    fetchImpl: async (url, init) => {
      ttsUrl = url;
      ttsBody = JSON.parse(init.body);
      return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([82, 73, 70, 70]).buffer };
    }
  });
  assert.equal(ttsUrl, DEEPSEEK_TTS_ENDPOINT);
  assert.equal(ttsBody.voice_id, 'stella');
  assert.equal(ttsBody.format, 'wav');
  assert.equal(ttsOut.mimeType, 'audio/wav');
  assert.equal(ttsOut.audioBytes.byteLength, 4);
}

// 15. v0.6.0 译聊 X · FluentX 多语言（中/英/日/韩/泰/越/印尼）与 Edge 自然音色单元测试
{
  assert.equal(I18n.BRAND_NAME, '译聊 X · FluentX');
  for (const code of ['zh', 'en', 'ja', 'ko', 'th', 'vi', 'id']) {
    assert.ok(I18n.SUPPORTED_LANGUAGES[code], `应支持语言 ${code}`);
    assert.ok(I18n.t(code, 'translateBtn').length > 0, `语言 ${code} 应具备翻译按钮文案`);
    assert.ok(I18n.t(code, 'grammarBtn').length > 0, `语言 ${code} 应具备解析按钮文案`);
  }

  // 多语种对方消息识别
  assert.equal(Logic.isIncomingLearningText('今日の夜、一緒にご飯食べませんか？', 'ja', 'zh'), true, '应识别日语消息');
  assert.equal(Logic.isIncomingLearningText('오늘 저녁에 시간 괜찮으세요?', 'ko', 'zh'), true, '应识别韩语消息');
  assert.equal(Logic.isIncomingLearningText('วันนี้ตอนเย็นว่างไหมครับ', 'th', 'zh'), true, '应识别泰语消息');
  assert.equal(Logic.isIncomingLearningText('Tối nay bạn có rảnh đi cà phê không?', 'vi', 'zh'), true, '应识别越南语消息');
  assert.equal(Logic.isIncomingLearningText('Malam ini kamu ada waktu untuk ngopi?', 'id', 'zh'), true, '应识别印尼语消息');
  assert.equal(Logic.isIncomingLearningText('你好，今天天气不错', 'ja', 'zh'), false, '中文母语消息不应误判为日语');

  // 多语种互译方向自动判断
  assert.equal(Logic.detectTranslateDirection('こんにちは、元気ですか？', 'auto', 'ja', 'en').target, 'en');
  assert.equal(Logic.detectTranslateDirection('How are you doing today?', 'auto', 'ja', 'en').target, 'ja');
  assert.equal(Logic.detectTranslateDirection('สวัสดีครับ สบายดีไหม', 'auto', 'th', 'en').target, 'en');
  assert.equal(Logic.detectTranslateDirection('See you tomorrow!', 'auto', 'ko', 'en').target, 'ko');

  // Edge Microsoft Online Natural 多语种音色优先选中
  const edgeJa = Translator.pickVoiceForLang(
    [
      { name: 'Kyoko', lang: 'ja-JP', localService: true },
      { name: 'Microsoft Nanami Online (Natural) - Japanese (Japan)', lang: 'ja-JP', localService: false }
    ],
    'ja-JP'
  );
  assert.ok(edgeJa?.name.includes('Nanami'), 'Edge 下日语应优先选 Microsoft Nanami Natural');

  const edgeTh = Translator.pickVoiceForLang(
    [
      { name: 'Kanya', lang: 'th-TH', localService: true },
      { name: 'Microsoft Premwadee Online (Natural) - Thai (Thailand)', lang: 'th-TH', localService: false }
    ],
    'th-TH'
  );
  assert.ok(edgeTh?.name.includes('Premwadee'), 'Edge 下泰语应优先选 Microsoft Premwadee Natural');
}

console.log('PASS unit tests (logic + fallback helpers + v0.3.3 + v0.4.0 + v0.5.0 + v0.6.0 FluentX multilang/Edge + providers)');
