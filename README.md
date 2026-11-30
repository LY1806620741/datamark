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

连不上按顺序查：① 服务在跑、端口对；② CORS 放行本站来源（llama-server 默认 `--cors-origins *`，Ollama 需设 `OLLAMA_ORIGINS` 后重启）；③ 首次调用浏览器会问「允许访问本地网络」，点允许。

**在线版连局域网模型会被拦**：线上页是 `https://`，浏览器禁止它请求 `http://192.168.x.x`（控制台报 `Mixed Content`），这不是工具的问题。三条路：

- **Caddy 一行转发成 HTTPS**：装一次（macOS `brew install caddy` / Windows `winget install --id CaddyServer.Caddy -e` / Linux `curl -sS https://webi.sh/caddy | sh`，面板会按你的系统自动给对应那条），跑 `caddy trust` 让自签根证书进系统库，再执行面板里给的那条 `caddy reverse-proxy --from https://localhost:9931 --to http://192.168.2.78:9931 --internal-certs --disable-redirects --header-down "Access-Control-Allow-Origin: <本站来源>"`，地址栏仍填内网 `http://192.168.2.78:9931/v1`，页面实际请求 `https://localhost:9931/v1`。别再加 `Access-Control-Allow-Private-Network`：Chrome 看到它会要求私有网络预检，旧 llama-server 不回就反而连不上。
- **SSH 转发（不用装东西）**：`ssh -N -L 9931:127.0.0.1:9931 你的用户名@192.168.2.78`，然后把地址改成 `http://127.0.0.1:9931/v1`。浏览器允许 HTTPS 页面访问 `127.0.0.1`，不算混合内容。面板里会自动拼好这条命令，点「改用 127.0.0.1」还能一键换地址。
- 把 `index.html` 存到本地，在该目录跑 `python3 -m http.server 8000`，用 `http://127.0.0.1:8000/index.html` 打开——页面变 HTTP，局域网地址也能直连。
- 给模型上 TLS：`mkcert` 签证书、客户端装根证书，`llama-server --ssl-cert-file … --ssl-key-file …`，地址改 `https://`。
- 上层套个 HTTPS 隧道：Cloudflare Tunnel、`ngrok http 9931`、`tailscale serve`。

别用 `file://` 双击打开：那不是可信上下文，浏览器会关掉「选本地目录」。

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
npm test                  # 32 条端到端用例（含 mock 的 /v1 模型接口）
```

推送 `dev` 会自动跑 CI（`.github/workflows/ci.yml`）并由 `pages.yml` 发布 Pages（Settings → Pages → Source 选 **GitHub Actions**）。

## License

MIT
