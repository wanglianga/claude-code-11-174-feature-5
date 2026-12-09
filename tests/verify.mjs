// Chromium 实测脚本：双语核意页修复验证（390×844）
// 运行：node tests/verify.mjs
// 覆盖：四状态（等待译稿/收到长译稿/修订后等待回译/可确认）同一滚动位置下核意入口
//       纵向位移峰值 ≤ 18 CSS 像素；误译退回并保留原答与理由；旧译晚到不盖过新版、
//       不能提交、不重获确认资格；新版实际确认；研究端只读到当前原答实际确认的译稿；
//       Q2 拒答保持；原答/当前译稿/退回理由逐一看完；记录等待区高度与长译稿滚动区域。
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let chromium;
try { chromium = require('playwright').chromium; }
catch { chromium = require('/opt/node-22/lib/node_modules/playwright').chromium; }

const PYTHON = fs.existsSync('/opt/python-3.12/bin/python3') ? '/opt/python-3.12/bin/python3' : 'python3';
const VIEW = { width: 390, height: 844 };
const PEAK_LIMIT = 18; // CSS 像素

const DATA = {
  initial: JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'initial.json'))),
  old: JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'old.json'))),
  new: JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'new.json'))),
};

function startServer(dir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(PYTHON, [path.join(ROOT, 'lab.py'), dir], { cwd: ROOT });
    let buf = '';
    proc.stdout.on('data', d => {
      buf += d;
      const line = buf.split('\n')[0].trim();
      if (line.startsWith('http')) resolve({ proc, url: line });
    });
    proc.on('error', reject);
    setTimeout(() => reject(new Error('server start timeout')), 10000);
  });
}

