<div align="center">

<img src="./public/icon/128.png" alt="Juxta Icon" width="76" height="76" />

# Juxta · 随心译

### Open-Source Bilingual Reader & AI Paper Companion — Zero Paywall

**Bilingual Webpages · arXiv Reading Hooks & Figure Vision · In-Place PDFs · YouTube & Netflix Subtitles**

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Chrome Web Store](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme) · [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/cnhimbpnkbfhbghedbefdbpgohlmcaej?utm_source=github&utm_medium=readme) · [Latest Release](https://github.com/duanqy1995/juxta/releases/latest) · [Privacy](./PRIVACY.md) · [Security](./SECURITY.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)
[![Edge Add-ons](https://img.shields.io/badge/Edge%20Add--ons-Install-0078D7)](https://microsoftedge.microsoft.com/addons/detail/cnhimbpnkbfhbghedbefdbpgohlmcaej?utm_source=github&utm_medium=readme)
[![Latest Release](https://img.shields.io/github/v/release/duanqy1995/juxta?label=Release&color=2563eb)](https://github.com/duanqy1995/juxta/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/Privacy-Zero%20Telemetry-16a34a)](#privacy--security)

**Works out of the box with free translation & 12 target languages · Unlock full LLM & vision power with your own API key or local Ollama · No account, no subscription, zero telemetry**

</div>

---

## 6 Signature Features at a Glance

| Highlight | What Makes Juxta Stand Out | Demo |
| :--- | :--- | :---: |
| 🔬 **AI Paper Companion (Unique)** | Subtle inline hooks on `arxiv.org/html/*` to **summarize sections, analyze tables in Markdown, skim outlines, and break down theorems**; hover diagrams or snip PDF figures for **multimodal figure summaries + in-figure label translation**; includes custom rules & a **safe Tampermonkey bridge** | [See Demo](#1-ai-paper-companion-figure-vision--reading-hooks) |
| 📄 **In-Place Bilingual PDF (100% Free)** | Translate **local `file://` PDFs** and online PDFs side by side with intact formulas & figures, one-click `Figure` explain, reflow view, and Markdown export | [See Demo](#2-in-place-bilingual-pdf-viewer-remote--local-file) |
| 🌐 **Layout-Safe Webpages + Daily Trio** | Deeply adapted for **X Articles, Substack, LessWrong, GitHub, modern dashboards & CSS Grid cards** with zero layout breakage; draggable/resizable/pinnable selection explain card, `Option/Alt` hover paragraph toggle, and `Option/Alt + T` input translation | [See Demo](#3-webpage-bilingual-reading--everyday-micro-interactions) |
| 🎬 **Dual Video Subtitles (Zero Extra Requests)** | Reuses captions already loaded by **YouTube & Netflix** without touching DRM playback; adds AI sentence segmentation, searchable click-to-seek transcript sidebar, and SRT export | [See Demo](#4-youtube--netflix-bilingual-subtitles) |
| 🔌 **Free Built-in + Universal BYOK / Gateways** | Instant free Microsoft / Google / Chrome offline engines + **12 auto-detected languages**; plug in OpenRouter, DeepSeek, OpenAI, Claude, Gemini, **local Ollama (no key)**, or custom enterprise gateways with key-free JSON template sharing | [See Table](#5-universal-byok--custom-enterprise-gateways) |
| 🔒 **Truly Open Source & Origin-Bound Vault** | MIT licensed, zero developer backend, zero telemetry; API keys live in an isolated extension-origin IndexedDB vault bound to their endpoint origin | [Security](#privacy--security) |

---

## Why Juxta?

Most commercial bilingual extensions lock PDF translation, dual video subtitles, custom AI models, and contextual explanations behind monthly subscriptions. Juxta makes **every feature free and open source**, and goes further for research & engineering workflows:

| Capability | Juxta (Open Source · Free) | Typical Paid Bilingual Extensions |
| :--- | :---: | :---: |
| Bilingual Webpages & Contextual AI Explain | ✅ Free (No-key built-in / BYOK AI) | ⚠️ AI translation & explain often paywalled |
| Local `file://` & Online In-Place Bilingual PDF | ✅ Free, parsed locally in browser | 💰 Usually subscription-only |
| YouTube & Netflix Dual Subtitles + SRT Export | ✅ Free, zero extra caption requests | 💰 Usually subscription-only |
| Multimodal Paper Figure Summary & Label Translation | ✅ Built-in (web diagrams + PDF `Figure` snip) | ❌ Rarely available |
| `arXiv HTML` Section/Table/Theorem Hooks + Userscript Bridge | ✅ 4 built-in presets + custom rules + safe bridge | ❌ Rarely available |
| Any LLM / Local Ollama / Enterprise Custom Gateway | ✅ Native multi-protocol + sanitized JSON templates | ⚠️ Restricted or paid tier |
| Account, Telemetry & Key Storage | ✅ **Zero login, zero telemetry, origin-bound local keys** | ⚠️ Typically account + cloud proxy |

---

## Feature Demos

### 1. AI Paper Companion: Figure Vision & Reading Hooks

<p align="center">
  <img src="./docs/assets/demo-paper-ai.gif" alt="Juxta arXiv HTML section summary, table Markdown insights, and multimodal figure explanation demo" width="880" />
</p>

- **Multimodal Figure & Diagram Explain (Webpages & PDFs)**: Hover large architecture diagrams or paper figures (auto-filtering icons/avatars) and click **✦ Explain** for a dual-tab streaming card — **Summary** (one-line takeaway + structural breakdown + key terms) and **Translate Labels** (region-by-region translation of in-figure text).
- **Smart Vision Routing**: Automatically uses any configured vision-capable model (Gemini, GPT-4o, Claude, Qwen-VL, etc.) even when your primary text translator is DeepSeek or a free engine; in PDFs, gracefully falls back to extracted PDF vector text when only text models exist.
- **4 Built-in `arxiv.org/html/*` Reading Hooks**: Subtle, low-contrast inline pills that never clutter the paper:
  - **✦ Summarize**: extracts section prose and restores LaTeXML `<math alttext>` to clean LaTeX equations.
  - **✦ Analyze Table**: converts complex HTML tables to structured Markdown + captions for key findings & ablations.
  - **✦ Paper Brief**: synthesizes title, abstract, and full section outline into a fast reading guide.
  - **✦ Explain Math/Algo**: breaks down theorems, proofs, and pseudocode intuitively.
- **Custom Site Hooks & Safe Userscript Bridge (Tampermonkey / Violentmonkey)**: Define your own `URL + CSS selector + Prompt` rules in Options, or opt in per domain to invoke Juxta's streaming panel via `window.dispatchEvent(new CustomEvent('juxta:run', ...))` (gated by unforgeable `isTrusted` clicks; API keys never leave the extension background).

<details>
<summary>Userscript safe bridge example (click to expand)</summary>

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

</details>

---

### 2. In-Place Bilingual PDF Viewer (Remote & Local `file://`)

<p align="center">
  <img src="./docs/assets/demo-pdf.gif" alt="Juxta in-place bilingual PDF viewer with Figure 1 multimodal summary and label translation demo" width="880" />
</p>

- **Side-by-Side, Translation-Only & Reflow Views**: Keeps diagrams, tables, and display math crisp while overlaying fitted translations with automatic cross-page sentence stitching.
- **Figure Snip & `Figure N` Quick Explain**: Drag-select any region on the original page or click **✦ Explain** right beside `Figure N` / `Table N` captions.
- **Direct Local `file://` PDF Support**: Open any local `.pdf` in Chrome and launch the bilingual viewer in one click (after enabling Chrome's optional *"Allow access to file URLs"* toggle once, or drag-and-drop locally — parsed 100% on-device).
- **One-Click Export**: Export bilingual / translation-only Markdown or print directly to PDF.

---

### 3. Webpage Bilingual Reading & Everyday Micro-Interactions

<p align="center">
  <img src="./docs/assets/demo-webpage.gif" alt="Juxta webpage bilingual streaming translation, inline code preservation, and draggable selection AI explain popover demo" width="880" />
</p>

- **Layout-Safe Modern Site Extraction**: Tuned for **X Articles, Substack, LessWrong, Product Hunt, Epoch AI, GitHub**, **CSS Grid cards**, and modern **SaaS dashboards** — skipping pill buttons, dropdown triggers, masked keys, code blocks, and framework DOM traps.
- **Viewport-First Streaming + Instant Cache**: Translates visible paragraphs first while preserving inline `<code>`, `<kbd>`, math, and clickable links; persistent IndexedDB cache renders repeat visits in `< 100 ms`.
- **Upgraded Everyday Trio**:
  - **Selection Translate & Explain**: Draggable, resizable, pinnable floating card with expandable source text.
  - **Hover Paragraph Toggle**: Hold `Option / Alt` and hover any paragraph to translate on demand.
  - **Input-Box Translation**: Press `Option / Alt + T` (optional triple-Space) inside any input to translate drafts in place with 1-click undo.
- **12 Target Languages Ready Out of the Box**: Simplified & Traditional Chinese, English, Japanese, Korean, Spanish, French, German, Brazilian Portuguese, Russian, Italian, and Arabic — auto-detected from your browser locale with a lightweight first-run welcome tryout.

---

### 4. YouTube & Netflix Bilingual Subtitles

<p align="center">
  <img src="./docs/assets/demo-subtitles.gif" alt="Juxta YouTube and Netflix bilingual subtitles and searchable transcript sidebar demo" width="880" />
</p>

- **Zero Extra Subtitle Requests**: Passively reuses captions already loaded by the player without extra fetches or interference with 4K media streams and Widevine DRM.
- **Human Track Priority & AI Segmentation**: Uses official target-language tracks directly with zero tokens; refines unpunctuated ASR captions via rule + windowed LLM segmentation, prioritizing the current playhead cue on seek.
- **Full Playback Support**: Works on YouTube watch pages, Shorts, opt-in `/embed/*` iframes, and Netflix `/watch/*`, paired with a **searchable click-to-seek transcript sidebar** and one-click **SRT export**.

<details>
<summary>Under-the-hood subtitle compatibility details (click to expand)</summary>

- YouTube: supports `json3` / `srv3` payloads, `youtube-nocookie.com`, and per-frame opt-in `/embed/*` players.
- Netflix: supports `NFLX-TT` (TTML/DFXP) and WebVTT with a 96-byte first-packet probe, `ttp:tickRate` frame-accurate timing, `tts:ruby` furigana stripping, safe Cadmium `seek(ms)` navigation, and automatic episode switching.

</details>

---

### 5. Universal BYOK & Custom Enterprise Gateways

<p align="center">
  <img src="./docs/assets/demo-byok.gif" alt="Juxta Options page with free engines, BYOK vision routing, reading hooks, and userscript bridge demo" width="880" />
</p>

Start free without an API key, or connect any major LLM protocol, vision model, local server, or internal enterprise gateway from **Options** (switch anytime from Popup or PDF toolbar):

| Provider / Protocol | API Format | Vision Support | Key Required | Notes |
|---|---|---|---|---|
| **Built-in Free Translation** | — | — | **No** | Microsoft Translator (default), Google Translate, or Chrome Built-in Offline Translator |
| **OpenRouter** | `openai` | Yes (`image_url`) | Yes | One-click model fetcher (400+ models) with `HTTP-Referer` & `X-Title` |
| **DeepSeek / OpenAI / Compatible** | `openai` | Vision models | Yes | Auto `temperature = 1.3` for DeepSeek chat, custom pricing, Azure support |
| **Anthropic Claude** | `anthropic` | Yes (`image` base64) | Yes | Native `/v1/messages` + `x-api-key` SSE streaming |
| **Google Gemini** | `gemini` | Yes (`inlineData`) | Yes | Native `streamGenerateContent?alt=sse` + `x-goog-api-key` |
| **Ollama / LM Studio** | `openai` | Vision models | **No** | Local models with `authMode: "none"` — data never leaves your machine |
| **Custom Enterprise Gateway** | Any | Configurable | Flexible | Custom auth header, custom headers, `extraBody`, `exactEndpoint`, **key-free JSON template sharing** |

---

## Privacy & Security

- **Zero backend, zero telemetry**: Translation and figure requests go straight from your browser to the provider you chose.
- **Origin-bound isolated key vault**: `chrome.storage.local` is locked to `TRUSTED_CONTEXTS`, and API keys live in extension-origin IndexedDB (`juxta-secrets-v1`) bound to their endpoint origin — never exposed to webpage scripts, userscripts, or changed domains.
- **Minimal permissions**: `storage`, `activeTab`, `offscreen`, `http(s)://*/*`, plus optional least-privilege `file://*/*.pdf` activated only when you manually enable Chrome's *"Allow access to file URLs"*.

See [PRIVACY.md](./PRIVACY.md) and [SECURITY.md](./SECURITY.md) for full details.

---

## Install

### Option 1: Chrome Web Store / Edge Add-ons (Recommended)
Install directly from the **[Chrome Web Store](https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh?utm_source=github&utm_medium=readme)** or **[Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/cnhimbpnkbfhbghedbefdbpgohlmcaej?utm_source=github&utm_medium=readme)**.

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

- Benchmarks: [bench/README.md](./bench/README.md) · Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md) · License: [MIT](./LICENSE)
