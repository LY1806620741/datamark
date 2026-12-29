# 需求文档 · 音视频标注台

> 本文记录用户提出的原始需求、落地方式、验收标准与边界，作为后续迭代依据。

## 一、原始需求

用户拿到两个自建 HTML 工具（录音校对器、视频标记预览），要求参考并融合为一个新工具：

1. 能做录音的**文字标注**、视频的**划重点**以及**打码**；无后端，纯前端。
2. **人工翻译**，或者……（原话在此截断，落地时按"每段人工译文 + 双语对照 + 双语 SRT"实现）。
3. **去除所有非通用的隐私数据**（原始案号、姓名、公司、钱包地址、git hash、真实文件名与备注不得出现）。
4. 后续追加：
   - 功能简洁、界面简洁，但**首次访问必须有引导**；
   - 支持**本地文件目录标注与即时写入**，数据导出到使用者根目录，**最好只有一份数据文件**避免文件爆炸，并附带一份 `readme.md` 教人使用；
   - 能导出**只读的打包 HTML**（带预览）到使用者根目录；
   - 能发布部署到 **GitHub Pages** 供人访问；
   - **测试落进 GitHub Actions**，保证功能不出偏差；
   - 整理出 `need.md` 需求文档与面向使用者的 `readme.md`，讲清**隐私 / 无后端设计**；
   - 提交一版到 GitHub `dev` 分支并部署。
5. 第二轮追加（模型接入）：
   - 支持连接**本机 / 局域网**的私有模型，用于1) **页面翻译**：把文稿段落翻成译文并回填译文栏；2) **录音转文字**：把音频转成文稿段落。
   - 不引入第三方 SDK，保持零依赖、可审计、断网可用的底线。
   - 追加：**配置了大模型后，允许把界面提示等文案翻译成当前语言**（或用户要求的语言），但只翻界面、不动用户数据。
   - 追加：支持**自定义语言**，并默认跟随**浏览器语言**（中英内置、离线可用；其他语言连模型后自动切换）。
   - 已明确：事实标准是 OpenAI Chat Completions（`POST /v1/chat/completions`、`GET /v1/models`），llama.cpp `llama-server`、Ollama（`localhost:11434/v1`）、LM Studio、vLLM 均兼容；转写走 `POST /v1/audio/transcriptions`。

## 二、功能落地

