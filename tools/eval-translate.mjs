#!/usr/bin/env node
// 翻译测评跑分：拿 eval/translation-set.json 打你本机/局域网模型，比较提示词与批大小。
//
// 用法（key 只放环境变量，不要提交到仓库）：
//   LM_BASE=http://127.0.0.1:8080/v1 LM_MODEL=qwen2.5-7b LM_KEY=xxxx \
//   node tools/eval-translate.mjs --prompt A --batch 30
//
// 选项：--prompt A|B（两套提示词） --batch N（每条请求多少条） --set 路径 --out 报告路径
import { readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, k, i, arr) => {
  if (k.startsWith('--')) a.push([k.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const BASE = (process.env.LM_BASE || '').replace(/\/+$/, '');
const KEY = process.env.LM_KEY || '';
const MODEL = process.env.LM_MODEL || 'default';
const SET_PATH = args.set || 'eval/translation-set.json';
const PROMPT = String(args.prompt || 'A').toUpperCase();
const BATCH = Number(args.batch || 30);

const PROMPTS = {
  A: {
    name: 'A 严格 JSON + 术语表',
    sys: 'You are a subtitle/UI translator for a media annotation tool (audio transcript proofreading, video box blur/mask, annotation export). Translate each item into {lang}.\nRules: output ONLY JSON {"items":[{"i":n,"tr":"..."}]}; one item in = one item out, never merge or skip; keep numbers, timecodes (00:12), {x} placeholders and speaker tags unchanged; UI strings stay short (no trailing period); consistent terms: 标注=annotation, 段落=segment, 打码=blur/mask, 文稿=transcript, 导出=export.'
  },
  B: {
    name: 'B 少规则 + 例子驱动',
    sys: 'Translate the t field of each JSON item to {lang}. Reply as {"items":[{"i":1,"tr":"..."}]} only. Example: {"i":3,"t":"打码"} -> {"i":3,"tr":"Blur"}. Keep {x}, numbers and timecodes as is. Same index, no merging.'
  }
};

const SET = JSON.parse(await readFile(SET_PATH, 'utf8'));
const target = SET.target || 'en';
const LANG_WORD = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese', ko: 'Korean' }[target] || target;

const items = [
  ...SET.ui.map(x => ({ ...x, kind: 'ui' })),
  ...SET.seg.map(x => ({ ...x, kind: 'seg' }))
];

function parseItems(txt) {
  const t = String(txt || '').replace(/```+/g, '');
  const out = [];
  const re = /\{\s*"i"\s*:\s*(\d+)[^}]*?"(?:tr|t|text|translation)"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
  let m;
  while ((m = re.exec(t))) {
    try { out.push({ i: Number(m[1]), tr: JSON.parse('"' + m[2] + '"') }); } catch (e) { }
  }
  if (!out.length) {
    try {
      const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
      (Array.isArray(j) ? j : (j.items || [])).forEach((r, k) => out.push({ i: isFinite(r.i) ? Number(r.i) : k, tr: String(r.tr || r.t || r.text || '') }));
    } catch (e) { }
  }
  return out;
}

async function call(msgs, timeoutMs = 120000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(BASE + '/chat/completions', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, KEY ? { Authorization: 'Bearer ' + KEY } : {}),
      body: JSON.stringify({ model: MODEL, temperature: 0, stream: false, messages: msgs }),
      signal: ctrl.signal
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 160));
    const js = await res.json();
    const txt = (js.choices && js.choices[0] && js.choices[0].message && js.choices[0].message.content) || '';
    return { txt, ms: Math.round(performance.now() - t0), usage: js.usage };
  } finally { clearTimeout(timer); }
}

const hit = (tr, patterns) => patterns.some(p => new RegExp(p, 'i').test(tr || ''));
function score(it, tr) {
  const bad = [];
  if (!tr) bad.push('empty');
  if (it.forbid && (it.forbid || []).some(p => tr.includes(p))) bad.push('forbidden');
  if (it.keep) it.keep.forEach(k => { if (!tr.includes(k)) bad.push('missing ' + k); });
  const okExpect = it.expect ? hit(tr, it.expect) : true;
  const termOk = it.terms ? it.terms.filter(p => hit(tr, [p])).length : 0;
  const termAll = it.terms ? it.terms.length : 0;
  return { okExpect, bad, termOk, termAll, pass: okExpect && bad.length === 0 };
}

const plan = PROMPTS[PROMPT] || PROMPTS.A;
const sys = plan.sys.replace('{lang}', LANG_WORD);
const report = { at: new Date().toISOString(), base: BASE, model: MODEL, prompt: PROMPT, batch: BATCH, items: items.length, runs: [] };

let translated = 0, passed = 0, termHits = 0, termTotal = 0, totalMs = 0, firstBatchMs = 0;
for (let start = 0; start < items.length; start += BATCH) {
  const batch = items.slice(start, start + BATCH);
  const payload = batch.map((x, i) => ({ i, t: x.src }));
  const t0 = performance.now();
  let r;
  try {
    r = await call([{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(payload) }]);
  } catch (e) {
    report.runs.push({ start, size: batch.length, error: String(e.message || e) });
    console.log(`批 ${start}-${start + batch.length - 1} 失败：${e.message || e}`);
    continue;
  }
  if (!firstBatchMs) firstBatchMs = Math.round(performance.now() - t0);
  totalMs += r.ms;
  const rows = parseItems(r.txt);
  const byI = new Map();
  const oneBased = rows.length && Math.min(...rows.map(x => x.i)) >= 1 && Math.max(...rows.map(x => x.i)) >= batch.length;
  rows.forEach(x => byI.set(oneBased ? x.i - 1 : x.i, x.tr));
  report.runs.push({ start, size: batch.length, ms: r.ms, got: rows.length, usage: r.usage });
  batch.forEach((it, i) => {
    const tr = (byI.get(i) || '').trim();
    if (tr) translated++;
    const s = score(it, tr);
    if (s.termAll) { termHits += s.termOk; termTotal += s.termAll; }
    if (s.pass) passed++;
    else console.log(`✗ ${it.id} [${it.kind}] ${it.src}\n    译: ${tr || '(空)'}\n    问题: ${s.bad.join(', ') || (s.okExpect ? '' : '未命中关键词')}`);
  });
  console.log(`批 ${start}-${start + batch.length - 1}: ${r.ms}ms，返回 ${rows.length}/${batch.length} 条`);
}

report.summary = {
  translated, total: items.length,
  coverage: +(translated / items.length * 100).toFixed(1),
  passed, passRate: +(passed / items.length * 100).toFixed(1),
  termHitRate: termTotal ? +(termHits / termTotal * 100).toFixed(1) : null,
  totalMs, firstBatchMs, batches: report.runs.length
};
const out = args.out || ('eval/report-' + PROMPT + '-' + Date.now() + '.json');
await writeFile(out, JSON.stringify(report, null, 2));
console.log('\n== ' + plan.name + ' ==');
console.log(JSON.stringify(report.summary, null, 2));
console.log('报告：' + out);
if (report.summary.coverage < 90 || report.summary.passRate < 70) {
  console.log('结论：先调提示词/减小 batch（--batch 12），或换更强模型；达标线建议 coverage ≥ 90%、passRate ≥ 70%。');
}
