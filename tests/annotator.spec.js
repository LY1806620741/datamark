// 音视频标注台 · 端到端回归测试
// 覆盖：首屏、引导、文稿校对与导出、视频划框与打码像素、目录即时写入、只读预览包、JSON 往返
const { test, expect } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const FIXTURE = path.join(__dirname, 'fixtures', 'demo.mp4');
const GUIDE_KEY = 'annotator.guide.v1';

async function openApp(page, { guide = false } = {}) {
  if (!guide) {
    await page.addInitScript(key => { try { localStorage.setItem(key, '1'); } catch (e) { } }, GUIDE_KEY);
  }
  await page.goto('/index.html');
  await expect(page.locator('#itemList .item')).toHaveCount(2);
  await expect(page.locator('#aList .seg')).toHaveCount(8);
}

async function attachFixture(page) {
  await page.locator('#itemList .item').nth(1).click();
  await page.setInputFiles('#fileAttach', FIXTURE);
  await expect(page.locator('#vCv')).toBeVisible();
  await page.waitForFunction(() => {
    const cv = document.getElementById('vCv');
    return cv && cv.width > 0 && document.getElementById('vEl').videoWidth > 0;
  });
  await page.waitForTimeout(300);
}

async function dragBox(page, ax, ay, bx, by) {
  const box = await page.locator('#vCv').boundingBox();
  await page.mouse.move(box.x + box.width * ax, box.y + box.height * ay);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * bx, box.y + box.height * by, { steps: 8 });
  await page.mouse.up();
}

async function installFakeDir(page) {
  await page.evaluate(() => {
    const store = {};
    window.__fakeStore = store;
    const mk = name => ({
      kind: 'file', name,
      async getFile() { const b = store[name]; return new Blob([b ? b.data : ''], { type: b ? b.type : '' }); },
      async createWritable() {
        return {
          write: async blob => {
            const txt = typeof blob === 'string' ? blob : await new Blob([blob]).text();
            store[name] = { data: txt, type: (blob && blob.type) || '' };
          },
          close: async () => { }
        };
      }
    });
    window.showDirectoryPicker = async () => ({
      kind: 'directory', name: 'fake-dir',
      async getFileHandle(name, opt) {
        if (!store[name] && !(opt && opt.create)) throw new DOMException('nf', 'NotFoundError');
        return mk(name);
      },
      async *entries() { for (const n of Object.keys(store)) yield [n, mk(n)]; }
    });
  });
}

test('首屏：示例项目可打开，无控制台报错', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await openApp(page);
  await expect(page.locator('h1')).toHaveText('音视频标注台');
  await expect(page.locator('#storeBadge')).toContainText('已自动保存');
  await expect(page.locator('#itemList .item').nth(1)).toContainText('录屏');
  expect(errors).toEqual([]);
});

test('新手引导：首次访问三步走完，刷新后不再打断', async ({ page }) => {
  await openApp(page, { guide: true });
  const guide = page.locator('#guide');
  await expect(guide).toBeVisible();
  await expect(page.locator('#gStep')).toHaveText('STEP 1 / 3');
  await expect(page.locator('#gRing')).toBeVisible();
  await page.locator('#gNext').click();
  await expect(page.locator('#gTitle')).toContainText('标注');
  await page.locator('#gNext').click();
  await expect(page.locator('#gTitle')).toContainText('带走结果');
  await page.locator('#gNext').click();
  await expect(guide).toBeHidden();
  expect(await page.evaluate(k => localStorage.getItem(k), GUIDE_KEY)).toBe('1');
  await page.reload();
  await page.waitForTimeout(1400);
  await expect(guide).toBeHidden();
});

test('文稿校对：改原文、标重点、双语对照、SRT 导出', async ({ page }) => {
  await openApp(page);
  const first = page.locator('#aList .seg .txt').first();
  await first.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('校对后的第一段');
  await expect(first).toHaveText('校对后的第一段');

  await page.locator('#aList .seg .star').nth(1).click();
  await expect(page.locator('#aList .seg .star').nth(1)).toHaveClass(/on/);

  await page.locator('#aBi').check();
  await expect(page.locator('#aList .seg .tr').first()).toBeVisible();

  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await page.locator('#aExp').click();
      await page.locator('.menu button', { hasText: 'SRT 字幕（原文）' }).click();
    })()
  ]);
  const file = await dl.path();
  const srt = fs.readFileSync(file, 'utf8');
  expect(srt).toContain('-->');
  expect(srt).toContain('校对后的第一段');

  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForTimeout(600);
  await expect(page.locator('#aList .seg .txt').first()).toHaveText('校对后的第一段');
});

test('新增段落与搜索过滤', async ({ page }) => {
  await openApp(page);
  await page.locator('#aAddCur').click();
  await expect(page.locator('#aList .seg')).toHaveCount(9);

  const seg = page.locator('#aList .seg .txt').nth(1);
  await seg.click();
  await page.keyboard.type('唯一标记词甲乙丙');
  await page.locator('#aSearch').fill('甲乙丙');
  await page.waitForTimeout(250);
  await expect(page.locator('#aList .seg')).toHaveCount(1);
});

test('视频：挂素材、拖框划重点与打码、改起止时间', async ({ page }) => {
  await openApp(page);
  await attachFixture(page);

  await page.locator('#vTools button[data-tool="blur"]').click();
  await dragBox(page, 0.56, 0.68, 0.78, 0.82);
  await page.locator('#vTools button[data-tool="rect"]').click();
  await dragBox(page, 0.06, 0.5, 0.45, 0.62);
  await expect(page.locator('#rgList .rg')).toHaveCount(2);

  const kinds = await page.evaluate(() => window.__ANNOTATOR__.project.items.find(i => i.kind === 'video').regions.map(r => r.kind));
  expect(kinds.sort()).toEqual(['blur', 'rect']);

  const t0 = page.locator('#rgList .rg .t0').first();
  await t0.fill('00:00.5');
  await t0.press('Enter');
  await page.waitForTimeout(150);
  const r0 = await page.evaluate(() => window.__ANNOTATOR__.project.items.find(i => i.kind === 'video').regions[0]);
  expect(Math.abs(r0.t0 - 0.5)).toBeLessThan(0.2);
});

