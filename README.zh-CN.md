<div align="center">

<img src="./public/icon/128.png" alt="Juxta 图标" width="76" height="76" />

# Juxta · 随心译

### 不设付费墙的开源双语阅读器与 AI 论文伴侣

**网页双语对照 · arXiv 论文读图 & 章节 Hook · 原位双语 PDF · YouTube / Netflix 双语字幕**

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Edge 扩展商店（国内直装）](https://microsoftedge.microsoft.com/addons/detail/cnhimbpnkbfhbghedbefdbpgohlmcaej?utm_source=github&utm_medium=readme) · [Chrome 应用商店](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme) · [最新版下载](https://github.com/duanqy1995/juxta/releases/latest) · [隐私政策](./PRIVACY.md) · [安全说明](./SECURITY.md)

[![Edge 扩展商店](https://img.shields.io/badge/Edge%20Add--ons-%E5%9B%BD%E5%86%85%E7%9B%B4%E8%A3%85-0078D7)](https://microsoftedge.microsoft.com/addons/detail/cnhimbpnkbfhbghedbefdbpgohlmcaej?utm_source=github&utm_medium=readme)
[![Chrome 应用商店](https://img.shields.io/badge/Chrome%20Web%20Store-%E4%B8%80%E9%94%AE%E5%AE%89%E8%A3%85-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)
[![最新版本](https://img.shields.io/github/v/release/duanqy1995/juxta?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&color=2563eb)](https://github.com/duanqy1995/juxta/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![零遥测](https://img.shields.io/badge/%E9%9A%90%E7%A7%81-%E9%9B%B6%E8%B4%A6%E5%8F%B7%E9%9B%B6%E9%81%A5%E6%B5%8B-16a34a)](#隐私与安全)

**免 Key 开箱即用（内置免费机翻 & 12 种语言自动适配） · 自带 API Key 或本地 Ollama 全功能解锁 · 无账号、无订阅、零遥测**

</div>

---

## 一眼看懂 6 大核心特性

| 核心亮点 | 你能获得什么 | 直达演示 |
| :--- | :--- | :---: |
| 🔬 **AI 论文精读（独家）** | 打开 `arxiv.org/html/*` 自动挂载清淡胶囊，一键**总结本节 / 解读表格 / 论文速览 / 解读定理**；悬停架构图或 PDF 框选即可多模态**「读图 + 译图内标签」**，并支持自定义规则与**油猴脚本安全桥接** | [查看动图](#1-ai-论文精读多模态读图与阅读-hook) |
| 📄 **原位双语 PDF（免费开放）** | 直接把浏览器打开的**本地 `file://` PDF** 或在线 PDF 切入原位双页对照，高清保留公式与图表，内置 `Figure` 快捷读图、单栏精读与 Markdown 导出 | [查看动图](#2-原位双语-pdf-阅读器在线--本地-file) |
| 🌐 **排版无损网页双语 + 日常三件套** | 深度适配 **X Articles、Substack、LessWrong、GitHub、现代控制台与 CSS Grid 卡片**，零破版零标签泄露；配可拖拽/缩放/Pin 的划词语境卡、悬停单段、`Option/Alt + T` 输入框直译 | [查看动图](#3-网页双语对照与日常轻交互) |
| 🎬 **视频双语字幕（零额外请求）** | 复用 **YouTube / Netflix** 已加载字幕轨，零额外字幕请求、零干扰 DRM 播放；支持 AI 自动断句、可搜索跳转侧栏与一键导出 SRT | [查看动图](#4-youtube--netflix-双语字幕) |
| 🔌 **免 Key 开箱 + 全能 BYOK / 企业网关** | 默认免费微软/谷歌/Chrome 离线翻译 + **12 种目标语言自动识别**；支持 OpenRouter、DeepSeek、OpenAI、Claude、Gemini、**本地 Ollama 免 Key** 及企业自定义网关（脱敏 JSON 模板一键分享） | [查看配置](#5-全能-byok-与企业自定义-api-网关) |
| 🔒 **真开源、零会员墙、密钥物理隔离** | MIT 开源、无自建后端、零埋点；API Key 独立保存在扩展源 IndexedDB 并**与接口域名强绑定**，网页与油猴脚本均无法触达 | [安全架构](#隐私与安全) |

---

## 为什么选 Juxta？

市面上许多双语翻译扩展把「PDF 翻译、视频双语字幕、自定义大模型、AI 划词解释」锁在按月收费的会员墙后。Juxta 选择 **100% 开源、全功能免费开放**，并专门补齐了科研与工程阅读高频刚需：

| 能力维度 | Juxta · 随心译（开源免费） | 常见商业双语扩展 |
| :--- | :---: | :---: |
| 网页双语对照 & 划词 AI 语境解释 | ✅ 免费（免 Key 可用 / BYOK 解锁 AI） | ⚠️ AI 翻译与解释常需会员 |
| 本地 `file://` & 在线原位双语 PDF | ✅ 免费开放，纯本地解析 | 💰 多为付费会员专属 |
| YouTube / Netflix 双语字幕 + SRT 导出 | ✅ 免费开放，零额外请求 | 💰 多为付费会员专属 |
| 论文图表多模态「读图 + 图内英文翻译」 | ✅ 内置（网页大图 + PDF `Figure` 一键读图） | ❌ 多数缺失 |
| `arXiv HTML` 章节/表格/定理阅读 Hook + 油猴桥接 | ✅ 内置 4 套清淡预设 + 自定义规则 + 安全桥接 | ❌ 多数缺失 |
| 自带任意模型 / 本地 Ollama / 公司内部网关 | ✅ 原生支持多协议 + 脱敏 JSON 模板分享 | ⚠️ 往往受限或需付费 |
| 账号体系 / 遥测统计 / 密钥存放 | ✅ **零账号、零遥测、密钥域名隔离存本机** | ⚠️ 通常要求登录并经云端中转 |

---

## 功能演示

### 1. AI 论文精读：多模态「读图」与阅读 Hook

<p align="center">
  <img src="./docs/assets/demo-paper-ai.gif" alt="Juxta 随心译 arXiv HTML 章节总结、表格解读与多模态论文读图演示" width="880" />
</p>

- **多模态论文「读图」（网页大图 & PDF 通用）**：悬停论文架构图/技术示意图（自动过滤小图标与头像）点击 **✦ 读图**，浮窗双 Tab 一键流式生成 **「图解摘要」**（结论 + 流程拆解 + 术语对照）与 **「图内译文」**（逐区翻译图内标签与坐标轴）。
- **视觉模型智能路由**：即使日常文本翻译使用 DeepSeek 或免费机翻，读图时也会自动路由到你配置的多模态视觉模型（Gemini / GPT-4o / Claude / Qwen-VL 等）；纯文本模型在 PDF 下会自动提取框选区矢量文字兜底。
- **内置 4 套 `arxiv.org/html/*` 清淡阅读 Hook**：不抢正文视觉，点击即流式输出笔记：
  - **✦ 总结本节**：自动还原 LaTeXML `<math alttext>` 公式，提炼本节核心贡献与推导。
  - **✦ 解读表格**：把复杂 HTML 表格转成结构化 Markdown + 表注，直出对比结论与消融亮点。
  - **✦ 论文速览**：聚合标题、摘要与全文章节目录，一屏看懂论文脉络。
  - **✦ 解读定理/算法**：用直觉视角拆解定理证明与伪代码步骤。
- **自定义站点 Hook + 油猴（Tampermonkey）安全桥接**：可在设置页为任意站点配置 `URL + CSS 选择器 + Prompt` 规则；也支持在白名单域名上通过 `window.dispatchEvent(new CustomEvent('juxta:run', ...))` 复用 Juxta 的大模型与流式浮窗（强制校验 `isTrusted` 真实点击，API Key 永不暴露）。

<details>
<summary>查看油猴脚本安全桥接示例（点击展开）</summary>

```js
// 在油猴脚本按钮点击回调中直接唤起 Juxta 流式浮窗，无需硬编码 API Key 与 UI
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

</details>

---

### 2. 原位双语 PDF 阅读器（在线 & 本地 `file://`）

<p align="center">
  <img src="./docs/assets/demo-pdf.gif" alt="Juxta 随心译原位双语 PDF 阅读器与 Figure 1 多模态读图演示" width="880" />
</p>

- **原位双页 / 纯译文 / 单栏精读**：原稿图表、表格与公式高清保留，中文译文原位排版对齐，支持跨页断句自动衔接。
- **内置框选读图 & `Figure N` 快捷按钮**：工具栏「框选读图」可任意框选图表，或直接点图注旁 **✦ 读图** 获取图解摘要与图内翻译。
- **直接翻译本地 `file://` PDF**：在 `chrome://extensions` 开启一次「允许访问文件网址」后，浏览器打开任意本地 `.pdf` 即可一键切入双语阅读器（亦支持页面内直接拖拽打开，纯本地解析不上传）。
- **一键导出**：支持导出双语 / 纯译文 Markdown，或按当前视图直接打印 / 另存为 PDF。

---

### 3. 网页双语对照与日常轻交互

<p align="center">
  <img src="./docs/assets/demo-webpage.gif" alt="Juxta 随心译网页双语流式对照、行内代码保留与可拖拽划词 AI 语境解释演示" width="880" />
</p>

- **排版无损的现代网页适配**：深度适配 **X Articles（长文与推文）、Substack、LessWrong、Product Hunt、Epoch AI、GitHub** 及现代 **CSS Grid 卡片 / SaaS 控制台**，自动跳过自定义胶囊按钮、下拉筛选器、脱敏密钥、代码块与框架托管陷阱。
- **视口优先流式翻译 + 秒开缓存**：优先翻译当前屏幕可见段落，完整保留行内 `<code>`、`<kbd>`、公式与可点击链接；译文缓存在本地 IndexedDB，二次打开 `< 100 ms` 瞬时呈现。
- **日常轻交互三件套**：
  - **划词翻译 & 语境解释**：可拖拽、右下角缩放、Pin 固定不关、原文展开收起。
  - **悬停单段速译**：按住 `Option / Alt` 悬停段落即刻单段切换译文。
  - **输入框原位翻译**：任意输入框按 `Option / Alt + T`（可选三连空格）原地译草稿，支持一键撤销。
- **12 种目标语言开箱即用**：支持简/繁体中文、英、日、韩、西、法、德、巴西葡语、俄、意、阿语，首次安装自动匹配浏览器语言并提供免 Key 试译引导页。

---

### 4. YouTube & Netflix 双语字幕

<p align="center">
  <img src="./docs/assets/demo-subtitles.gif" alt="Juxta 随心译 YouTube 与 Netflix 双语字幕及可搜索双语侧栏演示" width="880" />
</p>

- **零额外字幕请求**：只读复用播放器自身加载的字幕载荷，不发额外抓取请求，不干扰 4K 视频分片与 Widevine DRM 播放。
- **原生人工轨优先 + AI 智能断句**：自带目标语言人工字幕时零消耗直显；无标点自动字幕支持规则重组 + 大模型窗口化断句，拖动进度条瞬间以播放头为中心重新调度。
- **全形态覆盖**：支持 YouTube 常规页、Shorts、按需开启的 `/embed/*` iframe 以及 Netflix `/watch/*`，配备**可搜索、点击跳转进度的双语侧栏**与一键 **SRT 导出**。

<details>
<summary>查看字幕底层兼容性细节（点击展开）</summary>

- YouTube：兼容 `json3` / `srv3` 载荷，支持 `youtube-nocookie.com` 与按需 opt-in 的嵌入式播放器。
- Netflix：兼容 `NFLX-TT`（TTML/DFXP）与 WebVTT，首包 96 字节探针瞬时放行音视频分片，原生处理 `ttp:tickRate` 帧级时间轴、日剧/番剧 `tts:ruby` 振假名剥离、安全 Cadmium `seek(ms)` 跳转与自动切集。

</details>

---

### 5. 全能 BYOK 与企业自定义 API 网关

<p align="center">
  <img src="./docs/assets/demo-byok.gif" alt="Juxta 随心译设置页免费机翻、多模态视觉模型、阅读 Hook 与油猴桥接配置演示" width="880" />
</p>

开箱自带免费机翻，在「设置」页可按需接入任意大模型、本地推理服务或企业内部网关（弹窗与 PDF 工具栏随时一键切换）：

| 服务商 / 协议 | 协议格式 | 多模态读图 | 是否需要 Key | 说明 |
|---|---|---|---|---|
| **内置免费机翻** | — | — | **否** | 微软翻译（默认）、谷歌翻译、Chrome 内置离线翻译，开箱即用 |
| **OpenRouter** | `openai` | 支持（`image_url`） | 是 | 一键拉取 400+ 模型，自动附带 `HTTP-Referer` / `X-Title` |
| **DeepSeek / OpenAI / 兼容接口** | `openai` | 视觉模型支持 | 是 | DeepSeek 聊天模型自动使用官方推荐 `temperature = 1.3`，支持 Azure |
| **Anthropic Claude** | `anthropic` | 支持（`image` base64） | 是 | 原生 `/v1/messages` + `x-api-key` 流式输出 |
| **Google Gemini** | `gemini` | 支持（`inlineData`） | 是 | 原生 `streamGenerateContent?alt=sse` + `x-goog-api-key` |
| **Ollama / LM Studio** | `openai` | 视觉模型支持 | **否** | 「免鉴权」直连本机模型，数据完全不出本机 |
| **公司自定义网关** | 任意 | 可单独指定视觉配置 | 灵活 | 支持自定义鉴权头、附加 Headers、`extraBody`、原样端点及**脱敏 JSON 模板一键分享** |

---

## 隐私与安全

- **零自建后端、零行为埋点**：所有翻译与读图请求均由浏览器直连你选择的翻译服务或模型端点。
- **域名绑定与密钥物理隔离**：`chrome.storage.local` 锁定为 `TRUSTED_CONTEXTS`，API Key 独立保存在扩展源 IndexedDB（`juxta-secrets-v1`）并与接口域名强绑定——普通网页、油猴脚本无法读取，更换域名自动清空旧密钥。
- **最小权限原则**：仅申请 `storage`、`activeTab`、`offscreen`、`http(s)://*/*`，以及仅在你手动勾选「允许访问文件网址」后才生效的可选 `file://*/*.pdf` 权限。

详见 [PRIVACY.md](./PRIVACY.md) 与 [SECURITY.md](./SECURITY.md)。

---

## 安装方式

### 方式一：Microsoft Edge 扩展商店（国内免代理直装推荐）
中国大陆用户推荐直接前往 **[Microsoft Edge 扩展商店](https://microsoftedge.microsoft.com/addons/detail/cnhimbpnkbfhbghedbefdbpgohlmcaej?utm_source=github&utm_medium=readme)** 一键安装，可免代理访问并自动更新。

### 方式二：Chrome 应用商店（海外 / 代理环境）
前往 **[Chrome 应用商店](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)** 一键安装（注：中国大陆无法直连 `chromewebstore.google.com`）。

### 方式三：GitHub Releases 预构建包（国内 Chrome 离线安装）
前往 **[Releases](https://github.com/duanqy1995/juxta/releases/latest)** 下载最新版 `juxta-*-chrome.zip`，解压后打开 `chrome://extensions`，开启「开发者模式」并点击「加载已解压的扩展程序」。

### 方式四：本地源码构建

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

- 自动化跑分基准：[bench/README.md](./bench/README.md) · 贡献指南：[CONTRIBUTING.md](./CONTRIBUTING.md) · 开源协议：[MIT](./LICENSE)
