# 音视频标注台

录音文稿校对、视频划重点、视频打码，一个网页全搞定。**纯前端单文件，没有后端，不向任何服务器上传。**

- 在线用：`https://LY1806620741.github.io/datamark/`
- 离线用：下载 `index.html` 双击（Chrome / Edge；「连接目录」需 https 或 localhost）

![录音文稿校对](docs/screenshot.png)

## 三步上手

1. **放素材**：点「导入媒体」选文件，或「连接目录」读入整个目录（媒体与已有标注一起恢复）。
2. **标注**：左侧选中条目——音频改文稿、标重点、填译文；视频选「划重点 / 打码」后在画面拖框。
3. **带走**：点「导出标注」，拿单一数据文件或只读预览 HTML。

首次访问自动走一遍引导；右上「引导」可重看。

## 功能

| 模块 | 能做什么 |
|---|---|
| 录音 | 逐段改说话人与时间码、★ 标重点、搜索；每段人工译文 + 双语对照，导出双语 SRT |
| 视频 | 画面拖框生成区域，带起止时间；划重点可导出烧标注截图 |
| 打码 | 真实马赛克像素化（非半透明块），按时间区间生效，可导出整段打码视频 |
| 目录 | 连接本地目录后即时覆盖写入**唯一** `annotations.json`，并自动生成 `README.md` |
| 只读包 | 导出独立 HTML（可内嵌媒体），对方双击即可看能播、但不改 |
| 自带模型 | 可接本机 / 局域网的 OpenAI 兼容服务，做 AI 翻译与音频转写（可选） |
| 连接诊断（地址不改写） | 地址栏保留你填的内网 IP（只用于生成命令）；https 页面下实际请求自动走 `https://localhost:<端口>/v1`（Caddy）或 `http://127.0.0.1:<端口>/v1`（SSH），面板两行都给出并可一键复制/切换通道 |
| 连接诊断原文 | 模型面板按「当前页面 http/https × 模型地址 本机/局域网 × http/https」给结论：混合内容（https 页面连内网 http）直接给出 Caddy 一行 `--from https://localhost:<端口> --to http://<内网IP>:<端口>`，并显示「你填 IP、页面实际连 localhost」的对照；http 页面连内网给出 CORS 来源；localhost 说明是允许的例外 |
| AI 对话 | 右下角悬浮球，可拖到任意位置（记住位置），点开直接和模型聊；生成中边出字，推理模型的思考过程实时显示并自动下滚 |
| 界面语言 | 中文 / English / AI 翻译三档；中英内置词条，AI 档一次整批发给模型并缓存 |

![视频划重点与打码](docs/video.png)

## 接自己的模型（可选）

不连模型也能用全部标注功能。想补「AI 翻译」和「转写」时，点右上「模型」填一个 **OpenAI 兼容**地址：

| 你用的 | 地址填 |
|---|---|
| llama.cpp `llama-server` | `http://127.0.0.1:8080/v1` |
| Ollama | `http://127.0.0.1:11434/v1` |
| 局域网另一台机器 | `http://192.168.1.20:8080/v1` |

点「测试连接」→ 保存，音频页就能用：

- **AI 翻译 ▾**：把文稿原文翻成译文，回填译文栏（可只翻空译文、只翻 ★ 段）。整篇一次发过去（≤40 段），模型有完整上下文、术语更统一；不成功才自动拆成 12 段重试
- **AI 对话**：右下角悬浮球拖到顺手的位置，点开就是个聊天窗（Enter 发送），能问打码怎么盖、稿子怎么翻、导出包怎么给别人
- **转写 ▾**：把音频转成文稿段落；其中**「转写并翻译」一次点击**就从录音拿到双语文稿
- 转写需要 `/v1/audio/transcriptions`：`whisper.cpp server`、faster-whisper，或 llama-server 加载带音频编码器的模型（Qwen3-ASR / Voxtral / Qwen2-Audio，启动时要 `--mmproj`）
- 转写服务可以和对话模型分开：面板里的「转写服务地址」留空则沿用主地址；两个服务不同端口时（如 8080 LLM / 8081 ASR）分别填

模型跑在你自己机器上，文字不出内网。

面板很薄：地址、模型、Key 三格，加上「测试连接 / 拉取模型 / 调用日志 / 保存」一行；转写地址、转写模型、译文语言收在最下面「转写与译文（可选）」，平时不用展开。

**API Key 只存在你本机浏览器**（localStorage），不进仓库、不进导出包。这个页面是公开托管的，别把自己的 Key 写进源码。

连不上按顺序查：① 服务在跑、端口对；② CORS 放行本站来源（llama-server 默认 `--cors-origins *`，Ollama 需设 `OLLAMA_ORIGINS` 后重启）；③ 首次调用浏览器会问「允许访问本地网络」，点允许。

**在线版连局域网模型会被拦**：线上页是 `https://`，浏览器禁止它请求 `http://192.168.x.x`（控制台报 `Mixed Content`），这不是工具的问题。三条路：