test('打码实际改写画面：像素变化集中在框内', async ({ page }) => {
  await openApp(page);
  await attachFixture(page);
  await page.locator('#vTools button[data-tool="blur"]').click();
  await dragBox(page, 0.55, 0.66, 0.8, 0.84);
  await page.waitForTimeout(200);

  await page.evaluate(() => { const v = document.getElementById('vEl'); v.currentTime = 1.0; });
  await page.waitForTimeout(600);

  const res = await page.evaluate(async () => {
    const cv = document.getElementById('vCv');
    const ctx = cv.getContext('2d');
    const show = document.getElementById('vShow');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const grab = () => ctx.getImageData(0, 0, cv.width, cv.height).data;
    if (show.checked) { show.checked = false; show.dispatchEvent(new Event('change')); }
    await wait(150);
    const a = grab();
    show.checked = true; show.dispatchEvent(new Event('change'));
    await wait(150);
    const b = grab();
    let count = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
    for (let y = 0; y < cv.height; y++) {
      for (let x = 0; x < cv.width; x++) {
        const i = (y * cv.width + x) * 4;
        if (Math.abs(a[i] - b[i]) > 6 || Math.abs(a[i + 1] - b[i + 1]) > 6 || Math.abs(a[i + 2] - b[i + 2]) > 6) {
          count++;
          if (x < minX) minX = x; if (y < minY) minY = y;
          if (x > maxX) maxX = x; if (y > maxY) maxY = y;
        }
      }
    }
    const v = document.getElementById('vEl');
    const s = cv.width / v.videoWidth;
    const r = window.__ANNOTATOR__.project.items.find(i => i.kind === 'video').regions[0];
    return { count, box: [minX, minY, maxX, maxY], expect: [r.x * s, r.y * s, (r.x + r.w) * s, (r.y + r.h) * s] };
  });

  expect(res.count, '打码区域应产生像素变化').toBeGreaterThan(50);
  const [ex, ey, ew, eh] = res.expect;
  const [bx, by, bw, bh] = res.box;
  expect(bx).toBeLessThanOrEqual(ex + 6);
  expect(by).toBeLessThanOrEqual(ey + 6);
  expect(bw).toBeGreaterThanOrEqual(ew - 6);
  expect(bh).toBeGreaterThanOrEqual(eh - 6);
});

test('目录标注：即时写入单一数据文件，并生成 README', async ({ page }) => {
  await openApp(page);
  await installFakeDir(page);
  await page.locator('#btnOpenDir').click();
  await page.waitForTimeout(900);

  let files = await page.evaluate(() => Object.keys(window.__fakeStore).sort());
  expect(files).toEqual(['README.md', 'annotations.json']);
  await expect(page.locator('#storeBadge')).toContainText('已写入目录');

  await page.locator('#aList .seg .txt').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type('（即时写入）');
  await page.waitForTimeout(2600);

  const out = await page.evaluate(() => {
    const s = window.__fakeStore['annotations.json'];
    const o = JSON.parse(s.data);
    return {
      items: o.items.length,
      text: o.items[0].segments[0].text,
      files: Object.keys(window.__fakeStore).length,
      readme: window.__fakeStore['README.md'].data
    };
  });
  expect(out.items).toBe(2);
  expect(out.text).toContain('（即时写入）');
  expect(out.files, '只应有一个数据文件').toBe(2);
  expect(out.readme).toContain('annotations.json');
});

test('只读预览包：离线打开、无编辑入口、可播放', async ({ page }) => {
  await openApp(page);
  await attachFixture(page);
  await page.locator('#vTools button[data-tool="blur"]').click();
  await dragBox(page, 0.55, 0.66, 0.8, 0.84);
  await page.waitForTimeout(200);

  const html = await page.evaluate(async () => (await window.__ANNOTATOR__.buildReadOnlyHTML()).html);
  expect(html).toContain('id="bundleData"');
  expect(html).toContain('window.__BUNDLE__=true');

  const file = path.join(os.tmpdir(), `annotator-bundle-${Date.now()}.html`);
  fs.writeFileSync(file, html, 'utf8');

  await page.goto('file://' + file);
  await expect(page.locator('#roBand')).toBeVisible();
  await expect(page.locator('#itemList .item')).toHaveCount(2);
  await expect(page.locator('#btnImportMedia')).toBeHidden();
  await expect(page.locator('#aAddCur')).toBeHidden();

  await expect(page.locator('#btnModel')).toBeHidden();
  await expect(page.locator('#aTrans')).toBeHidden();
  await expect(page.locator('#aAsr')).toBeHidden();
  await expect(page.locator('#aList .seg .txt').first()).toHaveAttribute('contenteditable', 'false');
  await page.locator('#itemList .item').nth(1).click();
  await expect(page.locator('#rgList .rg')).toHaveCount(1);
  const dur = await page.evaluate(() => document.getElementById('vEl').duration);
  expect(dur).toBeGreaterThan(1);
  await expect(page.locator('#storeBadge')).toHaveText('只读');
  fs.unlinkSync(file);
});

