# 访谈工作台 · 双语核意页（修复版）

参与者在手机上核对人工译文的核意页。本仓库交付**修复后的前端发布版**（`dist/`）、
样例环境服务端（`lab.py`）、Chromium 实测脚本（`tests/`）与实测记录（`实测记录.md`）。
所有数据均为虚构，译稿与校对说明文本全部来自题目附件，未新增人工文本。

## 修复内容（仅改前端发布版，服务端逻辑未动）

附件原始发布版（留存于 `tests/original/` 作对照）存在三个缺陷，修复见 `dist/app.js`、`dist/index.html`：

1. **长译稿把核意入口推出屏幕**：旧版译稿区高度随内容增长，15 段校对说明到达后
   确认入口顶边从 273.4px 移到 914.4px（位移 641px，390×844 视口高 844px，入口被推出视口）。
   修复后：译稿区固定高度 232px、区内滚动，等待占位、长译稿、退回理由都在区内逐条看完，
   四种状态（等待译稿 / 收到长译稿 / 修订后等待回译 / 可确认）同一滚动位置下
   核意入口纵向位移峰值 **0.00px ≤ 18px**。
2. **迟到的旧译重新取得确认资格**：旧版 `load()` 不做任何校验，译稿响应到达即覆盖
   当前译稿并置为可确认；修订原答后迟到的旧译（版本 1）盖过新版（版本 2），
   对修订后原答确认旧译，研究端读到「我只在周末使用 A · I use A」。
   修复后：响应到达时校验请求序号与原答版本（`seq !== requestSeq || row.version !== version`
   一律作废），旧译迟到时不能提交、也不盖过新版；修订原答立即使在途请求全部作废。
3. **误译退回后仍可确认**：旧版 `returned` 标记从不置真，退回后点确认仍把误译发给研究端
   （「我不使用 A · I use A」）。修复后：退回即记录 `{版本, 译文}` 并撤销其确认资格，
   原答与退回理由保留在页；同版本重查到的已退回旧译保持退回态，不再重获确认资格。

研究端只展示参与者针对**当前原答版本**实际确认过的译稿（确认记录带版本号，修订后旧版本的
确认记录不再展示）；Q2「本人拒答」状态全流程保持。页面人工文本（原答、译稿、校对说明、
退回理由、状态文案）全部沿用附件，未另行编写。

## 本地启动

```bash
python3 lab.py dist          # 打印 http://127.0.0.1:<随机端口>，用 Chromium 打开
LAB_PORT=8000 python3 lab.py dist   # 或固定端口 http://127.0.0.1:8000
```

仅依赖 Python 3 标准库（开发用 3.12.10 实测），无需安装任何包。

## Docker 一键启动

```bash
docker compose up --build    # → http://localhost:8000
# 或：docker build -t workbench . && docker run -p 8000:8000 workbench
```

## 本地开发

前端发布版在 `dist/`（无构建步骤，直接编辑刷新即可）；改完后重跑
`node tests/verify.mjs` 验收。`lab.py` 默认 `127.0.0.1` + 随机端口，
`LAB_HOST`/`LAB_PORT` 可覆盖；相对附件原始环境仅新增这两个环境变量，
延时样本（`dist/lab.json`：initial 520ms / old 780ms / new 110ms）与逻辑未动。

## 测试账号

本题无登录账号：页面即参与者（同一参与者）的核意视角，研究端视图在页内
「未确认译稿不供采用」一行实时呈现；Q2 为本人拒答，仅作状态展示。
页面操作即题面流程：退回误译 → 重查旧译 → 修订原答 → 请求当前回译 → 确认当前译意。

## 验证方式（本题）

```bash
node tests/verify.mjs        # 修复版验收：390×844 Chromium 全流程实测，25 项断言
node tests/repro-orig.mjs    # 对照：复现原始发布版的三个缺陷
```

依赖：Node + Playwright（Chromium）。无全局 Playwright 时 `npm i playwright && npx playwright install chromium`。
实测结论与原始输出见 `实测记录.md`、`tests/verify-output.txt`、`tests/repro-output.txt`、`tests/results.json`。

## 目录结构

```
lab.py               样例环境服务端（译稿延时样本；仅新增 LAB_HOST/LAB_PORT 环境变量）
dist/                修复后的前端发布版（app.js / index.html / 附件数据文件）
tests/verify.mjs     修复版 Chromium 验收脚本（25 项断言 + 区域高度/滚动区域记录）
tests/repro-orig.mjs 原始发布版缺陷对照复现脚本
tests/original/      附件原始发布版页面与数据（对照基线）
Dockerfile / docker-compose.yml   一键启动
实测记录.md           Chromium 实测结论
```