| 需求 | 实现 |
|---|---|
| 录音文字标注 | 文稿逐段编辑（说话人/时间码/原文）、★ 重点、搜索、按时间码重排、`【说话人】mm:ss` 文本导入导出 |
| 视频划重点 | 画布拖框生成 `rect` 区域，带起止时间与说明文字；可导出截图（标注烧入） |
| 视频打码 | 真实马赛克：离屏降采样 + 柔化，按区域大小自适应块径；区域有 `t0/t1`；可整片重绘导出 |
| 纯前端 | 单文件 HTML，无任何网络请求、无第三方依赖；数据存 IndexedDB 或用户目录 |
| 人工翻译 | 每段 `tr` 译文栏 + 双语对照视图 + 双语 SRT 导出 |
| 本机/局域网模型 | 右上「模型」面板配置 OpenAI 兼容地址（自动补 `/v1`）、可选 API Key、拉取模型列表、测试连接、配置存 localStorage；仅约 40 行 `fetch`，无第三方库 |
| AI 翻译（可选） | 音频页「AI 翻译 ▾」：翻译空译文（保留已改）/ 全部重译 / 只翻当前筛选 / 只翻 ★ 段；每批 ≤12 段，要求模型只回 JSON，按序号回填 `tr` |
| 一键录音翻译（可选） | 「转写 ▾ → 转写并翻译」：先 ASR 出段落，再逐段 LLM 翻译，一次点击拿到双语文稿（`transcribeAndTranslate`） |
| 双服务地址（可选） | 「转写服务地址」可空，留空沿用主地址；支持 LLM(8080) + ASR(8081) 分开部署 |
| 转写（可选） | 音频页「转写 ▾」：把音频 POST 到 `/audio/transcriptions`；Qwen3-ASR 等只接受 JSON 的服务直接用 `response_format=json`，支持段级时间戳的服务才用 `verbose_json` 与 `timestamp_granularities`，400 时再降级 `json`，按 segments 建段，可替换或追加（保留原说话人） |
| 界面语言（可选模型） | 右上语言按钮三档：中文 / English / AI 翻译（AI 档=模型翻译，浏览器语言非中英时直接用、否则 prompt 输入任意语言名）；首访按 navigator.language 判定，非内置语言先中文并记 pending，连上模型后自动切；中英内置词条表（约 50 条）→ 未命中且长度 ≤150 字的文案批量送模型翻译，结果按语言缓存到 localStorage；MutationObserver 在重渲染后自动补译；切回中文按原值还原 |
| AI 对话（可选） | 右下角悬浮球可拖动、记住位置；点开即聊，走同一个 `/v1/chat/completions`，`stream:true` 优先 SSE |
| 边生成边显示 | 对话/翻译/界面翻译一律流式：一是首字未到先显示「生成中/思考中 Ns」计时，不留空白；二是把推理模型的 `reasoning_content` 当「思考过程」实时显示；三是翻译用增量 JSON 解析（`jsonItems`），模型吐一条就回填一条，不等整段结束。本地/私网 Qwen 类模型的普通问答默认关闭思考，可通过「深度思考」开关开启 |
| AI 入口门禁 | 没连上模型时「AI 翻译 ▾」「转写 ▾」和 AI 悬浮球统一置灰（仍可点击，点了直接弹模型面板），语言菜单里 AI 档标为「先连模型」 |
| Caddy 一行（最小可用） | `caddy reverse-proxy --from https://localhost:<端口> --to http://<内网IP>:<端口> --internal-certs --disable-redirects --header-down "Access-Control-Allow-Origin: <本站来源>"`；只补 ACAO 一条，不加 `Access-Control-Allow-Private-Network`（会触发私有网络预检，上游不回就失败） |
| 连接诊断（页面协议 × 地址类型） | 「服务地址」下面常驻一行：页面实际会请求哪里（转发时是 https://localhost:<端口>/v1，否则原地址）；测试/拉取的进度与结果就在按钮下方，失败有 toast |
| 旧描述 | 地址栏保留用户填的内网 IP，不改写；https 页面下实际请求自动改走 localhost（Caddy https / SSH http 两通道可切），面板显示「实际请求」并支持复制 |
| 诊断原文 | 按当前页面 http/https、模型地址本机/局域网、http/https 动态给结论：https 页面连内网 http → 混合内容，展示「填内网 IP、实际连 https://localhost:<端口>」对照与 Caddy 一行；http 页面连内网 → CORS 来源；https + localhost http → 属允许例外；file:// → 目录选择不可用 |
| 内网安全 | 公网 https 页面访问本机/局域网 http 会被混合内容拦：面板识别并给 SSH `-L` / Caddy 一行转发与按系统安装命令；不要把 loopback 谎报成局域网（会被 PNA 拦） |
| 隐私脱敏 | 标题通用化、示例数据为通用功能讲解会议、无案号/姓名/公司/钱包/git hash；仓库内同为示例数据 |
| 首次引导 | 三步聚光灯引导（导入 → 标注 → 导出），首次自动出现，完成后写入 localStorage，不再打扰；右上「引导」可重放 |
| 目录标注 + 即时写入 | `showDirectoryPicker` 授权目录 → 扫描媒体 → 恢复 `annotations.json` → 每次改动防抖 1.2s 覆盖写入同一文件；`pagehide`/`visibilitychange` 立即落盘 |
| 单一数据文件 | 目录里只维护 `annotations.json`（+ 自动生成的 `README.md`），不产生每项一文件的碎片 |
| 只读预览包 | 用"页面初始模板 + 内嵌 JSON + data URL 媒体"生成独立 HTML：`__BUNDLE__` 模式启动，隐藏全部编辑入口、字段只读、可播放可看标注 |
| GitHub Pages | `pages.yml` 打包 `index.html` + 文档到 `_site` 后发布 |
| GitHub Actions 测试 | `ci.yml` 跑 Playwright 端到端 32 条用例（含 mock 的 `/v1` 模型接口） |