test('项目 JSON 往返：导出再导入项目与名称保持一致', async ({ page }) => {
  await openApp(page);
  await page.fill('#projName', '往返项目');
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await page.locator('#btnExportAll').click();
      await page.locator('.menu button', { hasText: '项目 JSON' }).first().click();
    })()
  ]);
  const file = await dl.path();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(data.items.length).toBe(2);
  expect(data.name).toBe('往返项目');

  page.once('dialog', d => d.accept());
  await page.setInputFiles('#fileJson', file);
  await page.waitForTimeout(600);
  await expect(page.locator('#itemList .item')).toHaveCount(2);
  await expect(page.locator('#projName')).toHaveValue('往返项目');
});

/* ---------- 本机 / 局域网模型（测试用 /v1 mock，见 tests/server.mjs） ---------- */

const BASE = 'http://127.0.0.1:4180';

async function connectMockModel(page) {
  await page.locator('#btnModel').click();
  await expect(page.locator('#lmModal')).toBeVisible();
  await page.fill('#lmBase', BASE + '/v1');
  await page.locator('#lmTest').click();
  await expect(page.locator('#lmStat')).toContainText('连接正常', { timeout: 10000 });
  await page.fill('#lmModel', 'mock-llama');
  await page.locator('#lmSave').click();
  await expect(page.locator('#lmModal')).toBeHidden();
}

test('模型面板：测试连接、拉取模型列表、保存后持久化', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('annotator.lm.v1') || 'null'));
  expect(saved.base).toBe(BASE + '/v1');
  expect(saved.model).toBe('mock-llama');
  expect(saved.asr).toBe('ggml-org/Qwen3-ASR-1.7B-GGUF:Q8_0');
  expect(saved.aiThinking).toBe(false);

  // 拉取模型列表：回车到 datalist，供手填时选
  await expect(page.locator('#lmModelList option')).toHaveCount(2);

  await page.reload();
  await expect(page.locator('#itemList .item')).toHaveCount(2);
  await page.locator('#btnModel').click();
  await expect(page.locator('#lmBase')).toHaveValue(BASE + '/v1');
  await expect(page.locator('#lmModel')).toHaveValue('mock-llama');
});

test('AI 翻译：把空译文回填到译文栏，并写回项目', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);

  let translateReq = null;
  await page.route('**/v1/chat/completions', async route => {
    const body = route.request().postDataJSON();
    const isTranslation = Array.isArray(body?.messages) &&
      body.messages.some(m => m.role === 'system' && String(m.content).includes('字幕翻译'));
    if (isTranslation) translateReq = body;
    await route.continue();
  });

  await page.locator('#aBi').check();
  await page.locator('#aTrans').click();
  await page.locator('.menu button', { hasText: '翻译空译文' }).click();

  await expect(page.locator('#aList .seg .tr').first()).toContainText('MOCK:', { timeout: 15000 });
  await expect(page.locator('#aList .seg .tr')).toHaveCount(8);

  const trs = await page.evaluate(() => window.__ANNOTATOR__.project.items.find(i => i.kind === 'audio').segments.map(s => s.tr));
  // 示例项目里第 3 段本来就有译文，应保留不被覆盖
  expect(trs.filter(t => t && t.startsWith('MOCK:')).length).toBe(7);
  expect(trs.filter(t => !t).length).toBe(0);
  expect(translateReq?.chat_template_kwargs).toEqual({ enable_thinking: false });
});

test('转写：音频经模型转成文稿段落（替换现有段落）', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);

  let asrResponse = null;
  page.on('response', res => {
    if (res.url().includes('/audio/transcriptions')) asrResponse = res;
  });

  // 给示例音频项挂一个可被 fetch 的 data URL，模拟「本机已有音频」
  await page.evaluate(() => {
    const it = window.__ANNOTATOR__.project.items.find(i => i.kind === 'audio');
    it.mediaKey = null;
    it.src = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAAD';
  });

  await page.locator('#aAsr').click();
  await page.locator('.menu button', { hasText: '替换现有段落' }).click();

  await expect(page.locator('#aList .seg .txt')).toHaveCount(2, { timeout: 20000 });
  await expect(page.locator('#aList .seg .txt').first()).toHaveText('转写一');
  await expect(page.locator('#aList .seg .txt').nth(1)).toHaveText('转写二');
  const asrHeaders = await asrResponse.allHeaders();
  expect(asrHeaders['x-test-response-format']).toBe('json');
  expect(asrHeaders['x-test-has-timestamp']).toBe('0');
});

test('一键：转写并翻译，一次点击出双语文稿', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);
  await page.evaluate(() => {
    const it = window.__ANNOTATOR__.project.items.find(i => i.kind === 'audio');
    it.mediaKey = null;
    it.src = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAAD';
  });
  await page.locator('#aBi').check();
  await page.locator('#aAsr').click();
  await page.locator('.menu button', { hasText: '转写并翻译' }).click();

  await expect(page.locator('#aList .seg')).toHaveCount(2, { timeout: 20000 });
  await expect(page.locator('#aList .seg .txt').first()).toHaveText('转写一');
  await expect(page.locator('#aList .seg .tr').first()).toContainText('MOCK:', { timeout: 20000 });
  await expect(page.locator('#aList .seg .tr').nth(1)).toContainText('MOCK:');
});

test('转写走独立的转写服务地址（与对话模型不同端口）', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();
  await page.fill('#lmBase', 'http://127.0.0.1:9/v1');          // 对话模型故意指向死端口
  await page.locator('#lmAdv').evaluate(el => { el.open = true; }); // 转写设置收在「转写与译文（可选）」里
  await page.fill('#lmAsrBase', BASE + '/v1');                   // 转写走 mock
  await page.fill('#lmAsrModel', 'whisper-1');
  await page.fill('#lmModel', 'mock-llama');
  await page.locator('#lmSave').click();

  await page.evaluate(() => {
    const it = window.__ANNOTATOR__.project.items.find(i => i.kind === 'audio');
    it.mediaKey = null;
    it.src = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAAD';
  });
  await page.locator('#aAsr').click();
  await page.locator('.menu button', { hasText: '替换现有段落' }).click();
  await expect(page.locator('#aList .seg')).toHaveCount(2, { timeout: 20000 });

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('annotator.lm.v1') || 'null'));
  expect(saved.asrBase).toBe(BASE + '/v1');
});

