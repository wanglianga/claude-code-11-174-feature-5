// 对照实测：复现附件原始发布版（tests/original）的缺陷，仅用于证明问题来源，不作为交付验收。
// 运行：node tests/repro-orig.mjs
// 复现点：① 长译稿晚到把核意入口推出屏幕（位移远超 18px）；
//         ② 修订原答后迟到的旧译盖过新版译稿并重新取得确认资格；
//         ③ 误译退回后仍可被确认并流向研究端。
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'tests', 'original');
const require = createRequire(import.meta.url);
let chromium;
try { chromium = require('playwright').chromium; }
catch { chromium = require('/opt/node-22/lib/node_modules/playwright').chromium; }

const PYTHON = fs.existsSync('/opt/python-3.12/bin/python3') ? '/opt/python-3.12/bin/python3' : 'python3';
const VIEW = { width: 390, height: 844 };

function startServer(dir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(PYTHON, [path.join(ROOT, 'lab.py'), dir], { cwd: ROOT });
    let buf = '';
    proc.stdout.on('data', d => {
      const line = (buf += d).split('\n')[0].trim();
      if (line.startsWith('http')) resolve({ proc, url: line });
    });
    proc.on('error', reject);
    setTimeout(() => reject(new Error('server start timeout')), 10000);
  });
}

const { proc, url } = await startServer(SRC);
const browser = await chromium.launch();
const out = [];
try {
  const page = await browser.newPage({ viewport: VIEW });
  const waitStatus = t => page.waitForFunction(
    s => document.getElementById('draft-status').textContent === s, t, { timeout: 6000 });
  const actionsTop = () => page.evaluate(() => ({
    top: document.getElementById('actions').getBoundingClientRect().top,
    bottom: document.getElementById('actions').getBoundingClientRect().bottom,
    scrollY: window.scrollY, h: window.innerHeight,
  }));

  // ① 布局缺陷：等待译稿 → 收到长译稿，核意入口被推出屏幕
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const before = await actionsTop();
  await waitStatus('可确认的译稿');
  const after = await actionsTop();
  const shift = after.top - before.top;
  out.push(`① 长译稿到达前后核意入口顶边：${before.top.toFixed(1)}px → ${after.top.toFixed(1)}px，` +
    `纵向位移 ${shift.toFixed(1)}px（限值 18px），入口底边 ${after.bottom.toFixed(1)}px / 视口高 ${after.h}px` +
    `${after.top >= after.h ? '，确认入口已被推出视口' : ''}`);
  out.push(shift > 18 ? '   → 复现：位移远超 18px' : '   → 未复现');

  // ② 竞态缺陷：重查旧译 → 立即修订原答 → 请求当前回译，旧译晚到盖过新版
  await page.click('#retry');   // old.json 延迟 780ms
  await page.click('#edit');    // 原答改为「我只在周末使用 A」
  await page.click('#load');    // new.json 延迟 110ms
  await waitStatus('可确认的译稿');
  const arrivedFirst = await page.locator('#draft p').first().textContent();
  await page.waitForTimeout(1000); // 旧译随后到达
  const overwritten = await page.locator('#draft p').first().textContent();
  out.push(`② 当前回译先到「${arrivedFirst}」，旧译晚到后译稿区首段变为「${overwritten}」`);
  out.push(overwritten === 'I use A' ? '   → 复现：迟到的旧译盖过了新版译稿' : '   → 未复现');
  await page.click('#approve');
  const research = await page.locator('#research').textContent();
  out.push(`   对修订后原答确认迟到的旧译，研究端读到：「${research}」`);
  out.push(research === '我只在周末使用 A · I use A' ? '   → 复现：旧译重新取得确认资格并被采用' : '   → 未复现');

  // ③ 退回缺陷：误译退回后仍可确认
  const page2 = await browser.newPage({ viewport: VIEW });
  await page2.goto(url, { waitUntil: 'domcontentloaded' });
  await page2.waitForFunction(s => document.getElementById('draft-status').textContent === s,
    '可确认的译稿', { timeout: 6000 });
  await page2.click('#reject');
  const st = await page2.locator('#draft-status').textContent();
  await page2.click('#approve');
  const research2 = await page2.locator('#research').textContent();
  out.push(`③ 误译退回（状态：${st}）后点击确认，研究端读到：「${research2}」`);
  out.push(research2 === '我不使用 A · I use A' ? '   → 复现：已退回的误译仍被确认并流向研究端' : '   → 未复现');
  await page2.close();
} finally {
  await browser.close();
  proc.kill();
}

for (const l of out) console.log(l);