const lines = [];
let passed = 0, failed = 0;
function check(id, cond, detail) {
  const ok = !!cond;
  ok ? passed++ : failed++;
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail}`);
}
const record = {};

const { proc, url } = await startServer('dist');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: VIEW });
  const status = () => page.locator('#draft-status').textContent();
  const waitStatus = t => page.waitForFunction(
    s => document.getElementById('draft-status').textContent === s, t, { timeout: 6000 });
  const firstLine = () => page.locator('#draft-lines p').first().textContent();
  const measure = () => page.evaluate(() => {
    const a = document.getElementById('actions').getBoundingClientRect();
    const d = document.getElementById('draft');
    return {
      actionsTop: a.top, actionsBottom: a.bottom, scrollY: window.scrollY,
      draftOffsetHeight: d.offsetHeight, draftClientHeight: d.clientHeight,
      draftScrollHeight: d.scrollHeight, viewportH: window.innerHeight,
    };
  });

  // ---- 状态一：等待译稿（initial.json 延迟 520ms，到达前测量）----
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const s1 = await measure();
  check('A1', (await status()) === '等待译稿', `初始为等待译稿状态（实际：${await status()}）`);
  check('A2', s1.scrollY === 0, `测量时窗口滚动位置为 0（实际 ${s1.scrollY}）`);
  check('A3', (await page.locator('#q2').textContent()) === 'Q2 · 本人拒答', 'Q2 拒答状态在等待期保持');
  check('A4', (await page.locator('#research').textContent()) === '未确认译稿不供采用', '研究端初始无可用译稿');
  const src1 = await page.evaluate(() => {
    const r = document.getElementById('source').getBoundingClientRect();
    return { text: document.getElementById('source').textContent, top: r.top, bottom: r.bottom, h: innerHeight };
  });
  check('A5', src1.text === '我不使用 A' && src1.top >= 0 && src1.bottom <= src1.h,
    `原答「${src1.text}」完整落在视口内（${src1.top.toFixed(1)}–${src1.bottom.toFixed(1)} / ${src1.h}）`);
  record.waiting = { actionsTop: s1.actionsTop, draftHeight: s1.draftOffsetHeight };
  check('A6', s1.draftOffsetHeight > 0, `等待期间译稿区占用区域高度 ${s1.draftOffsetHeight}px（已记录）`);

  // ---- 状态二：收到长译稿 ----
  await waitStatus('可确认的译稿');
  const s2 = await measure();
  const draftTexts = await page.locator('#draft-lines p').allTextContents();
  const expectInitial = [DATA.initial.text, ...DATA.initial.lines];
  check('A7', draftTexts.length === expectInitial.length && draftTexts.every((t, i) => t === expectInitial[i]),
    `长译稿 ${draftTexts.length} 段与附件 initial.json 逐段一致（首段「${draftTexts[0]}」）`);
  check('A8', s2.scrollY === 0 && s2.draftScrollHeight > s2.draftClientHeight,
    `长译稿需在区内滚动阅读：内容高 ${s2.draftScrollHeight}px > 区域高 ${s2.draftClientHeight}px`);
  record.longDraft = {
    actionsTop: s2.actionsTop, clientHeight: s2.draftClientHeight,
    scrollHeight: s2.draftScrollHeight, scrollNeeded: s2.draftScrollHeight - s2.draftClientHeight,
  };
  // 当前译稿逐一看完：每一段都能滚入译稿区可视范围
  const readable = await page.evaluate(() => {
    const d = document.getElementById('draft');
    const kids = [...document.querySelectorAll('#draft-lines p')];
    const out = [];
    for (const k of kids) {
      d.scrollTop += k.getBoundingClientRect().top - d.getBoundingClientRect().top - 4;
      const r = k.getBoundingClientRect();
      const dr = d.getBoundingClientRect();
      out.push(r.top >= dr.top - 0.5 && r.bottom <= dr.bottom + 0.5);
    }
    return out;
  });
  check('A9', readable.length === expectInitial.length && readable.every(Boolean),
    `长译稿 ${readable.length} 段逐段滚入译稿区均可完整看完`);
  await page.evaluate(() => { document.getElementById('draft').scrollTop = 0; });

  // ---- 误译退回：保留原答与退回理由，退回后不能确认 ----
  await page.click('#reject');
  check('A10', (await status()) === '译稿已退回', '误译已退回（状态：译稿已退回）');
  const fb = await page.evaluate(() => {
    const d = document.getElementById('draft');
    d.scrollTop = 0;
    const f = document.getElementById('feedback');
    const fr = f.getBoundingClientRect();
    const dr = d.getBoundingClientRect();
    return { hidden: f.hidden, text: f.textContent, visible: fr.top >= dr.top - 0.5 && fr.bottom <= dr.bottom + 0.5 };
  });
  check('A11', !fb.hidden && fb.text === '退回：否定含义译反' && fb.visible,
    `退回理由「${fb.text}」在译稿区内完整可见`);
  check('A12', (await page.locator('#source').textContent()) === '我不使用 A', '退回后原答保留不变');
  check('A13', (await firstLine()) === DATA.initial.text, '被退回的译稿仍留在译稿区可复核');
  await page.click('#approve');
  check('A14', (await page.locator('#result').textContent()) === '当前无可确认译稿' &&
    (await page.locator('#research').textContent()) === '未确认译稿不供采用',
    '退回后确认被拦截，研究端仍无译稿');

  // ---- 旧译晚到竞态：重查旧译 → 立即修订原答 → 请求当前回译 ----
  await page.click('#retry');                       // old.json 延迟 780ms 在途
  await page.click('#edit');                        // 原答修订为「我只在周末使用 A」
  const s3 = await measure();                       // 状态三：修订后等待回译
  check('A15', (await page.locator('#source').textContent()) === '我只在周末使用 A' &&
    (await status()) === '等待译稿', '修订后回到等待回译状态，原答已更新');
  record.revisedWaiting = { actionsTop: s3.actionsTop };
  await page.click('#load');                        // new.json 延迟 110ms 在途
  await waitStatus('可确认的译稿');
  const s4 = await measure();                       // 状态四：可确认
  check('A16', (await firstLine()) === DATA.new.text, `当前回译先到：「${await firstLine()}」`);
  record.confirmable = { actionsTop: s4.actionsTop };
  await page.waitForTimeout(1000);                  // 等旧译（780ms 延迟）确实到达过
  check('A17', (await firstLine()) === DATA.new.text && (await status()) === '可确认的译稿',
    '迟到的旧译被作废：未盖过新版译稿');
  check('A18', (await page.locator('#research').textContent()) === '未确认译稿不供采用',
    '旧译到达后研究端仍无译稿（未重获确认资格）');

  // ---- 新版实际确认 + 研究端读取 ----
  await page.click('#approve');
  check('A19', (await page.locator('#result').textContent()) === 'Q1 已确认', '新版译稿实际确认成功');
  const research = await page.locator('#research').textContent();
  check('A20', research === '我只在周末使用 A · I use A only on weekends',
    `研究端只读到当前原答实际确认的译稿：「${research}」`);
  check('A21', (await page.locator('#q2').textContent()) === 'Q2 · 本人拒答', '全流程后 Q2 拒答状态保持');

  // ---- 位移峰值：四状态同一滚动位置（scrollY=0）----
  const tops = [s1.actionsTop, s3.actionsTop, s2.actionsTop, s4.actionsTop];
  const peak = Math.max(...tops) - Math.min(...tops);
  const allInViewport = [s1, s2, s3, s4].every(s => s.actionsTop >= 0 && s.actionsBottom <= s.viewportH);
  record.peakDisplacementPx = peak;
  record.tops = {
    waiting: s1.actionsTop, longDraft: s2.actionsTop,
    revisedWaiting: s3.actionsTop, confirmable: s4.actionsTop,
  };
  check('A22', allInViewport, `四种状态下核意入口均在视口内（顶边 ${tops.map(t => t.toFixed(1)).join(' / ')}）`);
  check('A23', peak <= PEAK_LIMIT, `核意入口纵向位移峰值 ${peak.toFixed(2)}px ≤ ${PEAK_LIMIT}px`);

  // ---- 页面二：同版本内重查已退回旧译，也不得重获确认资格 ----
  const page2 = await browser.newPage({ viewport: VIEW });
  const status2 = () => page2.locator('#draft-status').textContent();
  await page2.goto(url, { waitUntil: 'domcontentloaded' });
  await page2.waitForFunction(s => document.getElementById('draft-status').textContent === s,
    '可确认的译稿', { timeout: 6000 });
  await page2.click('#reject');
  await page2.click('#retry');                      // old.json 780ms 后到达，版本未变
  await page2.waitForTimeout(1000);
  check('A24', (await status2()) === '译稿已退回',
    `重查到的已退回旧译保持退回态（实际：${await status2()}）`);
  await page2.click('#approve');
  check('A25', (await page2.locator('#result').textContent()) === '当前无可确认译稿' &&
    (await page2.locator('#research').textContent()) === '未确认译稿不供采用',
    '已退回旧译不能确认，研究端仍无译稿');
  await page2.close();

  record.viewport = VIEW;
  fs.writeFileSync(path.join(ROOT, 'tests', 'results.json'), JSON.stringify(record, null, 2));
} finally {
  await browser.close();
  proc.kill();
}

for (const l of lines) console.log(l);
console.log(`\n记录：等待期间译稿区占用高度 ${record.waiting.draftHeight}px；` +
  `读完长译稿需滚动区域 ${record.longDraft.scrollNeeded}px` +
  `（内容高 ${record.longDraft.scrollHeight}px / 区域高 ${record.longDraft.clientHeight}px）`);
console.log(`记录：四状态核意入口顶边 ${JSON.stringify(record.tops)}，位移峰值 ${record.peakDisplacementPx.toFixed(2)}px`);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