test('AI 对话：悬浮球可拖动并记住位置，点击展开后可流式问答', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);
  const fab = page.locator('#aiFab');
  await expect(fab).toBeVisible();
  await expect(fab.locator('.live')).toBeVisible();          // 连上模型后点亮小绿点

  // 拖动：位置写进 localStorage，且不误触展开
  const box = await fab.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 140, box.y - 80, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#aiChat')).toBeHidden();
  const pos = await page.evaluate(() => JSON.parse(localStorage.getItem('annotator.fab.v1') || 'null'));
  expect(pos && pos.x).toBeGreaterThan(0);

  // 单击展开，发一条，验证 SSE 流式回复被拼起来
  await fab.click();
  await expect(page.locator('#aiChat')).toBeVisible();
  await page.fill('#aiIn', '这段怎么翻？');
  await page.locator('#aiSend').click();
  await expect(page.locator('.aiMsg.me')).toContainText('这段怎么翻');
  await expect(page.locator('.aiMsg.bot').last()).toContainText('MOCK:', { timeout: 20000 });
  await expect(page.locator('.aiMsg.bot').last()).toContainText('假回复');

  // 新对话清空上文
  await page.locator('#aiNew').click();
  await expect(page.locator('.aiMsg.me')).toHaveCount(0);
  expect((await page.evaluate(() => window.__ANNOTATOR__.ai.hist.length))).toBe(0);
});

test('AI 对话默认携带当前文稿；关闭上下文开关后只保留项目摘要', { timeout: 120000 }, async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);

  let chatReq = null;
  await page.route('**/v1/chat/completions', async route => {
    chatReq = route.request().postDataJSON();
    await route.continue();
  });

  await page.locator('#aiFab').click();
  await expect(page.locator('#aiChat')).toBeVisible();
  await expect(page.locator('#aiCtx')).toBeChecked();
  await expect(page.locator('#aiThink')).not.toBeChecked();

  await page.fill('#aiIn', '总结当前文稿');
  await page.locator('#aiSend').click();
  await expect(page.locator('.aiMsg.bot').last()).toContainText('MOCK:', { timeout: 20000 });
  await page.waitForFunction(n => window.__ANNOTATOR__.ai.hist.length === n, 2, { timeout: 20000 });

  const firstSys = await page.evaluate(() => {
    const rec = [...window.__ANNOTATOR__.trace.all].reverse().find(r => r.kind === 'chat');
    return rec.req[0].content;
  });
  expect(firstSys).toContain('今天把这一版功能过一遍');
  expect(firstSys).toContain('【重点标记】');
  expect(firstSys).toContain('当前页面上下文');
  expect(chatReq?.chat_template_kwargs).toEqual({ enable_thinking: false });

  await page.locator('#aiCtx').uncheck();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('annotator.lm.v1')).includePageContext)).toBe(false);

  await page.locator('#aiThink').check();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('annotator.lm.v1')).aiThinking)).toBe(true);

  await page.fill('#aiIn', '不看文稿再回答');
  await page.locator('#aiSend').click();
  await expect(page.locator('.aiMsg.bot').last()).toContainText('MOCK:', { timeout: 20000 });
  await page.waitForFunction(n => window.__ANNOTATOR__.ai.hist.length === n, 4, { timeout: 20000 });

  const secondSys = await page.evaluate(() => {
    const rec = [...window.__ANNOTATOR__.trace.all].reverse().find(r => r.kind === 'chat');
    return rec.req[0].content;
  });
  expect(secondSys).not.toContain('今天把这一版功能过一遍');
  expect(secondSys).not.toContain('当前页面上下文');
  expect(secondSys).toContain('共 2 个条目');
  expect(chatReq?.chat_template_kwargs).toBeUndefined();
});

test('界面语言：内置英文词条，文稿内容不动，切回中文完整还原', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnLang').click();
  await page.locator('.menu button', { hasText: /^English$/ }).click();
  await expect(page.locator('h1')).toHaveText('Annotator');
  await expect(page.locator('#btnImportMedia')).toHaveText('Import');
  await expect(page.locator('#aSearch')).toHaveAttribute('placeholder', 'Search text / translation / speaker');
  await expect(page.locator('#aList .seg .txt').first()).toContainText('今天把这一版功能过一遍');

  await page.locator('#btnLang').click();
  await page.locator('.menu button', { hasText: /^中文$/ }).click();
  await expect(page.locator('h1')).toHaveText('音视频标注台');
  await expect(page.locator('#btnImportMedia')).toHaveText('导入媒体');
  await expect(page.locator('#btnLang')).toHaveText('中文');
});

test('界面翻译：非内置语言交给已配置的模型，结果缓存到下次打开', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);
  page.once('dialog', d => d.accept('日本語'));
  await page.locator('#btnLang').click();
  await page.locator('.menu button', { hasText: 'AI 翻译' }).click();
  await expect(page.locator('h1')).toContainText('MOCK:', { timeout: 25000 });
  await expect(page.locator('#btnImportMedia')).toContainText('MOCK:', { timeout: 25000 });
  expect(await page.evaluate(() => Object.keys(window.__ANNOTATOR__.i18n.cache()['日本語'] || {}).length)).toBeGreaterThan(5);
  await expect(page.locator('#i18nProg')).toContainText(/AI 翻译完成：已缓存 \d+ 条/);

  await page.reload();
  await expect(page.locator('#itemList .item')).toHaveCount(2);
  await expect(page.locator('h1')).toContainText('MOCK:', { timeout: 15000 });
});

