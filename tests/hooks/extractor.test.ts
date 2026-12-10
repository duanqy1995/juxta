import { describe, expect, it } from 'vitest';
import {
  extractCleanTextWithLatex,
  extractHookPayload,
  extractPaperOutline,
  extractTableAsMarkdown,
  isDomainAllowedForBridge,
  matchesHookUrlPattern,
} from '@/lib/hooks/extractor';
import {
  createDefaultHookRules,
  exportHookRulesJson,
  parseHookRulesJson,
} from '@/lib/hooks/presets';
import { applySitePolicyToSettings, normalizeSettings } from '@/lib/settings/storage';

describe('reading hooks URL matching & bridge allowlist', () => {
  it('matches arxiv.org/html/* accurately without matching /abs/', () => {
    expect(matchesHookUrlPattern('arxiv.org/html/*', 'https://arxiv.org/html/2501.00001v1')).toBe(
      true,
    );
    expect(
      matchesHookUrlPattern('arxiv.org/html/*', 'https://www.arxiv.org/html/2501.00001'),
    ).toBe(true);
    expect(matchesHookUrlPattern('arxiv.org/html/*', 'https://arxiv.org/abs/2501.00001')).toBe(
      false,
    );
    expect(
      matchesHookUrlPattern(
        'arxiv.org/html/*, openreview.net/forum*',
        'https://openreview.net/forum?id=abc',
      ),
    ).toBe(true);
    expect(matchesHookUrlPattern('*', 'https://example.com/article')).toBe(true);
    expect(matchesHookUrlPattern('*', 'chrome://extensions')).toBe(false);
  });

  it('validates userscript bridge domain allowlists safely', () => {
    expect(isDomainAllowedForBridge('arxiv.org', ['arxiv.org'])).toBe(true);
    expect(isDomainAllowedForBridge('export.arxiv.org', ['arxiv.org'])).toBe(true);
    expect(isDomainAllowedForBridge('evil-arxiv.org', ['arxiv.org'])).toBe(false);
    expect(isDomainAllowedForBridge('example.com', ['arxiv.org'])).toBe(false);
    expect(isDomainAllowedForBridge('example.com', ['*'])).toBe(true);
    expect(isDomainAllowedForBridge('arxiv.org', [])).toBe(false);
  });
});

describe('arXiv HTML LaTeX, table, and outline extractors', () => {
  it('preserves LaTeXML <math alttext> while skipping injected Juxta translations and UI pills', () => {
    document.body.innerHTML = `
      <section class="ltx_section">
        <h2 class="ltx_title ltx_title_section">
          3. Method
          <span data-juxta-ui="true" class="jx-hook-bar"><button>总结本节</button></span>
          <span data-juxta-trans="true" class="jx-trans">3. 方法</span>
        </h2>
        <p class="ltx_p">
          We measure robustness via
          <math alttext="\\Delta = s(\\varepsilon) - s(\\varepsilon')">
            <mi>Δ</mi><mo>=</mo><mi>s</mi>
          </math>
          on perturbed interfaces.
          <span data-juxta-trans="true" class="jx-trans">我们通过扰动接口度量鲁棒性。</span>
        </p>
        <div class="ltx_equation">
          <math display="block" alttext="\\mathcal{L} = \\sum_t -\\log p(a_t | o_t)">
            <mi>L</mi>
          </math>
        </div>
      </section>
    `;

    const sec = document.querySelector('section.ltx_section')!;
    const text = extractCleanTextWithLatex(sec);
    expect(text).toContain('$\\Delta = s(\\varepsilon) - s(\\varepsilon\')$');
    expect(text).toContain('$$\\mathcal{L} = \\sum_t -\\log p(a_t | o_t)$$');
    expect(text).not.toContain('总结本节');
    expect(text).not.toContain('我们通过扰动接口度量鲁棒性');
  });

  it('serializes arXiv ltx_table with colspan and math cells into clean Markdown table', () => {
    document.body.innerHTML = `
      <figure class="ltx_table">
        <figcaption class="ltx_caption">Table 1: Main benchmark results across environments.</figcaption>
        <table class="ltx_tabular">
          <tr><th>Method</th><th colspan="2">Score</th></tr>
          <tr><th></th><th>Standard</th><th>Perturbed</th></tr>
          <tr><td>Baseline</td><td>82.4</td><td>41.2 <math alttext="\\pm 0.5"><mo>±</mo></math></td></tr>
          <tr><td>Ours</td><td>84.1</td><td>81.7</td></tr>
        </table>
      </figure>
    `;

    const fig = document.querySelector('figure.ltx_table')!;
    const res = extractTableAsMarkdown(fig);
    expect(res.caption).toBe('Table 1: Main benchmark results across environments.');
    expect(res.rowCount).toBe(4);
    expect(res.colCount).toBe(3);
    expect(res.markdown).toContain('| Method | Score |  |');
    expect(res.markdown).toContain('| Baseline | 82.4 | 41.2 $\\pm 0.5$ |');
    expect(res.markdown).toContain('| Ours | 84.1 | 81.7 |');
  });

  it('extracts paper title, abstract, and section outline while skipping bibliography', () => {
    document.body.innerHTML = `
      <article>
        <h1 class="ltx_title_document">Semantic Learning vs Interface Shortcutting</h1>
        <div class="ltx_abstract">
          <h6 class="ltx_title_abstract">Abstract</h6>
          <p class="ltx_p">We test whether SFT agents learn semantics or memorize tool names.</p>
        </div>
        <section class="ltx_section"><h2 class="ltx_title">1. Introduction</h2></section>
        <section class="ltx_section">
          <h2 class="ltx_title">2. Method</h2>
          <section class="ltx_subsection"><h3 class="ltx_title">2.1 Interface Perturbation</h3></section>
        </section>
        <section class="ltx_bibliography"><h2 class="ltx_title">References</h2></section>
      </article>
    `;

    const abs = document.querySelector('div.ltx_abstract')!;
    const out = extractPaperOutline(abs, document);
    expect(out.title).toBe('Semantic Learning vs Interface Shortcutting');
    expect(out.text).toContain('We test whether SFT agents learn semantics');
    expect(out.text).toContain('- 1. Introduction');
    expect(out.text).toContain('  - 2.1 Interface Perturbation');
    expect(out.text).not.toContain('References');

    const payload = extractHookPayload(abs, 'outline', document);
    expect(payload.title).toBe('Semantic Learning vs Interface Shortcutting');
  });

  it('roundtrips hook rules JSON and normalizes legacy settings safely', () => {
    const defaults = createDefaultHookRules('zh-CN');
    expect(defaults).toHaveLength(4);

    const exported = exportHookRulesJson(defaults);
    const reimported = parseHookRulesJson(exported);
    expect(reimported).toHaveLength(4);
    expect(reimported[0].selector).toBe(defaults[0].selector);
    expect(() => parseHookRulesJson('{bad json')).toThrow();

    const normalized = normalizeSettings({});
    expect(normalized.readingHooks.enabled).toBe(true);
    expect(normalized.readingHooks.rules).toHaveLength(4);
    expect(normalized.readingHooks.enableUserscriptBridge).toBe(false);
    expect(normalized.readingHooks.userscriptBridgeDomains).toEqual(['arxiv.org']);

    const neverSite = applySitePolicyToSettings(
      { ...normalized, sitePolicies: { 'arxiv.org': 'never' } },
      'arxiv.org',
    );
    expect(neverSite.readingHooks.enabled).toBe(false);
    expect(neverSite.readingHooks.enableUserscriptBridge).toBe(false);
  });
});
