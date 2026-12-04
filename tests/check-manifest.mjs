import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT_DIR = path.join(ROOT, 'extension');
const manifestPath = path.join(EXT_DIR, 'manifest.json');

assert.ok(fs.existsSync(manifestPath), 'extension/manifest.json 必须存在');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

assert.equal(manifest.manifest_version, 3, 'manifest_version 必须为 3');
assert.equal(manifest.version, '0.6.0', 'manifest version 必须为 0.6.0');
assert.equal(manifest.name, '译聊 X · FluentX', 'manifest name 必须为 译聊 X · FluentX');
assert.ok(manifest.name && manifest.version, 'name 与 version 不能为空');
assert.ok(manifest.options_page, '必须声明 options_page');
assert.ok(manifest.background?.service_worker, '必须声明 background.service_worker');
assert.ok(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length >= 2, '必须声明 content_scripts（含主世界媒体钩子）');
const mainWorldHook = manifest.content_scripts.find(
  (cs) => cs.world === 'MAIN' && cs.run_at === 'document_start' && (cs.js || []).includes('content/media-hook.js')
);
assert.ok(mainWorldHook, '必须声明 MAIN world + document_start 的 content/media-hook.js');

const hostPerms = manifest.host_permissions || [];
assert.ok(hostPerms.includes('https://api.deepseek.com/*'), 'host_permissions 必须包含 https://api.deepseek.com/*');
assert.ok(hostPerms.includes('https://api.openai.com/*'), 'host_permissions 必须保留 https://api.openai.com/*');
assert.ok(hostPerms.includes('https://api.groq.com/*'), 'host_permissions 必须保留 https://api.groq.com/*');
assert.ok(hostPerms.includes('https://api.deepgram.com/*'), 'host_permissions 必须保留 https://api.deepgram.com/*');
assert.ok(hostPerms.includes('https://*.twimg.com/*'), 'host_permissions 必须包含 https://*.twimg.com/* 以便拉取单条语音');
assert.ok(hostPerms.includes('https://ton.x.com/*'), 'host_permissions 必须包含 https://ton.x.com/*');
assert.ok(hostPerms.includes('https://ton.twitter.com/*'), 'host_permissions 必须包含 https://ton.twitter.com/*');

// 严禁 tabCapture / offscreen（第一期禁止整页录屏）
const perms = manifest.permissions || [];
assert.ok(!perms.includes('tabCapture'), '禁止声明 tabCapture 权限');
assert.ok(!perms.includes('offscreen'), '禁止声明 offscreen 权限');
assert.ok(perms.includes('storage'), '必须声明 storage 权限');

// 检查引用的全部文件是否存在
const referencedFiles = [
  manifest.options_page,
  manifest.background.service_worker,
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {}),
  ...manifest.content_scripts.flatMap((cs) => [...(cs.js || []), ...(cs.css || [])])
];

for (const rel of referencedFiles) {
  const full = path.join(EXT_DIR, rel);
  assert.ok(fs.existsSync(full), `manifest 引用的文件不存在: ${rel}`);
}

// 扫描扩展源码，确保无写死密钥、无第二期功能、无语速/口音 UI、无 tabCapture 调用
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(js|html|json|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const allFiles = walk(EXT_DIR);
for (const file of allFiles) {
  const content = fs.readFileSync(file, 'utf8');
  assert.ok(!/\bsk-[A-Za-z0-9_-]{20,}\b/.test(content), `检测到疑似硬编码 API Key: ${file}`);
  assert.ok(!/\bgsk_[A-Za-z0-9_-]{20,}\b/.test(content), `检测到疑似硬编码 Groq Key: ${file}`);
  assert.ok(!/deepseekApiKey\s*[:=]\s*['"][^'"]+['"]/.test(content), `禁止硬编码 deepseekApiKey: ${file}`);
  assert.ok(!/chrome\.tabCapture/.test(content), `禁止使用 chrome.tabCapture: ${file}`);
  assert.ok(!/chrome\.offscreen/.test(content), `禁止使用 chrome.offscreen: ${file}`);
}

const contentJs = fs.readFileSync(path.join(EXT_DIR, 'content/content.js'), 'utf8');
const optionsHtml = fs.readFileSync(path.join(EXT_DIR, 'options/options.html'), 'utf8');

// v0.3.0 允许语法解析与生词/句子收藏，但仍严格禁止复习/闪卡/间隔重复及语速/口音切换 UI
for (const forbidden of ['复习', '复习收藏', '闪卡', '间隔重复', '慢读', '朗读口音', '默认朗读速度', '语速']) {
  assert.ok(!contentJs.includes(forbidden), `content.js 不应包含禁止文案: ${forbidden}`);
  assert.ok(!optionsHtml.includes(forbidden), `options.html 不应包含禁止文案: ${forbidden}`);
}

console.log(`PASS manifest check (v${manifest.version}, ${referencedFiles.length} referenced files verified, 0 forbidden APIs/secrets)`);