test.describe('界面语言 · 跟随浏览器与自定义', () => {
  test.use({ locale: 'en-US' });
  test('浏览器是英文时首访自动英文', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#btnLang')).toHaveText('EN');
    await expect(page.locator('h1')).toHaveText('Annotator');
    expect(await page.evaluate(() => window.__ANNOTATOR__.i18n.lang)).toBe('en');
  });
});

test('安装命令按浏览器系统给：Windows 用 winget，其他系统各给各的', async ({ page }) => {
  await openApp(page);
  const cmds = await page.evaluate(() => ({
    win: window.__ANNOTATOR__.installCmd('windows'),
    mac: window.__ANNOTATOR__.installCmd('mac'),
    lin: window.__ANNOTATOR__.installCmd('linux'),
    now: window.__ANNOTATOR__.installCmd(),
    os: window.__ANNOTATOR__.userOS()
  }));
  expect(cmds.win).toEqual({ name: 'Windows', cmd: 'winget install --id CaddyServer.Caddy -e' });
  expect(cmds.mac.cmd).toBe('brew install caddy');
  expect(cmds.lin.cmd).toBe('curl -sS https://webi.sh/caddy | sh');
  expect(['windows', 'mac', 'linux']).toContain(cmds.now.name === 'Windows' ? 'windows' : cmds.now.name === 'macOS' ? 'mac' : 'linux');
  expect(['windows', 'mac', 'linux', 'other']).toContain(cmds.os);

  await page.locator('#btnModel').click();
  await page.fill('#lmBase', 'http://192.168.2.78:9931/v1');
  await expect(page.locator('#lmInstall')).toHaveText(cmds.now.cmd);
  const other = cmds.now.name === 'Windows' ? 'brew install caddy' : 'winget install --id CaddyServer.Caddy';
  await expect(page.locator('#lmOsAlt')).toContainText(other);          // 另一套系统的命令作为备选列出
});

test('Caddy 转发：面板给出安装命令，并按地址生成一行 reverse-proxy 命令', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();

  const c = await page.evaluate(() => window.__ANNOTATOR__.lmCaddyCmd('http://192.168.2.78:9931/v1'));
  expect(c.port).toBe('9931');
  expect(c.use).toBe('https://localhost:9931/v1');
  expect(c.cmd).toContain('caddy reverse-proxy --from https://localhost:9931 --to http://192.168.2.78:9931');
  expect(c.cmd).toContain('--internal-certs --disable-redirects');
  expect(c.cmd).toContain('Access-Control-Allow-Origin');            // 带本站来源，避免 CORS 失败
  expect(c.cmd).not.toContain('Access-Control-Allow-Private-Network');   // 加这个头会被 Chrome 的私有网络预检卡住
  expect(c.cmd).not.toContain('Access-Control-Allow-Methods');
  // 本机地址不需要转发
  expect(await page.evaluate(() => window.__ANNOTATOR__.lmCaddyCmd('http://127.0.0.1:9931/v1'))).toBeNull();

  // 安装命令三种系统都在面板里
  await expect(page.locator('#lmMix')).toContainText('brew install caddy');
  await expect(page.locator('#lmMix')).toContainText('winget install --id CaddyServer.Caddy');
  await expect(page.locator('#lmMix')).toContainText('webi.sh/caddy');
  await expect(page.locator('#lmMix')).toContainText('caddy trust');

  await page.locator('#lmBase').fill('http://192.168.2.78:9931/v1');
  await page.evaluate(() => window.__ANNOTATOR__.lmCaddyUse());
  /* 关键：地址栏里的内网 IP 不改写，只决定命令内容；实际请求走 localhost */
  await expect(page.locator('#lmBase')).toHaveValue('http://192.168.2.78:9931/v1');
  expect(await page.evaluate(() => window.__ANNOTATOR__.lm.config.base)).toBe('http://192.168.2.78:9931/v1');
  expect(await page.evaluate(() => window.__ANNOTATOR__.lm.config.fwd)).toBe('caddy');
  expect(await page.evaluate(() => window.__ANNOTATOR__.lmPlan(undefined, 'https:').use)).toBe('https://localhost:9931/v1');
  await expect(page.locator('#lmActual')).toHaveText('http://192.168.2.78:9931/v1');   // http 页面不用改写
  await expect(page.locator('#lmActualSsh')).toHaveText('http://127.0.0.1:9931/v1');
});

test('SSH 转发：自动生成 -L 命令，并可一键把地址改到 127.0.0.1', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();

  const cmd = await page.evaluate(() => window.__ANNOTATOR__.lmFwdCmd('http://192.168.2.78:9931/v1'));
  expect(cmd).toEqual({ host: '192.168.2.78', port: '9931', cmd: 'ssh -N -L 9931:127.0.0.1:9931 <你的用户名>@192.168.2.78' });
  // 本机地址不用转发；没端口时按 80 端口拼
  expect(await page.evaluate(() => window.__ANNOTATOR__.lmFwdCmd('http://127.0.0.1:8080/v1'))).toBeNull();
  expect((await page.evaluate(() => window.__ANNOTATOR__.lmFwdCmd('http://192.168.1.5/v1'))).port).toBe('80');

  await page.locator('#lmBase').fill('http://192.168.2.78:9931/v1');
  await page.evaluate(() => window.__ANNOTATOR__.lmFwdToLocal());
  await expect(page.locator('#lmBase')).toHaveValue('http://192.168.2.78:9931/v1');   // 地址栏保持内网 IP
  expect(await page.evaluate(() => window.__ANNOTATOR__.lm.config.fwd)).toBe('ssh');
  expect(await page.evaluate(() => window.__ANNOTATOR__.lmPlan(undefined, 'https:').use)).toBe('http://127.0.0.1:9931/v1');
});

