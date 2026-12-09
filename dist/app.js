const el = id => document.getElementById(id);
el('app').innerHTML = `<h1>Q1 · 双语核意</h1><p id=source>我不使用 A</p>
 <div id=controls><button id=reject>退回误译</button><button id=retry>重查旧译</button><button id=edit>修订原答</button><button id=load>请求当前回译</button></div>
 <p id=draft-status>等待译稿</p>
 <section id=draft aria-label=译稿><p id=feedback hidden></p><div id=draft-lines></div></section>
 <div id=actions><button id=approve>确认当前译意</button></div>
 <p id=q2>Q2 · 本人拒答</p><p id=research>未确认译稿不供采用</p><output id=result></output>`;

let version = 1;      // 当前原答版本：1=我不使用 A；修订后为 2=我只在周末使用 A
let requestSeq = 0;   // 译稿请求序号，只渲染最新一次请求的响应
let active = null;    // 当前展示且可确认的译稿（到达时已按当前原答版本校验）
let rejected = null;  // 已退回译稿 {version, text}：同版本同文再次到达时保持退回，不重获确认资格
let confirmed = null; // 参与者针对当前原答实际确认过的译稿 {version, source, text}

const REJECT_REASON = '退回：否定含义译反';
const NONE = '未确认译稿不供采用';

function renderResearch() {
  // 研究端只展示参与者针对当前原答版本实际确认过的译稿
  el('research').textContent = confirmed && confirmed.version === version
    ? confirmed.source + ' · ' + confirmed.text : NONE;
}

function fillLines(texts) {
  el('draft-lines').replaceChildren(...texts.map(text => {
    const item = document.createElement('p');
    item.textContent = text;
    return item;
  }));
}

function waiting() {
  active = null;
  el('draft-status').textContent = '等待译稿';
  el('feedback').hidden = true;
  const p = document.createElement('p');
  p.className = 'placeholder';
  p.textContent = '等待译稿';
  el('draft-lines').replaceChildren(p);
}

function show(row) {
  const wasRejected = rejected && rejected.version === row.version && rejected.text === row.text;
  active = wasRejected ? null : row;
  el('draft-status').textContent = wasRejected ? '译稿已退回' : '可确认的译稿';
  el('feedback').hidden = !wasRejected;
  if (wasRejected) el('feedback').textContent = REJECT_REASON;
  fillLines([row.text, ...row.lines]);
}

async function load(name) {
  const seq = ++requestSeq;
  const row = await (await fetch('/' + name + '.json')).json();
  // 迟到的响应一律作废：已有更新的请求，或译稿对应的原答版本已被修订。
  // 旧译既不能盖过新版，也不会重新取得确认资格。
  if (seq !== requestSeq || row.version !== version) return;
  show(row);
}

el('reject').onclick = () => {
  if (!active) return; // 没有在审译稿可退回
  rejected = { version, text: active.text }; // 退回针对当前原答版本的该份译稿，原答保留
  active = null;
  el('draft-status').textContent = '译稿已退回';
  el('feedback').hidden = false;
  el('feedback').textContent = REJECT_REASON;
  renderResearch();
};

el('retry').onclick = () => load('old');

el('edit').onclick = () => {
  version = 2;
  requestSeq++; // 在途请求全部作废，迟到的旧译不再落地
  el('source').textContent = '我只在周末使用 A';
  waiting();
  renderResearch(); // 旧原答版本的确认记录对新原答不可见
};

el('load').onclick = () => load('new');

el('approve').onclick = () => {
  if (!active || active.version !== version) {
    el('result').textContent = '当前无可确认译稿';
    return;
  }
  confirmed = { version, source: el('source').textContent, text: active.text };
  renderResearch();
  el('result').textContent = 'Q1 已确认';
};

waiting();
renderResearch();
load('initial');
