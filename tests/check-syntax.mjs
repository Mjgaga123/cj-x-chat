import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT_DIR = path.join(ROOT, 'extension');

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const jsFiles = walkJs(EXT_DIR);
if (!jsFiles.length) {
  throw new Error('未找到任何 JS 文件');
}

for (const file of jsFiles) {
  // background/*.js 为 ES module，其它为普通脚本；Node --check 会按语法解析（含 ESM import/export 时需通过 --input-type=module 验证）
  const code = fs.readFileSync(file, 'utf8');
  const isModule = /\b(import|export)\s/.test(code);
  if (isModule) {
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: code, stdio: ['pipe', 'pipe', 'pipe'] });
  } else {
    execFileSync(process.execPath, ['--check', file], { stdio: ['pipe', 'pipe', 'pipe'] });
  }
  console.log(`OK syntax: ${path.relative(EXT_DIR, file)}${isModule ? ' (ESM)' : ''}`);
}

console.log(`PASS syntax check (${jsFiles.length} JS files)`);