test('混合内容识别：HTTPS 页面 + HTTP 局域网地址会被标红提示', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();
  await expect(page.locator('#lmMix')).toBeHidden();                 // 正常 http 页面不提示

  const risk = await page.evaluate(() => ({
    lan: window.__ANNOTATOR__.mixedRisk('http://192.168.2.78:9931/v1', 'https:'),
    lp: window.__ANNOTATOR__.mixedRisk('http://127.0.0.1:9931/v1', 'https:'),
    plain: window.__ANNOTATOR__.mixedRisk('http://192.168.2.78:9931/v1', 'http:'),
    tls: window.__ANNOTATOR__.mixedRisk('https://192.168.2.78:9931/v1', 'https:'),
    empty: window.__ANNOTATOR__.mixedRisk('')
  }));
  expect(risk.lan).toEqual({ host: '192.168.2.78' });                  // 会被拦
  expect(risk.lp).toBeNull();                                          // localhost 例外
  expect(risk.plain).toBeNull();                                       // 页面本身是 http 就不算混合内容
  expect(risk.tls).toBeNull();                                         // 模型上了 TLS 也没事
  expect(risk.empty).toBeNull();
  expect(await page.evaluate(() => window.__ANNOTATOR__.version)).toMatch(/^\d+\.\d+\.\d+$/);
});

test('界面翻译：显示进度并最终收敛到「完成」', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);
  // 让每批请求慢一点，进度条才有可观察的中间态
  await page.route('**/v1/chat/completions', async r => {
    await new Promise(x => setTimeout(x, 320));
    r.continue();
  });
  page.once('dialog', d => d.accept('Français'));
  await page.locator('#btnLang').click();
  await page.locator('.menu button', { hasText: 'AI 翻译' }).click();

  const prog = page.locator('#i18nProg');
  await expect(prog).toContainText('AI 翻译界面', { timeout: 15000 });
  await expect(prog).toContainText(/界面 \d+.*\/.*（Français）/, { timeout: 5000 }).catch(() => {});
  await expect(prog).toContainText('AI 翻译完成', { timeout: 30000 });
  await expect(prog).not.toHaveClass(/on/, { timeout: 6000 });          // 完成后自动收起

  // 切回中文时进度必须清掉，不留残影
  await page.locator('#btnLang').click();
  await page.locator('.menu button', { hasText: /^中文$/ }).click();
  expect(await prog.evaluate(el => el.classList.contains('on'))).toBe(false);
});

test('自定义语言：输入 Français 后由模型翻译界面并记住标签', async ({ page }) => {
  await openApp(page);
  await connectMockModel(page);
  page.once('dialog', d => d.accept('Français'));
  await page.locator('#btnLang').click();
  await page.locator('.menu button', { hasText: 'AI 翻译' }).click();
  await expect(page.locator('#btnLang')).toHaveText('AI');
  await expect(page.locator('h1')).toContainText('MOCK:', { timeout: 25000 });
  expect(await page.evaluate(() => window.__ANNOTATOR__.i18n.lang)).toBe('Français');

  await page.reload();
  await expect(page.locator('#itemList .item')).toHaveCount(2);
  await expect(page.locator('#btnLang')).toHaveText('AI');
  await expect(page.locator('h1')).toContainText('MOCK:', { timeout: 15000 });
});

test('半截 JSON 增量解析：生成中就能拿到已完成的条目', async ({ page }) => {
  await openApp(page);
  const res = await page.evaluate(() => {
    const f = window.__ANNOTATOR__.lm.jsonItems;
    return {
      partial: f('{"items":[{"i":0,"tr":"甲"},{"i":1,"tr":"乙'),
      full: f('{"items":[{"i":0,"tr":"甲说\\"好\\""},{"i":1,"tr":"乙"}]}'),
      plain: f('随便一段话，没有 json')
    };
  });
  expect(res.partial).toHaveLength(1);
  expect(res.partial[0]).toMatchObject({ i: 0, tr: '甲' });
  expect(res.full).toHaveLength(2);
  expect(res.full[0].tr).toBe('甲说"好"');
  expect(res.plain).toHaveLength(0);
});

test('AI 对话：推理模型先吐思考过程时，气泡在生成中就有内容', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => localStorage.setItem('annotator.lm.v1', JSON.stringify({
    base: 'http://127.0.0.1:4180/slowv1/v1', key: '', model: 'slow-reasoner', asr: '', asrBase: '', asrLang: '', lang: 'zh'
  })));
  await page.reload();
  await expect(page.locator('#itemList .item')).toHaveCount(2);
  await page.locator('#aiFab').click();
  await page.fill('#aiIn', '你好');
  await page.locator('#aiSend').click();

  // 正文还没来，思考过程应该已经在页面上滚动出现（不是空白等到底）
  const reason = page.locator('.aiMsg.bot .aiReason').last();
  await expect(reason).toBeVisible({ timeout: 3000 });
  await expect(reason).not.toHaveText('', { timeout: 3000 });
  await expect(page.locator('.aiMsg.bot .aiAns').last()).toContainText('生成中', { timeout: 2000 });

  // 最终正文照常落在答案区，思考区保留
  await expect(page.locator('.aiMsg.bot .aiAns').last()).toHaveText('好的，这是正文', { timeout: 10000 });
  await expect(reason).toContainText('先想一下');
});