## 三、验收标准

- [x] 首屏无控制台报错，示例项目可直接操作
- [x] 首次访问出现引导，走完不再出现；可手动重看
- [x] 文稿修改、重点标记、译文刷新后仍在（IndexedDB）
- [x] SRT / TXT / Markdown 导出内容正确
- [x] 视频拖框生成区域，起止时间可改，截图可导出
- [x] 界面翻译分批并发（首屏可见文案先翻）、输出跑偏也能对齐、思考区自动下滚、模型弹窗从框内拖到框外不关闭
- [x] 对话与翻译边生成边回填：推理模型先出思考过程时，气泡已有内容；半截 JSON 也能先拿到已完成条目
- [x] **打码像素级验证**：开关「显示标注」两帧差异像素应落在框内
- [x] 目录连接后只出现 `README.md` + `annotations.json` 两个文件，编辑后内容即时更新
- [x] 只读预览包离线可打开、无编辑入口、`contenteditable=false`、媒体可播
- [x] 项目 JSON 往返后项数与项目名一致
- [x] 模型面板：测试连接成功、模型列表进入 datalist、保存后刷新仍生效
- [x] AI 翻译：空译文被回填、已有译文不被覆盖、结果写回项目数据
- [x] 转写：音频转成段落并替换原段落（说话人沿用原下标）
- [x] 只读预览包隐藏「模型 / AI 翻译 / 转写」入口
- [x] 一键转写并翻译：段数与译文同时落库
- [x] 转写地址独立：主地址指向死端口时转写仍成功
- [x] 界面语言：英文内置词条生效、文稿内容不被翻译、切回中文完整还原
- [x] 界面语言：非内置语言走模型翻译并写入缓存，刷新后仍生效
- [x] 界面语言：浏览器为 en-US 时首访自动英文；自定义 Français 生效且标签持久化
- [x] CI 全绿（24/24）

## 四、边界与非目标

- 不内置任何模型权重、不代跑推理：机器翻译与语音识别**可选**，需用户自备本机/局域网 OpenAI 兼容服务；没连模型时全部标注功能照旧可用。
- 浏览器限制需用户侧配合：Ollama 默认只放行 localhost 来源（需设 `OLLAMA_ORIGINS`）；`file://` 打开时多数浏览器禁止连本机服务。
- 打码为静态矩形，不做逐帧目标跟踪；移动中的敏感信息需多打几段框。
- 不做账号、协作、云同步、服务端存储。
- 只读包内嵌媒体上限 80MB，超出则不带媒体（标注仍可看）。
- 导出视频为浏览器编码（VP9/Opus MP4 或 WebM），需要 H.264 时由用户本地转码。
- `showDirectoryPicker` 依赖 Chrome/Edge + https/localhost；其他环境退化为浏览器本地库 + 下载。

## 五、关键设计决策