- **Caddy 一行转发成 HTTPS**：装一次（macOS `brew install caddy` / Windows `winget install --id CaddyServer.Caddy -e` / Linux `curl -sS https://webi.sh/caddy | sh`，面板会按你的系统自动给对应那条），跑 `caddy trust` 让自签根证书进系统库，再执行面板里给的那条 `caddy reverse-proxy --from https://localhost:9931 --to http://192.168.2.78:9931 --internal-certs --disable-redirects --header-down "Access-Control-Allow-Origin: <本站来源>"`，地址栏仍填内网 `http://192.168.2.78:9931/v1`，页面实际请求 `https://localhost:9931/v1`。别再加 `Access-Control-Allow-Private-Network`：Chrome 看到它会要求私有网络预检，旧 llama-server 不回就反而连不上。
- **SSH 转发（不用装东西）**：`ssh -N -L 9931:127.0.0.1:9931 你的用户名@192.168.2.78`，然后把地址改成 `http://127.0.0.1:9931/v1`。浏览器允许 HTTPS 页面访问 `127.0.0.1`，不算混合内容。面板里会自动拼好这条命令，点「改用 127.0.0.1」还能一键换地址。
- 把 `index.html` 存到本地，在该目录跑 `python3 -m http.server 8000`，用 `http://127.0.0.1:8000/index.html` 打开——页面变 HTTP，局域网地址也能直连。
- 给模型上 TLS：`mkcert` 签证书、客户端装根证书，`llama-server --ssl-cert-file … --ssl-key-file …`，地址改 `https://`。
- 上层套个 HTTPS 隧道：Cloudflare Tunnel、`ngrok http 9931`、`tailscale serve`。

别用 `file://` 双击打开：那不是可信上下文，浏览器会关掉「选本地目录」。

## 可追溯：调用日志

面板里的「调用日志 N」点开就是一份本地调用记录，每次向模型发请求都留一条：

- 时间、任务类型（AI 对话 / 段落翻译 / 界面翻译 / 转写）、模型名、流式与否
- 耗时、首字延迟（ttfb）、请求字符数、响应字符数
- 结果片段；失败时记错误原文
- 段落翻译会把 trace id 挂在对应段落上（`segments[].trTrace`），在 `annotations.json` 里能反查到是哪次请求翻的

可按类型过滤、点一行展开完整 JSON、导出成 `model-traces-*.json`、清空。只存 localStorage（最多 400 条），不上传。

## 翻译怎么才稳、才快

1. **先建测评集**：`eval/translation-set.json` 里有 12 条界面文案 + 12 段录音原文，每条带 `expect`（命中任一关键词就算对）、`keep`（占位符/数字必须保留）、`forbid`（界面文案不许带句号）、`terms`（术语必须出现）。
2. **跑分**：`npm run eval`，用环境变量指向你的模型（Key 只放环境变量，别提交）：

```bash
LM_BASE=http://127.0.0.1:8080/v1 LM_MODEL=qwen2.5-7b-instruct LM_KEY=sk-xxx \
  npm run eval -- --prompt A --batch 30 --out eval/report-A.json
```

输出 `coverage`（译出条数占比）、`passRate`（逐条合格率）、`termHitRate`（术语命中）、`firstBatchMs`、`totalMs`。达标线建议 **coverage ≥ 90%、passRate ≥ 70%**。

3. **调提示词**：`tools/eval-translate.mjs` 里内置 A/B 两套（A = 严格 JSON + 术语表，B = 少规则 + 例子驱动）。改 `--prompt B` 对比，或者直接改 `PROMPTS` 里的 `sys` 再跑，用同一套集子反复刷，别凭手感。
4. **调批大小**：`--batch 30` 一次 30 条最平衡；掉条严重就降到 12；模型强（32B 以上）可以到 40。
5. **实测经验**：整批一次发的术语一致性最好；420 条一次性发会截断、也会让首字更久——所以应用里是「≤40 段整批，超出 20 段一批」，界面文案 12/30 一批、并发 3、失败拆 6 条重试。
6. **纯数字不送模型**：计数器的「7」「18」这种每次变化都发一次请求只会拖慢，现在直接跳过。

## 界面语言

右上角按钮三档：**中文 / English / AI 翻译**。

- 中英是内置词条，不连模型也能用，秒切。
- 首次打开没选过时跟随浏览器：`zh-*` 中文、`en-*` 英文。
- **AI 翻译**：连上模型后可用。浏览器是其他语言（如 ja、fr）就直接翻成它；否则弹一次输入框，填 `Français`、`Deutsch`、`粤语` 都行。结果缓存在浏览器，下次直接生效。
- 切只改界面文案，文稿、文件名、标注说明不动；切回中文按原值还原。
- 长段落（>150 字，比如帮助正文）不送模型，保持中文。

## 目录与数据

```
你的目录/
├── annotations.json   # 唯一数据文件：文稿、标记、区域、译文
├── README.md          # 首次连接自动生成，说明数据格式
└── 会议录音.mp3        # 原文件不动
```

区域坐标按媒体原始像素记录，换同尺寸素材可直接复用。

## 隐私与无后端

- 无后端、无账号、无统计、无 Cookie、无第三方脚本或 CDN，断网可用。
- 数据只在你的浏览器（IndexedDB）或你亲手选的目录里；媒体不上传。
- 整个工具就是一个 HTML 文件，源码可自查，没有任何上传逻辑。
- 只读预览包同样不联网：数据与媒体内嵌在同一个文件里。

## 浏览器与限制

- 「连接目录」依赖 Chrome/Edge + https/localhost；其他情况退化为浏览器本地库 + 下载。
- 打码是静态矩形、只在区间内生效，移动中的敏感信息需多打几段框，不做逐帧跟踪。
- 导出打码视频为实时录制（耗时≈片长，期间别切走标签页），输出 VP9/Opus。

## 开发

```bash
npm start                 # 零依赖静态服务，默认 4180
npm install && npx playwright install chromium
npm test                  # 34 条端到端用例（含 mock 的 /v1 模型接口）
npm run eval -- --prompt A --batch 30   # 翻译测评（需 LM_BASE/LM_MODEL，可选 LM_KEY）
```

推送 `dev` 会自动跑 CI（`.github/workflows/ci.yml`）并由 `pages.yml` 发布 Pages（Settings → Pages → Source 选 **GitHub Actions**）。

## License

MIT