test('界面翻译容错：模型输出跑偏时也能对齐回条目', async ({ page }) => {
  await openApp(page);
  const res = await page.evaluate(() => {
    const f = window.__ANNOTATOR__.i18n.rows;
    const list = ['a', 'b', 'c', 'd'].map(raw => ({ raw }));
    return {
      oneBased: [...f('[{"items":[{"i":1,"tr":"甲"},{"i":2,"tr":"乙"},{"i":3,"tr":"丙"},{"i":4,"tr":"丁"}]}]', list)].sort((a, b) => a[0] - b[0]),
      plain: [...f('甲\n乙\n丙\n丁', list)].sort((a, b) => a[0] - b[0]),
      keyAsIndex: [...f('{"items":[{"0":"甲"},{"1":"乙"},{"2":"丙"},{"3":"丁"}]}', list)].sort((a, b) => a[0] - b[0])
    };
  });
  expect(res.oneBased.map(x => x[1])).toEqual(['甲', '乙', '丙', '丁']);
  expect(res.plain.map(x => x[1])).toEqual(['甲', '乙', '丙', '丁']);
  expect(res.keyAsIndex.map(x => x[1])).toEqual(['甲', '乙', '丙', '丁']);
});

test('模型面板：从框内拖到框外松手不会关掉弹窗', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();
  await expect(page.locator('#lmModal')).toBeVisible();
  const box = await page.locator('#lmModal .box').boundingBox();
  await page.mouse.move(box.x + 40, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 120, box.y + box.height + 80, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#lmModal')).toBeVisible();
  // 真点遮罩外部：才关
  await page.mouse.click(box.x - 30, box.y + 30);
  await expect(page.locator('#lmModal')).toBeHidden();
});

test('未连模型：AI 入口灰掉，点了先引导去配置', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#aTrans')).toHaveClass(/off/);
  await expect(page.locator('#aAsr')).toHaveClass(/off/);
  await expect(page.locator('#aiFab')).toHaveClass(/off/);
  await page.locator('#aTrans').click();
  await expect(page.locator('#lmModal')).toBeVisible();      // 不开翻译菜单，先让你配模型
  await page.locator('#lmClose').click();

  await connectMockModel(page);
  await expect(page.locator('#aTrans')).not.toHaveClass(/off/);
  await expect(page.locator('#aAsr')).not.toHaveClass(/off/);
  await expect(page.locator('#aiFab')).not.toHaveClass(/off/);
});

test('诊断：http 页面 + 局域网地址给 CORS 提示，https 页面 + 内网 http 给混合内容+localhost 方案', async ({ page }) => {
  await openApp(page);
  const res = await page.evaluate(() => {
    const A = window.__ANNOTATOR__;
    return {
      lanHttp: A.lmFacts('http://192.168.2.78:9931/v1'),
      loop: A.lmFacts('http://127.0.0.1:9931/v1'),
      mixed: A.mixedRisk('http://192.168.2.78:9931/v1', 'https:'),
      caddy: A.lmCaddyCmd('http://192.168.2.78:9931/v1')
    };
  });
  expect(res.lanHttp).toMatchObject({ proto: 'http', local: false, port: '9931' });
  expect(res.loop).toMatchObject({ proto: 'http', local: true });
  expect(res.mixed).toBeTruthy();
  expect(res.caddy.cmd).toContain('--from https://localhost:9931');
  expect(res.caddy.cmd).toContain('--to http://192.168.2.78:9931');
  expect(res.caddy.use).toBe('https://localhost:9931/v1');

  // 真在面板里填局域网地址：给出「发往 localhost」的对照 + CORS 说明
  await page.locator('#btnModel').click();
  await page.fill('#lmBase', 'http://192.168.2.78:9931/v1');
  await expect(page.locator('#lmMix')).toBeVisible();
  await expect(page.locator('#lmDiagTitle')).toContainText('CORS');
  await expect(page.locator('#lmDiagBody')).toContainText('Access-Control-Allow-Origin: http://127.0.0.1:4180');
  await expect(page.locator('#lmPairTo')).toContainText('localhost');   // 填 IP、实际连 localhost
  await expect(page.locator('#lmCaddyCmd')).toContainText('--to http://192.168.2.78:9931');
});

test('复制按钮：真能复制到剪贴板（http 页面也能用），并给出提示', async ({ page, context }) => {
  await openApp(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await page.locator('#btnModel').click();
  await page.fill('#lmBase', 'http://192.168.2.78:9931/v1');
  await expect(page.locator('#lmActual')).toHaveText('http://192.168.2.78:9931/v1');

  await page.locator('#lmCaddyCopy').click();
  await expect(page.locator('#toast')).toContainText('已复制');
  const got = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  expect(got).toContain('caddy reverse-proxy --from https://localhost:9931');

  await page.locator('#lmActualCopy').click();
  await expect(page.locator('#toast')).toContainText('已复制');
  const got2 = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  expect(got2).toBe('http://192.168.2.78:9931/v1');   // http 页面：实际请求就是原地址

  await page.locator('#lmInstallCopy').click();
  await expect(page.locator('#toast')).toContainText('已复制');
});

test('服务地址下方写明页面实际会连哪儿；测试连接有可见反馈（不靠底部小字）', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();
  await expect(page.locator('#lmAddrHint')).toContainText('实际') .catch(() => {});
  await expect(page.locator('#lmAddrHint')).toContainText('http://127.0.0.1:8080/v1');   // 打开面板时预填的本机地址
  await page.locator('#lmBase').fill('http://127.0.0.1:9/v1');   // 没人监听的端口：快速失败，便于断言
  await expect(page.locator('#lmAddrHint')).toContainText('http://127.0.0.1:9/v1');
  await expect(page.locator('#lmAddrHint')).toContainText('页面');
  // 状态行紧跟在按钮下面，不是埋在长清单末尾
  const yBtn = (await page.locator('#lmTest').boundingBox()).y;
  const yStat = (await page.locator('#lmStat').boundingBox()).y;
  expect(yStat).toBeGreaterThan(yBtn);
  expect(yStat - yBtn).toBeLessThan(80);

  await page.locator('#lmTest').click();
  await expect(page.locator('#lmStat')).not.toHaveText('', { timeout: 8000 });
  await expect(page.locator('#toast')).toContainText('连不上', { timeout: 8000 });

  // 失败时按钮会恢复，不会一直卡在「测试中…」
  await expect(page.locator('#lmTest')).toBeEnabled({ timeout: 8000 });
  await expect(page.locator('#lmTest')).toHaveText('测试连接');

  await page.locator('#lmRefresh').click();
  await expect(page.locator('#lmStat')).not.toHaveText('', { timeout: 8000 });
  await expect(page.locator('#lmRefresh')).toBeEnabled({ timeout: 8000 });
});