1. **单文件应用**：`index.html` 内联 CSS/JS，无构建、无依赖，便于审计与离线分发。
2. **数据模型统一**：`P = {name, items[]}`；音频项 `segments[{sp,sec,text,tr,mark}]`；视频项 `marks[{t,note}]` + `regions[{kind,x,y,w,h,t0,t1,label}]`，坐标按媒体原始像素。
3. **存储分层**：`Store` 抽象优先 IndexedDB（`kv` + `blob`），失败降级 localStorage；目录授权后可即时写盘。
4. **只读包生成**：不在运行时抓取自身源码（`file://` 下不可靠），改为启动时捕获**未变更的模板 HTML**，导出时注入 `bundleData` 与 `__BUNDLE__` 标记，体积小、逻辑与主程序共用。
5. **隐私优先**：无任何外链请求；示例数据通用化；只读包 `noindex`。
6. **模型接入零依赖**：不引 `openai` / `ollama` / AI SDK，直接手写 `fetch` 调 `/v1`，既避免体积与供应链风险，也保证源码可审计、断网时不影响标注主流程。
7. **模型能力可选挂载**：翻译只看 `seg.tr`，转写只写 `it.segments`，与既有数据模型完全复用，导出（JSON / 单文件目录 / 只读包）无需改动。

## 六、目录结构

```
media-annotator/
├── index.html                 # 应用本体（唯一交付文件）
├── README.md                  # 使用者文档
├── need.md                    # 本需求文档
├── docs/                      # README 截图
├── eval/
│   ├── translation-set.json   # 翻译测评集（12 界面 + 12 段落，带 expect/keep/forbid/terms）
│   └── report-*.json          # 跑分报告（本地生成，已 gitignore）
├── tools/
│   └── eval-translate.mjs     # 测评脚本（A/B 提示词、批大小、coverage/passRate/术语命中）
├── tests/
│   ├── annotator.spec.js      # 34 条端到端用例
│   ├── server.mjs             # 零依赖静态服务器 + 假 /v1 模型接口
│   └── fixtures/demo.mp4      # 测试素材
├── playwright.config.js
├── package.json
└── .github/workflows/{ci.yml,pages.yml}
```

## 十、v1.5.0 增补（设置精简 / 调用日志 / 测评集）

- **设置面板精简**：标题「模型连接」，说明压成一行；服务地址→实际请求→模型/Key 三格；按钮一行「测试连接 / 拉取模型 / 调用日志 N / 保存」；转写地址、转写模型、译文语言收进 `<details id="lmAdv">`，默认收起。
- **调用日志（trace）**：`annotator.trace.v1` 存最近 400 条，记录 kind（chat/translate/ui/asr）、时间、模型、stream、ms、ttfb、reqChars、resChars、响应片段、错误。面板「调用日志 N」打开 `#trModal`：按类型过滤、展开看完整 JSON、导出、清空；段落翻译把 trace id 写进 `segments[].trTrace`，随 `annotations.json` 落盘可反查。
- **修掉的旧 bug**：① 界面翻译把计数器「7」「8」当文案反复送模型，导致进度永远停在「完成 1 条」、胶囊不收起——现在纯数字/符号/单字符直接跳过；② 进度改按「已落地译文的节点」统计，不再查缓存。
- **翻译测评集**：`eval/translation-set.json` + `tools/eval-translate.mjs`，`npm run eval` 出 coverage / passRate / termHitRate / firstBatchMs；提示词 A（严格 JSON+术语表）/B（例子驱动）可对比，用来把「翻得对不对」变成可量化指标。
- **Key 不入库**：用户提供的 API Key 只走输入框（localStorage）或测评脚本的环境变量 `LM_KEY`，仓库与 Pages 页面里不出现。

## 十一、v1.5.1→v1.5.2（日志全量可复现，只保留手动清空）

- **全量不截断**（v1.5.2 定稿）：每条日志存完整 `messages`、完整 `res`、`sys` 原文、`url`、耗时/首字延迟/字符数；AI 对话另存 `think`。
- **不自动删**：无条数上限、无字节预算、无字段裁剪；写满 localStorage 只提示一次「去清空」，绝不悄悄丢正要排查的那条。
- **只保留清空**：`#trClear` 一键清空并释放占用（带确认），`#trExport` 导出全量 JSON，`#trSize` 实时显示占用。
