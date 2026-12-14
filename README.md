<div align="center">

<img src="./public/icon/128.png" alt="Juxta Icon" width="72" height="72" />

# Juxta · 随心译

**Open-source BYOK bilingual reader, translator & AI paper companion for Web Pages, arXiv / Research Papers, PDFs, and YouTube & Netflix Subtitles.**

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Chrome Web Store](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme) · [Latest Release](https://github.com/duanqy1995/juxta/releases/latest) · [Privacy](./PRIVACY.md) · [Security](./SECURITY.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)
[![Latest Release](https://img.shields.io/github/v/release/duanqy1995/juxta?label=Release&color=2563eb)](https://github.com/duanqy1995/juxta/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/Privacy-Zero%20Telemetry-16a34a)](#privacy--security)

*No account. No subscription. No paywall. Zero telemetry.*
Works out of the box with free machine translation, and unlocks full LLM & multimodal vision capabilities with **OpenRouter, DeepSeek, OpenAI, Anthropic Claude, Google Gemini, local Ollama, Azure OpenAI, or any custom enterprise API gateway**.

<br />

<img src="./docs/assets/demo-webpage.gif" alt="Juxta webpage bilingual streaming translation, inline code preservation, and draggable selection AI explain popover demo" width="880" />

<sub>One-click bilingual streaming · Inline <code>code</code>, formulas &amp; CSS Grid cards preserved · Draggable, resizable, pinnable AI explain popover</sub>

</div>

---

## Key Features

### 1. Webpage Bilingual Reading & Everyday Micro-Interactions
- **Layout-safe main-content extraction**: Translates body prose cleanly across X Articles, Substack, LessWrong, Product Hunt, Epoch AI, GitHub, and modern CSS Grid / Flex card layouts while skipping navigation bars, buttons, code blocks, and framework-managed DOM traps.
- **Viewport-first streaming**: Prioritizes what is currently on screen, splits long paragraphs into parallel sentence chunks, and preserves inline `<code>`, `<kbd>`, math formulas, and clickable links.
- **Context & Glossary aware**: Carries page title, preceding context, and your custom glossary for consistent technical terminology (and automatically uses DeepSeek's recommended `temperature = 1.3` for DeepSeek chat translation).
- **Instant repeat visits**: Persistent local IndexedDB cache renders previously translated pages in `< 100 ms`.
- **Upgraded everyday trio**:
  - **Selection Translate & Explain**: Highlight any text for translation & contextual AI explanation in a **draggable, resizable, pinnable** floating card with collapsible full-source preview.
  - **Modifier + Hover**: Hold `Alt` (macOS `⌥`) and hover any paragraph to toggle single-block translation on demand.
  - **Input-Box Translation**: Press `Option/Alt + T` in any input field (with optional triple-Space trigger) to translate your draft in place with 1-click undo.
- **Per-site policies**: One-click **Always translate** / **Never translate** per domain, plus **Bilingual** / **Replace** display modes.

---

### 2. AI Research Paper Companion: Figure Vision & Reading Hooks

<p align="center">
  <img src="./docs/assets/demo-paper-ai.gif" alt="Juxta arXiv HTML section summary, table Markdown insights, and multimodal figure explanation demo" width="880" />
</p>

- **Multimodal Figure & Diagram Explain (Webpages & PDFs)**:
  - Hover any large content diagram (`≥ 260×160px`, auto-filtering icons/avatars/chrome) to click the floating **✦ Explain** badge, or use **Explain Figure** snip / **✦ Explain** quick buttons on `Figure N` captions in the PDF viewer.
  - Dual-tab streaming card (**Summary**: takeaway + structural breakdown + key terms; **Translate Labels**: region-by-region translation of in-figure labels, callouts, axes, and speech bubbles) with session caching.
  - **Smart Vision Model Routing**: Works natively across OpenAI (`image_url`), Anthropic (`image` base64), and Gemini (`inlineData`). Automatically picks any configured vision model (e.g. Gemini / GPT-4o / GPT-4.1 / Claude / Qwen-VL) even when your primary text translator is DeepSeek or a free engine; in PDFs, transparently falls back to extracted PDF vector text when only text-only models are configured.
- **Built-in `arxiv.org/html/*` Reading Hooks**:
  - Subtle, low-contrast inline pills right beside paper headings, abstracts, tables, and theorems:
    - **✦ Summarize** (`section.ltx_section`, `ltx_subsection`): extracts clean section prose while restoring LaTeXML `<math alttext>` into LaTeX equations.
    - **✦ Analyze Table** (`figure.ltx_table`): converts HTML tables (`colspan`/`rowspan` & math cells) into structured Markdown tables + captions for key findings and ablation insights.
    - **✦ Paper Brief** (`div.ltx_abstract`): combines title, abstract, and full section outline into a structured reading guide.
    - **✦ Explain Math/Algo** (`div.ltx_theorem`, `div.ltx_proof`, `figure.ltx_float_algorithm`): breaks down theorems, proofs, and pseudocode intuitively.
- **Custom Declarative Hooks & Safe Userscript Bridge (Tampermonkey / Violentmonkey)**:
  - Add your own site rules (URL wildcard + CSS selector + extractor + Prompt template with `{{text}}`, `{{title}}`, `{{heading}}`, `{{caption}}`, `{{targetLang}}`) directly in **Options**, share via JSON import/export, and switch multiple hooks on the same target via Tabs.
  - Power users can optionally enable the **Userscript Safe Bridge** (opt-in, domain-allowlisted, gated by unforgeable browser `isTrusted` user clicks + `navigator.userActivation.isActive`; API keys never leave the extension background):

```js
// Trigger Juxta's streaming panel directly from a Tampermonkey button click
window.dispatchEvent(new CustomEvent('juxta:run', {
  detail: {
    title: 'Reviewer Critique',
    heading: 'Section 3',
    prompt: 'List 3 potential limitations or follow-up ablations for this section:',
    text: extractedSectionText,
    anchorRect: btn.getBoundingClientRect(),
  },
}));
```

---

### 3. In-Place Bilingual PDF Viewer (Remote & Local `file://`)

<p align="center">
  <img src="./docs/assets/demo-pdf.gif" alt="Juxta in-place bilingual PDF viewer with Figure 1 multimodal summary and label translation demo" width="880" />
</p>

- **Pixel-synced Side-by-Side, Translation-Only & Reflow views**: Keeps figures, charts, tables, and display math equations untouched while overlaying fitted translations in place.
- **Figure Snip & `Figure N` Quick Explain**: Drag-select any diagram/table on the original page or click the `✦ Explain` pill on `Figure N` / `Table N` captions to open the dual-tab vision card.
- **Direct Local `file://` PDF Support**: Open any local `.pdf` directly in Chrome and launch the bilingual PDF viewer in one click (after enabling Chrome's optional *"Allow access to file URLs"* toggle once, or simply drag-and-drop locally).
- **Cross-page sentence stitching & export**: Automatically merges sentences split across page boundaries, exports bilingual / translation-only Markdown, or prints directly to PDF with memory-safe offscreen Canvas recycling.

---

### 4. YouTube & Netflix Bilingual Subtitles

<p align="center">
  <img src="./docs/assets/demo-subtitles.gif" alt="Juxta YouTube and Netflix bilingual subtitles and searchable transcript sidebar demo" width="880" />
</p>

- **Zero extra subtitle requests**: Passively reads caption payloads already loaded by YouTube (`json3` / `srv3`) and Netflix (`NFLX-TT` TTML/DFXP & WebVTT, with 96-byte header filtering so 4K video/audio chunks and Widevine EME stay untouched).
- **Smart sentence segmentation**: Rule-based reassembly plus windowed LLM sentence boundary refinement on YouTube ASR captions; tick-accurate (`ttp:tickRate`) synchronization and furigana stripping on Netflix.
- **Native human captions & playhead scheduling**: Uses official target-language tracks directly with zero tokens; translates the current cue first with bounded prefetch and instant rescheduling on seek.
- **Full playback support**: Works on YouTube watch pages, Shorts, `youtube-nocookie.com`, opt-in `/embed/*` iframes, and Netflix `/watch/*` (with safe Cadmium `seek(ms)` transcript navigation), plus a searchable sidebar & SRT export.

---

## Universal BYOK & Custom Enterprise Gateways

<p align="center">
  <img src="./docs/assets/demo-byok.gif" alt="Juxta Options page with free engines, BYOK vision routing, reading hooks, and userscript bridge demo" width="880" />
</p>

Juxta works out of the box with free translation engines and natively supports all major LLM protocols, multimodal vision models, and internal enterprise gateways from **Options**:

| Provider / Protocol | API Format | Vision Support | Key Required | Notes |
|---|---|---|---|---|
| **OpenRouter** | `openai` | Yes (`image_url`) | Yes | Built-in `HTTP-Referer` & `X-Title`, one-click model fetcher (400+ models) |
| **DeepSeek / OpenAI / Compatible** | `openai` | Vision models (`gpt-4o`/`4.1`, `qwen-vl`, etc.) | Yes | Auto `temperature = 1.3` for DeepSeek chat, custom pricing, Azure `?api-version=...` |
| **Anthropic Claude** | `anthropic` | Yes (`image` base64) | Yes | Native `/v1/messages` + `x-api-key` + `anthropic-version` SSE streaming |
| **Google Gemini** | `gemini` | Yes (`inlineData`) | Yes | Native `streamGenerateContent?alt=sse` + `x-goog-api-key` |
| **Ollama / LM Studio** | `openai` | Vision models (`gemma3`, `llava`, `qwen2.5-vl`, etc.) | **No** | Local models with `authMode: "none"` |
| **Custom Enterprise Gateway** | Any | Configurable | Flexible | Custom auth header, custom headers, `extraBody`, `exactEndpoint`, key-free JSON template sharing |
| **Built-in Free Translation** | — | — | **No** | Microsoft Translator (default), Google Translate, or Chrome Built-in Offline Translator |

---

## Privacy & Security

- **Zero backend, zero telemetry**: Requests go directly from your browser to the translation or LLM provider you configured.
- **Origin-bound isolated key vault**: `chrome.storage.local` is locked to `TRUSTED_CONTEXTS`, and API keys live in extension-origin IndexedDB (`juxta-secrets-v1`) bound to their endpoint origin—never exposed to webpage content scripts, userscripts, or changed domains.
- **Minimal permissions**: `storage`, `activeTab`, `offscreen`, `http(s)://*/*`, plus least-privilege optional `file://*/*.pdf` used strictly when you explicitly enable Chrome's *"Allow access to file URLs"* to read local PDFs.

See [PRIVACY.md](./PRIVACY.md) and [SECURITY.md](./SECURITY.md) for full details.

---

## Install

### Option 1: Chrome Web Store (Recommended)
Install directly from the **[Chrome Web Store](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)**.

### Option 2: GitHub Releases Prebuilt Zip
Download the latest `juxta-*-chrome.zip` from **[Releases](https://github.com/duanqy1995/juxta/releases/latest)**, unzip it, open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.

### Option 3: Build Locally from Source

```bash
npm install
npm run build
```

Load `dist/juxta` via `chrome://extensions` → **Developer mode** → **Load unpacked**.

## Development Commands

```bash
npm run dev        # WXT dev server with hot reload (dist/juxta-dev)
npm run typecheck  # TypeScript type checking
npm test           # Run Vitest unit tests
npm run build      # Production Chrome build (dist/juxta)
npm run zip        # Package Chrome Web Store .zip archive
```

## Benchmarks & Contributing

- Running webpage / YouTube benchmarks: [bench/README.md](./bench/README.md)
- Contribution workflow & PR checklist: [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

[MIT](./LICENSE)
