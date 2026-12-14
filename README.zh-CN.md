<div align="center">

<img src="./public/icon/128.png" alt="Juxta 图标" width="72" height="72" />

# Juxta · 随心译

**开源的 BYOK（自带 API Key）全能双语阅读、论文 AI 精读与视频字幕浏览器扩展。**

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Chrome 应用商店](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme) · [最新版下载](https://github.com/duanqy1995/juxta/releases/latest) · [隐私政策](./PRIVACY.md) · [安全说明](./SECURITY.md)

[![Chrome 应用商店](https://img.shields.io/badge/Chrome%20Web%20Store-%E4%B8%80%E9%94%AE%E5%AE%89%E8%A3%85-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)
[![最新版本](https://img.shields.io/github/v/release/duanqy1995/juxta?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&color=2563eb)](https://github.com/duanqy1995/juxta/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![零遥测](https://img.shields.io/badge/%E9%9A%90%E7%A7%81-%E9%9B%B6%E8%B4%A6%E5%8F%B7%E9%9B%B6%E9%81%A5%E6%B5%8B-16a34a)](#隐私与安全)

**没有账号、没有额度限制、没有付费墙、零遥测上报。**
不填 API Key 即可开箱使用免费机器翻译（默认微软）；填入自己的 Key 后，支持 **OpenRouter、DeepSeek、OpenAI、Anthropic Claude、Google Gemini、本地 Ollama 免 Key、Azure OpenAI 以及任意公司自定义 API 网关**，全面解锁大模型翻译、多模态读图与论文精读能力。

<br />

<img src="./docs/assets/demo-webpage.gif" alt="Juxta 随心译网页双语流式对照、行内代码保留与可拖拽划词 AI 语境解释演示" width="880" />

<sub>一键网页流式双语对照 · 完整保留行内 <code>code</code>、公式与 CSS Grid 卡片排版 · 可拖拽/缩放/固定的划词 AI 语境解释</sub>

</div>

---

## 核心能力

### 1. 网页双语对照与日常轻交互
- **排版无损的精准正文提取**：深度适配 X Articles（长文与推文）、Substack、LessWrong、Product Hunt、Epoch AI、GitHub 以及现代 CSS Grid / Flex 卡片布局，自动跳过导航栏、按钮、代码块与框架托管陷阱。
- **视口优先流式翻译**：优先翻译当前屏幕可见内容，长段落按句并行翻译，完整保留行内 `<code>`、`<kbd>`、数学公式与可点击链接。
- **上下文与术语表**：翻译时自动携带页面标题、前文语境与自定义术语表，DeepSeek 聊天模型自动采用官方推荐的 `temperature = 1.3`，译文自然准确。
- **本地持久缓存**：译文缓存在本地 IndexedDB，二次打开同一页面 `< 100 ms` 瞬时呈现。
- **升级版日常三件套**：
  - **划词翻译 & AI 语境解释**：选中文本即刻翻译/深度解读；浮窗支持**拖拽移动、右下角缩放、Pin 固定不关、原文完整展开/收起**。
  - **快捷键悬停单段**：按住 `Alt`（macOS `⌥`）悬停在段落上按需单段切换译文。
  - **输入框原位翻译**：在任意输入框按 `Option/Alt + T`（可在设置中额外开启连按三下空格）将草稿原地译为目标语言，支持一键撤销。
- **按站点策略**：单站一键「总是翻译 / 永不翻译」，自由切换「双语对照 / 仅看译文」模式。

---

### 2. AI 论文精读：多模态「读图」与阅读 Hook

<p align="center">
  <img src="./docs/assets/demo-paper-ai.gif" alt="Juxta 随心译 arXiv HTML 章节总结、表格解读与多模态论文读图演示" width="880" />
</p>

- **论文图表 & 网页大图「读图」（多模态视觉理解）**：
  - 浏览网页论文/技术博客大图（≥ 260×160px，自动过滤图标/头像/导航栏）时，悬停右上角点击 **✦ 读图**；或在双语 PDF 阅读器中使用工具栏 **框选读图** 与 `Figure N` 快捷按钮。
  - 双 Tab 可拖拽/缩放/固定浮窗：**「图解摘要」**（一句话结论 + 结构与流程拆解 + 关键标签与术语对照）与**「图内译文」**（按视觉区域逐项翻译图内英文标签、气泡与坐标轴），切换 Tab 命中会话缓存零重复消耗。
  - **视觉模型自动路由 & 矢量文本兜底**：原生兼容 OpenAI（`image_url`）、Anthropic（`image` base64）与 Gemini（`inlineData`）；即使日常翻译使用 DeepSeek 或免费机翻，也会自动选用你已配置的视觉模型（Gemini / GPT-4o / GPT-4.1 / Claude / Qwen-VL 等）；若仅配置纯文本模型，PDF 读图会自动提取框选区内的 PDF 矢量文字与图注进行兜底解读。
- **开箱内置 `arxiv.org/html/*` 论文阅读 Hook**：
  - 以清淡不打扰的内联小胶囊常驻于论文标题、摘要、表格与定理旁，一键流式生成笔记：
    - **✦ 总结本节**（`section.ltx_section` / `ltx_subsection`）：抽取整节正文并自动将 LaTeXML `<math alttext>` 还原为干净 LaTeX 公式。
    - **✦ 解读表格**（`figure.ltx_table`）：自动把 HTML 表格（含合并单元格与公式）转为结构化 Markdown 表格 + 表注，直出实验对比主结论与消融发现。
    - **✦ 论文速览**（`div.ltx_abstract`）：结合标题、摘要与全文章节目录一键输出结构化速读卡。
    - **✦ 解读定理/算法**（`div.ltx_theorem` / `ltx_proof` / `figure.ltx_float_algorithm`）：用直觉视角拆解定理证明与伪代码。
- **自定义站点 Hook 与油猴（Tampermonkey）安全桥接**：
  - 在「设置 → 4. 论文阅读 Hook」中可为任意站点添加 **URL 通配 + CSS 选择器 + 提取方式 + Prompt 模板**（支持 `{{text}}`、`{{title}}`、`{{heading}}`、`{{caption}}`、`{{targetLang}}`），支持 JSON 导入/导出分享；同一目标命中多条规则时浮窗顶部自动合并为可切换 Tab。
  - 高级用户可按需开启**油猴脚本安全桥接**（默认关闭 + 域名白名单 + 强制校验不可伪造的浏览器 `isTrusted` 点击手势，API Key 永不离开后台）：

```js
// 在油猴脚本的点击回调中直接唤起 Juxta 流式浮窗，无需硬编码 API Key 与 UI
window.dispatchEvent(new CustomEvent('juxta:run', {
  detail: {
    title: '审稿人视角',
    heading: 'Section 3',
    prompt: '请指出本节最关键的 3 个潜在局限或值得补充的消融实验：',
    text: extractedSectionText,
    anchorRect: btn.getBoundingClientRect(),
  },
}));
```

---

### 3. 原位双语 PDF 阅读器（在线 & 本地 `file://`）

<p align="center">
  <img src="./docs/assets/demo-pdf.gif" alt="Juxta 随心译原位双语 PDF 阅读器与 Figure 1 多模态读图演示" width="880" />
</p>

- **像素级同步双页 / 仅译文页 / 单栏精读**：原版底图高清保留图表、表格与数学公式，正文段落原位自适应中文覆盖。
- **内置框选读图与 `Figure N` 快捷读图**：点击工具栏「框选读图」任意拖拽框选图表，或直接点图注旁「✦ 读图」生成摘要与图内标签翻译。
- **直接翻译本地 `file://` PDF**：在 Chrome 扩展详情页开启一次「允许访问文件网址」后，浏览器直接打开任意本机 `.pdf` 均可一键切入双语阅读器，也支持直接拖拽本地文件打开（纯本地浏览器解析）。
- **跨页衔接与一键导出**：跨页长句与断词自动合并翻译，支持双语 / 纯译文 Markdown 导出及按当前视图打印 / 另存为 PDF，百页论文自动回收离屏 Canvas 显存。

---

### 4. YouTube & Netflix 双语字幕

<p align="center">
  <img src="./docs/assets/demo-subtitles.gif" alt="Juxta 随心译 YouTube 与 Netflix 双语字幕及可搜索双语侧栏演示" width="880" />
</p>

- **零额外字幕请求**：直接只读复用播放器自身加载的字幕载荷（YouTube `json3`/`srv3`、Netflix `NFLX-TT` TTML/DFXP 与 WebVTT；首包 96 字节探针瞬时放行音视频分片，零干扰 Widevine DRM 播放）。
- **智能按句重组与帧级对齐**：YouTube 自动字幕支持规则重组 + 大模型窗口化断句；Netflix 原生支持 `ttp:tickRate` 高精度时间轴与日剧/番剧 `tts:ruby` 振假名剥离。
- **原生人工字幕优先 & 播放头中心调度**：自带目标语言人工轨时直显零 Token 消耗；当前句最先翻译，前瞻限流 24 句，拖动进度条瞬间重排。
- **全形态兼容**：支持 YouTube 常规页、Shorts、`youtube-nocookie.com`、按需开启的 `/embed/*` iframe 以及 Netflix `/watch/*`（安全 Cadmium `seek(ms)` 跳转与连续追剧自动切集），配备可搜索双语侧栏与 SRT 导出。

---

## 全能 BYOK 与企业自定义 API 网关

<p align="center">
  <img src="./docs/assets/demo-byok.gif" alt="Juxta 随心译设置页免费机翻、多模态视觉模型、阅读 Hook 与油猴桥接配置演示" width="880" />
</p>

开箱内置免费机翻，并在「设置」页原生兼容主流大模型协议、视觉多模态模型与公司内部网关（弹窗与 PDF 工具栏随时一键切换）：

| 服务商 / 协议 | 协议格式 | 多模态读图 | 是否需要 Key | 说明 |
|---|---|---|---|---|
| **OpenRouter** | `openai` | 支持（`image_url`） | 是 | 自动附带 `HTTP-Referer` / `X-Title`，一键拉取 400+ 模型 |
| **DeepSeek / OpenAI / 兼容接口** | `openai` | 视觉模型支持 | 是 | DeepSeek 翻译自动采用 `temperature = 1.3`，支持推理模型与 Azure |
| **Anthropic Claude** | `anthropic` | 支持（`image` base64） | 是 | 原生 `/v1/messages` + `x-api-key` 流式解析 |
| **Google Gemini** | `gemini` | 支持（`inlineData`） | 是 | 原生 `streamGenerateContent?alt=sse` + `x-goog-api-key` |
| **Ollama / LM Studio** | `openai` | 视觉模型支持 | **否** | 「免鉴权」直连本地模型，数据不出本机 |
| **公司自定义网关** | 任意 | 可指定视觉配置 | 灵活 | 支持自定义鉴权头、附加 Headers、`extraBody`、原样端点及脱敏 JSON 模板分享 |
| **内置免费机翻** | — | — | **否** | 微软免费机翻（默认）、谷歌免费机翻、Chrome 内置离线翻译 |

---

## 隐私与安全

- **零自建后端、零埋点**：所有翻译与读图请求均由浏览器直连你配置的接口地址。
- **域名绑定与密钥物理隔离**：`chrome.storage.local` 锁定为 `TRUSTED_CONTEXTS`，API Key 独立保存在扩展源 IndexedDB（`juxta-secrets-v1`）并与接口域名强绑定——普通网页、油猴脚本均无法读取，修改域名自动清空原密钥。
- **最小权限原则**：仅申请 `storage`、`activeTab`、`offscreen`、`http(s)://*/*`，以及仅在你手动开启「允许访问文件网址」后生效的可选 `file://*/*.pdf` 本地 PDF 读取权限。

详见 [PRIVACY.md](./PRIVACY.md) 与 [SECURITY.md](./SECURITY.md)。

---

## 安装方式

### 方式一：Chrome 应用商店（推荐）
直接前往 **[Chrome 应用商店](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)** 一键安装。

### 方式二：GitHub Releases 预构建包
前往 **[Releases](https://github.com/duanqy1995/juxta/releases/latest)** 下载最新版 `juxta-*-chrome.zip`，解压后打开 `chrome://extensions`，开启「开发者模式」并点击「加载已解压的扩展程序」。

### 方式三：本地源码构建

```bash
npm install
npm run build
```

在 `chrome://extensions` 中加载 `dist/juxta` 目录即可。

## 开发与测试命令

```bash
npm run dev        # 本地开发热更新（输出到 dist/juxta-dev）
npm run typecheck  # TypeScript 类型检查
npm test           # 运行全部单元测试
npm run build      # 生产构建（输出到 dist/juxta）
npm run zip        # 打包 Chrome Web Store 上传压缩包
```

## 基准测试与贡献指南

- 网页与 YouTube 自动化跑分说明：[bench/README.md](./bench/README.md)
- 贡献指南与 PR 检查清单：[CONTRIBUTING.md](./CONTRIBUTING.md)

## 开源协议

[MIT](./LICENSE)
