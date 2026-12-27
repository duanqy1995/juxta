(() => {
  const DEMOS = {
    paper: {
      src: './assets/demo-paper-ai.gif',
      url: 'arxiv.org/html — Reading Hooks & Multimodal Figure Explain',
      altEn: 'Juxta arXiv reading hooks and AI figure reading demo',
      altZh: 'Juxta arXiv 论文阅读 Hook 与多模态图表 AI 读图演示',
    },
    webpage: {
      src: './assets/demo-webpage.gif',
      url: 'Webpage Bilingual Translation & Selection Explain',
      altEn: 'Juxta bilingual webpage translation and selection popover demo',
      altZh: 'Juxta 网页双语对照翻译与划词语境解释演示',
    },
    pdf: {
      src: './assets/demo-pdf.gif',
      url: 'In-Place Bilingual PDF Viewer (Local file:// & Online)',
      altEn: 'Juxta in-place side-by-side bilingual PDF viewer demo',
      altZh: 'Juxta 本地与在线原位双语对照 PDF 阅读器演示',
    },
    subtitles: {
      src: './assets/demo-subtitles.gif',
      url: 'YouTube & Netflix Passive Dual Subtitles + Sidebar',
      altEn: 'Juxta YouTube and Netflix dual subtitles and searchable sidebar demo',
      altZh: 'Juxta YouTube 与 Netflix 双语字幕及可搜索字幕侧栏演示',
    },
    byok: {
      src: './assets/demo-byok.gif',
      url: 'Options — Free Built-In Engine + BYOK / Local Ollama',
      altEn: 'Juxta engine configuration for free translation, BYOK API keys, and local Ollama',
      altZh: 'Juxta 免费内置引擎与自备大模型 API Key / 本地 Ollama 配置演示',
    },
  };

  const I18N = {
    en: {
      'brand.tag': 'Open Source',
      'nav.demos': 'Demos',
      'nav.features': 'Features',
      'nav.compare': 'Compare',
      'nav.privacy': 'Privacy',
      'nav.faq': 'FAQ',
      'cta.installShort': 'Add to Chrome',
      'cta.installChrome': 'Install from Chrome Web Store — Free',
      'cta.installEdge': 'Install from Edge Add-ons',
      'cta.viewGithub': 'View Source on GitHub',
      'cta.downloadZip': 'Download Latest ZIP',
      'cta.feedback': 'Request a Feature / Report Issue',
      'hero.badge': 'MIT Open Source · v0.1.19 · Zero Account & Zero Telemetry',
      'hero.title': 'Read the Web, Papers & Videos in Two Languages',
      'hero.subtitle':
        'One lightweight Chrome extension for bilingual webpages, arXiv HTML paper hooks, multimodal AI figure reading, in-place local & online PDF translation, and YouTube / Netflix dual subtitles — free out of the box, or bring your own API key & local Ollama.',
      'trust.free': 'Free built-in translation & offline Chrome AI',
      'trust.langs': '12 target languages (auto-detected)',
      'trust.byok': 'BYOK: OpenAI · Claude · Gemini · DeepSeek · Ollama',
      'trust.privacy': 'Local IndexedDB keys · Zero backend',
      'demos.title': 'See Juxta in Action',
      'demos.subtitle':
        'Real captures across technical articles, arXiv HTML papers, local PDFs, streaming video subtitles, and BYOK model settings.',
      'demos.tab.paper': 'arXiv Hooks & AI Figure Reading',
      'demos.tab.webpage': 'Webpage Bilingual',
      'demos.tab.pdf': 'In-Place PDF Reader',
      'demos.tab.subtitles': 'YouTube & Netflix Subtitles',
      'demos.tab.byok': 'Free Engine & BYOK',
      'demos.cap.paper':
        'Subtle inline buttons on arXiv HTML papers summarize sections, unpack Markdown tables, and explain architecture diagrams with your vision model.',
      'demos.cap.webpage':
        'Streams translations beneath each paragraph while preserving code blocks, LaTeX math, links, X Articles, and modern dashboard layouts.',
      'demos.cap.pdf':
        'Translate local file:// PDFs or online papers side-by-side without uploading the file — with one-click figure summaries and Markdown export.',
      'demos.cap.subtitles':
        'Reuses subtitle tracks already loaded by YouTube and Netflix with zero extra requests, plus a searchable transcript sidebar and SRT export.',
      'demos.cap.byok':
        'Start free immediately with built-in Microsoft/Google or offline Chrome AI, or connect any OpenAI/Claude/Gemini/DeepSeek/Ollama endpoint.',
      'features.title': 'Built for Deep Reading, Not Just Page Translation',
      'features.subtitle':
        'Six tightly integrated workflows designed for researchers, engineers, and bilingual readers.',
      'feat.web.title': 'Layout-Safe Bilingual Web Reading',
      'feat.web.desc':
        'Streams translations cleanly beneath each paragraph or switches to translation-only mode. Preserves code blocks, inline code, LaTeX math, links, X Articles, CSS Grid dashboards, and LaTeXML SVG cards without overflow or overlap.',
      'feat.hooks.title': 'arXiv Reading Hooks & Userscript Bridge',
      'feat.hooks.desc':
        'Auto-mounts subtle inline triggers on arXiv HTML papers to summarize sections, unpack tables into Markdown, skim papers, and explain theorems. Customize rules for any site or bridge Tampermonkey scripts with domain allowlists.',
      'feat.figure.title': 'Multimodal AI Figure Explain',
      'feat.figure.desc':
        'Hover large figures or diagrams to generate structured summaries and translate in-figure labels with your vision LLM. A 5-tier capture pipeline works seamlessly on authenticated wikis, anti-hotlink CDNs, and AVIF/BMP formats.',
      'feat.pdf.title': 'In-Place Bilingual PDF Viewer',
      'feat.pdf.desc':
        'Open local file:// PDFs or online papers directly in a side-by-side reader that keeps equations and figures intact. Supports one-click figure reading, manual region crop, clean reading view, and Markdown export.',
      'feat.sub.title': 'YouTube & Netflix Dual Subtitles',
      'feat.sub.desc':
        'Passively reuses subtitle tracks already loaded by the player with zero extra network fetches. Includes a searchable jump-to-timestamp transcript sidebar, LLM sentence segmentation for auto-captions, and SRT export.',
      'feat.byok.title': 'Free Out of the Box + Unlimited BYOK',
      'feat.byok.desc':
        'Start immediately with built-in Microsoft/Google free translation or 100% offline Chrome AI. Plug in OpenAI, Claude, Gemini, DeepSeek, OpenRouter, custom enterprise gateways, or local Ollama anytime — zero markup, zero paywalls.',
      'compare.title': 'Why Juxta?',
      'compare.subtitle':
        'Full power without monthly subscriptions, accounts, or closed-source black boxes.',
      'cmp.col.cap': 'Capability',
      'cmp.col.paid': 'Paid Subscription Translators',
      'cmp.col.chrome': 'Built-in Browser Translate',
      'cmp.row.account': 'No account / no subscription paywall',
      'cmp.row.bilingual': 'Side-by-side bilingual + code & math preservation',
      'cmp.row.arxiv': 'arXiv section/table AI hooks & multimodal figure explain',
      'cmp.row.pdf': 'Local file:// & online in-place PDF reader + Markdown export',
      'cmp.row.byok': 'BYOK (OpenAI / Claude / Gemini / DeepSeek / local Ollama)',
      'cmp.row.privacy': 'Open source, zero telemetry, keys bound to endpoint origin',
      'cmp.val.yesFree': 'Yes · 100% free',
      'cmp.val.paywall': 'Account + monthly tier',
      'cmp.val.yes': 'Yes',
      'cmp.val.replaceOnly': 'Replaces original text',
      'cmp.val.yesNative': 'Yes · built-in',
      'cmp.val.rare': 'Rare / paid add-on',
      'cmp.val.no': 'No',
      'cmp.val.proOnly': 'Pro plan / cloud upload',
      'cmp.val.yesDirect': 'Yes · direct client call',
      'cmp.val.limited': 'Limited or paid unlock',
      'cmp.val.yesAudit': 'Yes · auditable code',
      'cmp.val.closed': 'Closed-source',
      'privacy.title': 'Privacy by Architecture',
      'privacy.desc':
        "Juxta runs with zero developer backend, zero analytics SDKs, and zero remote code loading. Your API keys live strictly in an isolated extension IndexedDB bound to each endpoint's origin — never readable by webpages and never proxied through our servers.",
      'privacy.readPolicy': 'Read Full Privacy Policy',
      'privacy.security': 'Security Policy',
      'privacy.f1': 'Minimal Permissions: only storage, activeTab, and offscreen.',
      'privacy.f2': 'Direct Requests: text goes straight from your browser to the provider you choose.',
      'privacy.f3': "Offline Capable: works with Chrome's on-device Translator API or local Ollama.",
      'privacy.f4': 'Instant Cleanup: clear caches or remove keys anytime in Options.',
      'faq.title': 'Frequently Asked Questions',
      'faq.q1': 'Do I need an API key or account to start using Juxta?',
      'faq.a1':
        "No. Juxta works immediately after install using free built-in machine translation (Microsoft / Google) or Chrome's offline on-device translator — zero registration required. You only add an API key or local Ollama endpoint if you want LLM-grade translation, arXiv hooks, or AI figure reading.",
      'faq.q2': 'How do I translate local PDF files on my computer?',
      'faq.a2':
        'Open chrome://extensions → Juxta Details → turn on "Allow access to file URLs", or drag any local PDF directly into Juxta\'s built-in PDF viewer. Files are parsed locally in your browser without uploading the PDF document.',
      'faq.q3': 'Which models work best for AI figure reading?',
      'faq.a3':
        'You can configure a fast text model (e.g. DeepSeek) for full-page translation and separately assign a multimodal vision model (such as Gemini 2.5 Flash, GPT-4o, Claude, or Qwen-VL) for figure summaries and in-figure label translation in Options.',
      'faq.q4': 'Which browsers are supported?',
      'faq.a4':
        'Google Chrome and Chromium-based desktop browsers (Microsoft Edge, Brave, Arc, Vivaldi) on macOS, Windows, Linux, and ChromeOS.',
      'final.title': 'Ready to Read Without Language Barriers?',
      'final.subtitle':
        'Install Juxta in one click from the Chrome Web Store or Microsoft Edge Add-ons, or inspect and build the MIT-licensed source on GitHub.',
      'guides.title': 'Deep-Dive Guides',
      'guides.subtitle':
        'Practical workflows, honest comparisons, and copy-paste setup guides for every reading scenario.',
      'guides.cmp.kicker': 'Comparison',
      'guides.cmp.title': 'Juxta vs. Immersive Translate',
      'guides.cmp.desc':
        'Bundle size, BYOK paywalls, local PDFs, arXiv hooks, privacy architecture, and where each tool wins.',
      'guides.arxiv.kicker': 'Research',
      'guides.arxiv.title': 'arXiv HTML Hooks & AI Figure Reading',
      'guides.arxiv.desc':
        'Summarize sections, unpack Markdown tables, fix LaTeXML SVG cards, and explain diagrams with vision LLMs.',
      'guides.pdf.kicker': 'PDF',
      'guides.pdf.title': 'Local (file://) Bilingual PDF Reader',
      'guides.pdf.desc':
        'Translate downloaded papers side-by-side without uploading files, plus crop-to-explain and Markdown export.',
      'guides.sub.kicker': 'Video',
      'guides.sub.title': 'YouTube & Netflix Dual Subtitles',
      'guides.sub.desc':
        'Zero extra subtitle fetches, searchable click-to-seek sidebar, AI punctuation cleanup, and SRT export.',
      'guides.ollama.kicker': 'Privacy',
      'guides.ollama.title': 'Local Ollama Translation Setup',
      'guides.ollama.desc':
        'Copy-paste JSON template to translate webpages, PDFs, and subtitles offline with zero API key or cloud relay.',
      'guides.priv.kicker': 'Security',
      'guides.priv.title': 'Privacy Policy & Key Isolation',
      'guides.priv.desc':
        'Zero backend, minimal permissions, origin-bound IndexedDB API keys, and full Chrome Web Store disclosures.',
      'footer.mit': 'MIT Licensed Open Source',
      'footer.privacy': 'Privacy Policy',
    },
    zh: {
      'brand.tag': '随心译',
      'nav.demos': '实录演示',
      'nav.features': '核心能力',
      'nav.compare': '为什么选它',
      'nav.privacy': '隐私承诺',
      'nav.faq': '常见问题',
      'cta.installShort': '添加到 Chrome',
      'cta.installChrome': '前往 Chrome 商店免费安装',
      'cta.installEdge': 'Edge 商店安装（国内直连）',
      'cta.viewGithub': '查看 GitHub 源码',
      'cta.downloadZip': '下载最新 ZIP 安装包',
      'cta.feedback': '提需求 / 反馈问题',
      'hero.badge': 'MIT 开源 · v0.1.19 · 零账号 · 零订阅 · 零埋点',
      'hero.title': '网页、论文与视频，一站式双语精读',
      'hero.subtitle':
        '轻量开源 Chrome 扩展：网页双语对照、arXiv HTML 论文阅读 Hook、多模态图表 AI 读图、本地与在线原位 PDF 双语阅读、YouTube / Netflix 双语字幕——内置免费机翻开箱即用，也可自接任意大模型 API 或本地 Ollama。',
      'trust.free': '内置免费机翻与 Chrome 端侧离线翻译',
      'trust.langs': '支持 12 种目标语言（自动识别）',
      'trust.byok': 'BYOK：DeepSeek · Gemini · Claude · OpenAI · Ollama',
      'trust.privacy': '本地隔离存储密钥 · 零自建后端',
      'demos.title': '真实场景动图演示',
      'demos.subtitle':
        '覆盖技术文档、arXiv 论文读图与章节总结、本地 PDF 双页对照、视频双语字幕与自由引擎切换。',
      'demos.tab.paper': 'arXiv 论文 Hook & AI 读图',
      'demos.tab.webpage': '网页双语对照',
      'demos.tab.pdf': '原位 PDF 阅读器',
      'demos.tab.subtitles': 'YouTube & Netflix 字幕',
      'demos.tab.byok': '免费引擎 & BYOK',
      'demos.cap.paper':
        '打开 arXiv HTML 论文自动挂载清淡按钮，一键总结章节、拆解 Markdown 表格，并用视觉模型解读架构图与图内标签。',
      'demos.cap.webpage':
        '段落下方流式呈现译文，精准保留代码块、LaTeX 公式、链接、X 长文与现代网格控制台排版，不破坏原页面。',
      'demos.cap.pdf':
        '本地 file:// PDF 与在线论文原位双页对照，不上传原文件，支持一键 Figure 读图、手动框选解析与双语 Markdown 导出。',
      'demos.cap.subtitles':
        '直接复用 YouTube / Netflix 播放器已加载的字幕轨（零额外请求），内置可搜索跳转侧栏、自动字幕断句校正与 SRT 导出。',
      'demos.cap.byok':
        '安装即可用微软/谷歌免费翻译或 Chrome 离线端侧翻译，也支持随时配置任意兼容大模型 API Key、企业网关或本地 Ollama。',
      'features.title': '不止于整页翻译，更懂深度阅读',
      'features.subtitle': '六大高频工作流深度打磨，专为开发者、科研人员与双语阅读者打造。',
      'feat.web.title': '不破坏排版的网页双语精读',
      'feat.web.desc':
        '段落下方流式对照译文，一键切换纯译文模式；智能保护代码块、行内代码、数学公式、X 长文、现代控制台及 arXiv SVG 卡片（自动拉伸防溢出重叠），并支持划词语境解释、原生语音朗读与快捷键悬停单段速译。',
      'feat.hooks.title': 'arXiv 论文阅读 Hook 与油猴桥接',
      'feat.hooks.desc':
        '打开 arXiv HTML 自动挂载「总结本节」「解读表格」「论文速览」「解读定理」清淡按钮；支持任意站点自定义 CSS 规则与 Prompt，并提供按域名白名单开启的油猴安全桥接。',
      'feat.figure.title': '多模态论文图表 AI 读图',
      'feat.figure.desc':
        '悬停网页大图或架构图一键生成「图解摘要 + 图内译文」双标签浮窗。内置 5 层无感取图链路，兼容内网 SSO 鉴权图片、防盗链 CDN 以及 AVIF/BMP 格式。',
      'feat.pdf.title': '本地与在线原位双语 PDF 阅读器',
      'feat.pdf.desc':
        '直接将浏览器打开的本地 file:// PDF 或在线论文切入双页对照，完整保留公式与图表，支持一键 Figure 读图、框选截图解析、单栏纯译文与双语 Markdown 导出。',
      'feat.sub.title': 'YouTube / Netflix 被动双语字幕',
      'feat.sub.desc':
        '只读复用播放器已有字幕轨，零额外抓取请求；配备可搜索、点击跳转播放进度的字幕侧栏，支持大模型校正无标点自动字幕断句与一键导出 SRT。',
      'feat.byok.title': '开箱免费 + 无限自备模型（BYOK）',
      'feat.byok.desc':
        '无需注册登录，内置免费机翻与 Chrome 离线翻译即装即用；随时接入 DeepSeek、Gemini、Claude、OpenAI、OpenRouter、企业网关或本地 Ollama，零抽成、无会员墙。',
      'compare.title': '为什么选择 Juxta？',
      'compare.subtitle': '完整能力完全开源，没有按月订阅，没有账号绑定，没有云端黑盒。',
      'cmp.col.cap': '核心能力',
      'cmp.col.paid': '商业订阅翻译扩展',
      'cmp.col.chrome': '浏览器自带翻译',
      'cmp.row.account': '免登录 / 无会员付费墙',
      'cmp.row.bilingual': '双语对照 + 代码与数学公式保护',
      'cmp.row.arxiv': 'arXiv 章节表格 Hook 与多模态 AI 读图',
      'cmp.row.pdf': '本地 file:// 与在线原位 PDF 阅读 + Markdown 导出',
      'cmp.row.byok': 'BYOK（DeepSeek / Gemini / Claude / OpenAI / Ollama）',
      'cmp.row.privacy': '代码开源、零埋点、API Key 按域名隔离存储',
      'cmp.val.yesFree': '支持 · 完全免费',
      'cmp.val.paywall': '需登录 + 按月订阅',
      'cmp.val.yes': '支持',
      'cmp.val.replaceOnly': '仅整页替换原文',
      'cmp.val.yesNative': '支持 · 原生内置',
      'cmp.val.rare': '少见 / 额外付费',
      'cmp.val.no': '不支持',
      'cmp.val.proOnly': 'Pro 会员 / 需上传云端',
      'cmp.val.yesDirect': '支持 · 客户端直连',
      'cmp.val.limited': '受限或需付费解锁',
      'cmp.val.yesAudit': '支持 · 源码可审计',
      'cmp.val.closed': '闭源服务',
      'privacy.title': '从架构层面保障隐私',
      'privacy.desc':
        'Juxta 零自建后端、零统计埋点、零远程代码加载。你的 API Key 保存在扩展专属隔离的 IndexedDB 中并与接口域名绑定——网页脚本绝对无法读取，请求直接发往你选定的模型或翻译服务商。',
      'privacy.readPolicy': '查看完整隐私政策',
      'privacy.security': '安全说明',
      'privacy.f1': '最小权限：仅申请 storage、activeTab 与 offscreen。',
      'privacy.f2': '直连服务商：译文文本不经过任何第三方中转服务器。',
      'privacy.f3': '支持离线：可选 Chrome 端侧离线翻译或本地 Ollama。',
      'privacy.f4': '随时清空：可在设置页一键删 Key、清缓存或重置统计。',
      'faq.title': '常见问题',
      'faq.q1': '不配置 API Key、不注册账号能直接用吗？',
      'faq.a1':
        '完全可以。安装后默认自带微软/谷歌免费机翻及 Chrome 端侧离线翻译，零门槛开箱即用；只有在使用大模型精翻、arXiv 论文 Hook 或多模态读图时，才需要填入你自己的 API Key 或本地 Ollama。',
      'faq.q2': '怎么翻译电脑上的本地 PDF 文件？',
      'faq.a2':
        '在 chrome://extensions 中进入 Juxta 详情页，开启「允许访问文件网址」，或直接把本地 PDF 拖入 Juxta 内置 PDF 阅读器即可。文件只在本地内存解析，不会上传原文件。',
      'faq.q3': '读图功能推荐怎么配模型？',
      'faq.a3':
        '可以在设置里用高性价比纯文本模型（如 DeepSeek）负责整页翻译，同时在「读图视觉模型」单独指定一个多模态模型（如 Gemini 2.5 Flash、GPT-4o、Claude 或 Qwen-VL）负责图表解读与图内翻译。',
      'faq.q4': '支持哪些浏览器？',
      'faq.a4':
        '支持 Google Chrome 以及所有 Chromium 内核桌面浏览器（Edge、Brave、Arc、Vivaldi 等），覆盖 macOS、Windows、Linux 与 ChromeOS。中国大陆用户推荐通过 Edge 扩展商店免代理直装并自动更新。',
      'final.title': '现在开始无障碍双语精读',
      'final.subtitle': '中国大陆用户推荐前往 Edge 商店免代理直装并自动更新；Chrome 商店需可访问 Google 的网络环境，亦可在 GitHub 下载最新 ZIP 或源码。',
      'guides.title': '深度指南与方案对比',
      'guides.subtitle': '覆盖选型对比、论文读图、本地 PDF、视频字幕与 Ollama 离线配置，开箱即用。',
      'guides.cmp.kicker': '选型对比',
      'guides.cmp.title': 'Juxta vs 沉浸式翻译',
      'guides.cmp.desc': '客观对比包体体积、BYOK 收费墙、本地 PDF、arXiv Hook 与隐私架构，看各自适合谁。',
      'guides.arxiv.kicker': '论文精读',
      'guides.arxiv.title': 'arXiv HTML Hook 与 AI 读图',
      'guides.arxiv.desc': '自动挂载章节/表格总结胶囊、LaTeXML SVG 卡片防溢出，配合视觉模型双标签读图。',
      'guides.pdf.kicker': 'PDF 阅读',
      'guides.pdf.title': '本地 file:// 双语 PDF 对照',
      'guides.pdf.desc': '不上传原文件，保留公式图表双页对照、框选读图并导出双语 Markdown。',
      'guides.sub.kicker': '流媒体字幕',
      'guides.sub.title': 'YouTube & Netflix 双语字幕',
      'guides.sub.desc': '只读复用字幕轨零额外请求，支持可搜索跳转侧栏、AI 断句校正与 SRT 导出。',
      'guides.ollama.kicker': '离线私密',
      'guides.ollama.title': 'Ollama 本地大模型翻译配置',
      'guides.ollama.desc': '复制模板 1 分钟直连本地 Ollama，网页 / PDF / 字幕全程数据不出本机。',
      'guides.priv.kicker': '安全合规',
      'guides.priv.title': '隐私政策与密钥隔离说明',
      'guides.priv.desc': '零自建后端、最小权限、API Key 按接口域名隔离存储，完整透明披露。',
      'footer.mit': 'MIT 开源协议',
      'footer.privacy': '隐私政策',
    },
  };

  let currentDemo = 'paper';
  let currentLang = detectInitialLang();

  function detectInitialLang() {
    const param = new URLSearchParams(window.location.search).get('lang');
    if (param === 'zh' || param === 'en') return param;
    try {
      const saved = localStorage.getItem('juxta_site_lang');
      if (saved === 'zh' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  }

  function applyLang(lang) {
    currentLang = lang;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    const dict = I18N[lang];
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key && dict[key]) {
        el.textContent = dict[key];
      }
    });
    const toggle = document.getElementById('lang-toggle');
    if (toggle) {
      toggle.textContent = lang === 'zh' ? 'English' : '中文';
    }
    updateDemoView(currentDemo);
    try {
      localStorage.setItem('juxta_site_lang', lang);
    } catch {
      // ignore
    }
  }

  function updateDemoView(key) {
    const demo = DEMOS[key];
    if (!demo) return;
    currentDemo = key;
    const img = document.getElementById('demo-img');
    const url = document.getElementById('demo-url');
    const cap = document.getElementById('demo-caption');
    if (img) {
      img.src = demo.src;
      img.alt = currentLang === 'zh' ? demo.altZh : demo.altEn;
    }
    if (url) url.textContent = demo.url;
    if (cap) {
      cap.setAttribute('data-i18n', `demos.cap.${key}`);
      cap.textContent = I18N[currentLang][`demos.cap.${key}`] || '';
    }
    document.querySelectorAll('.demo-tab').forEach((btn) => {
      const active = btn.getAttribute('data-demo') === key;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  document.getElementById('lang-toggle')?.addEventListener('click', () => {
    applyLang(currentLang === 'zh' ? 'en' : 'zh');
  });

  document.querySelectorAll('.demo-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-demo');
      if (key) updateDemoView(key);
    });
  });

  applyLang(currentLang);
})();