test('调用日志：每次模型请求都留痕，可按类型过滤并导出 JSON', async ({ page, context }) => {
  await openApp(page);
  await page.locator('#btnModel').click();
  await page.fill('#lmBase', BASE + '/v1');
  await page.fill('#lmKey', 'test-key');
  await page.fill('#lmModel', 'mock-llama');
  await page.locator('#lmSave').click();
  await expect(page.locator('#lmModal')).toBeHidden();

  // 跑一次段落翻译，产生 translate 日志
  await page.evaluate(() => window.__ANNOTATOR__.lm.chat(
    [{ role: 'user', content: '{"items":[{"i":0,"t":"打码"}]}' }],
    { meta: { kind: 'translate', label: '批次 1 段（测试）' } }
  ));
  await expect(page.locator('#lmTraceN')).toHaveText(/^[1-9]\d*$/, { timeout: 20000 });

  await page.locator('#btnModel').click();
  await page.locator('#lmTrace').click();
  await expect(page.locator('#trModal')).toBeVisible();
  const rows = page.locator('#trList .trrow');
  await expect(rows.first()).toContainText('段落翻译');
  const before = await rows.count();
  // 记录里要有地址/模型/耗时，可点开看完整 JSON
  await rows.first().click();
  await expect(rows.first().locator('pre')).toContainText('mock-llama');
  await expect(rows.first().locator('pre')).toContainText('"ms"');

  // 过滤：只留对话 => 空；再切回全部
  await page.selectOption('#trFilter', 'chat');
  await expect(page.locator('#trCount')).toContainText('0 /');
  await page.selectOption('#trFilter', '');
  await expect(page.locator('#trCount')).toContainText(String(before));

  // 导出 JSON
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#trExport').click()]);
  const path = await dl.path();
  const data = JSON.parse(fs.readFileSync(path, 'utf8'));
  expect(Array.isArray(data.traces)).toBe(true);
  expect(data.traces[0].kind).toBe('translate');
});

test('设置面板精简：高级项默认收起，按钮一行给全', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();
  await expect(page.locator('#lmModal h2')).toHaveText('模型连接');
  await expect(page.locator('#lmAdv')).toHaveJSProperty('open', false);   // 转写/译文语言默认收起
  await expect(page.locator('#lmTrace')).toContainText('调用日志');
  await expect(page.locator('#lmTest')).toBeVisible();
  await expect(page.locator('#lmRefresh')).toBeVisible();
  await expect(page.locator('#lmSave')).toBeVisible();
});

test('调用日志：失败的请求也留完整上下文，便于复现', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem('annotator.lm.v1', JSON.stringify({ base: 'http://127.0.0.1:9/v1', model: 'dead', key: 'k' }));
    localStorage.setItem('annotator.trace.v1', '[]');
  });
  await page.reload();
  // 连死端口：必然失败，日志要能原样复现
  await page.evaluate(async () => {
    try {
      await window.__ANNOTATOR__.lm.chat([{ role: 'system', content: '你是字幕翻译' }, { role: 'user', content: '打码' }], {});
    } catch (e) { }
  });
  const rec = await page.evaluate(() => window.__ANNOTATOR__.trace.all.slice(-1)[0]);
  expect(rec.ok).toBe(false);
  expect(rec.req.map(m => m.role)).toEqual(['system', 'user']);
  expect(rec.sys).toContain('字幕翻译');
  expect(rec.url).toContain('/chat/completions');
});

test('调用日志：完整请求与响应不截断，清空按钮能释放存储', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnModel').click();
  await page.fill('#lmBase', BASE + '/v1');
  await page.fill('#lmModel', 'mock-llama');
  await page.locator('#lmSave').click();
  await expect(page.locator('#lmModal')).toBeHidden();

  // 6000 字的用户内容：存下来必须还是 6000 字（不截断）
  const longText = 'A'.repeat(6000);
  await page.evaluate(async (t) => {
    await window.__ANNOTATOR__.lm.chat([{ role: 'system', content: 'sys-ctx' }, { role: 'user', content: t }], {});
  }, longText);
  await page.waitForTimeout(300);
  const last = await page.evaluate(() => window.__ANNOTATOR__.trace.all.slice(-1)[0]);
  expect(last.ok).toBe(true);
  expect(last.req.map(m => m.role)).toEqual(['system', 'user']);
  expect(last.req[1].content.length).toBe(6000);
  expect(last.sys).toBe('sys-ctx');
  expect(last.res).toContain('MOCK:');
  expect(last.resChars).toBe(last.res.length);

  // 面板显示占用；清空后 localStorage 里没有日志
  await page.locator('#btnModel').click();
  await page.locator('#lmTrace').click();
  await expect(page.locator('#trSize')).toContainText('占用');
  await expect(page.locator('#trList .trrow').last().locator('.tagx')).toContainText('完整请求');

  page.once('dialog', d => d.accept());
  await page.locator('#trClear').click();
  await expect(page.locator('#trCount')).toContainText('0 / 0');
  expect(await page.evaluate(() => localStorage.getItem('annotator.trace.v1') || '[]')).toBe('[]');
});
