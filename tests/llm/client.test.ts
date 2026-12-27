import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchProviderModels,
  isVisionUnsupportedError,
  resolveDefaultTemperature,
  resolveEffectiveTemperature,
  streamChatCompletion,
} from '@/lib/llm/client';
import {
  assertSafeKeyTransport,
  buildAnthropicMessagesUrl,
  buildChatCompletionsUrl,
  buildGeminiGenerateUrl,
  buildProviderHeaders,
  parseHttpUrl,
} from '@/lib/llm/transport';
import {
  ThinkBlockFilter,
  parseSseChunk,
  protocolFor,
  stripThinkBlocks,
  type ChatMessage,
} from '@/lib/llm/protocols';
import type { ProviderProfile } from '@/types';

describe('endpoint builders & SSRF / cleartext guards', () => {
  it('appends /v1/chat/completions for bare origin URL', () => {
    expect(buildChatCompletionsUrl('https://api.deepseek.com')).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    );
    expect(buildChatCompletionsUrl('https://api.deepseek.com/')).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    );
  });

  it('appends /chat/completions for /v1, OpenRouter, and custom enterprise gateway paths', () => {
    expect(buildChatCompletionsUrl('https://openrouter.ai/api/v1')).toBe(
      'https://openrouter.ai/api/v1/chat/completions',
    );
    expect(buildChatCompletionsUrl('https://gateway.example.com/api/v1/proxy/')).toBe(
      'https://gateway.example.com/api/v1/proxy/chat/completions',
    );
  });

  it('preserves query strings such as Azure api-version and respects exactEndpoint', () => {
    expect(
      buildChatCompletionsUrl(
        'https://corp.openai.azure.com/openai/deployments/gpt4?api-version=2024-02-01',
      ),
    ).toBe(
      'https://corp.openai.azure.com/openai/deployments/gpt4/chat/completions?api-version=2024-02-01',
    );
    expect(buildChatCompletionsUrl('https://gateway.example.com/custom-infer', true)).toBe(
      'https://gateway.example.com/custom-infer',
    );
  });

  it('keeps full /chat/completions URL untouched', () => {
    expect(buildChatCompletionsUrl('https://api.deepseek.com/v1/chat/completions')).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    );
  });

  it('blocks empty, non-http(s), credentialed, and cloud-metadata / link-local SSRF URLs', () => {
    expect(() => parseHttpUrl('   ')).toThrow();
    expect(() => parseHttpUrl('not-a-url')).toThrow();
    expect(() => parseHttpUrl('file:///etc/passwd')).toThrow();
    expect(() => parseHttpUrl('javascript:alert(1)')).toThrow();
    expect(() => parseHttpUrl('https://user:pass@example.com/v1')).toThrow();
    expect(() => parseHttpUrl('http://169.254.169.254/latest/meta-data/')).toThrow();
    expect(() => parseHttpUrl('http://100.100.100.200/latest/meta-data/')).toThrow();
    expect(() => parseHttpUrl('http://metadata.google.internal/computeMetadata/v1/')).toThrow();
    expect(() => parseHttpUrl('http://metadata.google.internal./computeMetadata/v1/')).toThrow();
    expect(() => parseHttpUrl('http://metadata.goog./computeMetadata/v1/')).toThrow();
    expect(() => parseHttpUrl('http://metadata.tencentyun.com/latest/meta-data/')).toThrow();
    expect(() => parseHttpUrl('http://[fd00:ec2::254]/latest/')).toThrow();
    expect(() => parseHttpUrl('http://[fe80::1]/v1')).toThrow();
    expect(() => parseHttpUrl('http://[::ffff:169.254.169.254]/latest/meta-data/')).toThrow();
    expect(() => parseHttpUrl('http://[::ffff:100.100.100.200]/latest/meta-data/')).toThrow();
    expect(() => parseHttpUrl('http://[::169.254.169.254]/latest/meta-data/')).toThrow();
    expect(() => parseHttpUrl('http://[::100.100.100.200]/latest/meta-data/')).toThrow();
    expect(() => parseHttpUrl('http://[64:ff9b::169.254.169.254]/latest/meta-data/')).toThrow();
  });

  it('blocks sending API keys or credential-bearing custom headers over cleartext remote HTTP while allowing loopback HTTP', async () => {
    expect(() => assertSafeKeyTransport('http://gateway.example.com/v1/chat/completions', true)).toThrow();
    expect(() => assertSafeKeyTransport('http://gateway.example.com/v1/chat/completions', false)).not.toThrow();
    expect(() => assertSafeKeyTransport('http://localhost:11434/v1/chat/completions', true)).not.toThrow();
    expect(() => assertSafeKeyTransport('http://127.0.0.1:8080/v1/chat/completions', true)).not.toThrow();
    expect(() => assertSafeKeyTransport('https://gateway.example.com/v1/chat/completions', true)).not.toThrow();

    await expect(
      streamChatCompletion({
        profile: {
          id: 'cleartext-custom',
          name: 'Cleartext Custom',
          baseUrl: 'http://gateway.example.com/v1',
          apiKey: '',
          authMode: 'none',
          customHeaders: { Authorization: 'Bearer test-http-tok' },
          model: 'test-model',
        },
        messages: [{ role: 'user', content: 'hi' }],
        onDelta: () => {},
      }),
    ).rejects.toThrow();
  });
});

describe('multi-protocol URLs, headers & SSE parsers', () => {
  it('adds OpenRouter attribution headers and merges custom enterprise headers', () => {
    const headers = buildProviderHeaders(
      {
        id: 'or',
        name: 'OpenRouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: 'sk-or-test',
        model: 'deepseek/deepseek-v3.2',
        customHeaders: { 'X-Team-Id': 'research' },
      },
      'https://openrouter.ai/api/v1/chat/completions',
    );
    expect(headers.Authorization).toBe('Bearer sk-or-test');
    expect(headers['HTTP-Referer']).toContain('github.com');
    expect(headers['X-Title']).toBe('Juxta');
    expect(headers['X-Team-Id']).toBe('research');
  });

  it('gates anthropic-dangerous-direct-browser-access strictly to api.anthropic.com', () => {
    const official = buildProviderHeaders(
      {
        id: 'ant',
        name: 'Claude',
        apiFormat: 'anthropic',
        baseUrl: 'https://api.anthropic.com/v1',
        apiKey: 'sk-ant-test',
        model: 'claude-3-5-haiku-latest',
      },
      'https://api.anthropic.com/v1/messages',
    );
    expect(official['x-api-key']).toBe('sk-ant-test');
    expect(official['anthropic-dangerous-direct-browser-access']).toBe('true');

    const enterpriseProxy = buildProviderHeaders(
      {
        id: 'ant-gw',
        name: 'Internal Claude Proxy',
        apiFormat: 'anthropic',
        baseUrl: 'https://llm-proxy.corp.example/v1',
        apiKey: 'corp-tok',
        model: 'claude-sonnet',
      },
      'https://llm-proxy.corp.example/v1/messages',
    );
    expect(enterpriseProxy['x-api-key']).toBe('corp-tok');
    expect(enterpriseProxy['anthropic-dangerous-direct-browser-access']).toBeUndefined();
  });

  it('supports api-key, custom-header, and none auth modes', () => {
    const azureHeaders = buildProviderHeaders(
      {
        id: 'az',
        name: 'Azure',
        baseUrl: 'https://corp.openai.azure.com/openai/deployments/d',
        apiKey: 'az-key',
        model: 'gpt-4o-mini',
        authMode: 'api-key',
      },
      'https://corp.openai.azure.com/openai/deployments/d/chat/completions',
    );
    expect(azureHeaders['api-key']).toBe('az-key');
    expect(azureHeaders.Authorization).toBeUndefined();

    const customHeaders = buildProviderHeaders(
      {
        id: 'corp',
        name: 'Corp',
        baseUrl: 'https://ai.corp.example/v1',
        apiKey: 'tok-123',
        model: 'internal-llm',
        authMode: 'custom-header',
        authHeaderName: 'X-Corp-Token',
      },
      'https://ai.corp.example/v1/chat/completions',
    );
    expect(customHeaders['X-Corp-Token']).toBe('tok-123');

    const localHeaders = buildProviderHeaders(
      {
        id: 'ollama',
        name: 'Ollama',
        baseUrl: 'http://localhost:11434/v1',
        apiKey: '',
        model: 'qwen2.5:7b',
        authMode: 'none',
      },
      'http://localhost:11434/v1/chat/completions',
    );
    expect(localHeaders.Authorization).toBeUndefined();
  });

  it('builds Anthropic and Gemini endpoints and parses their SSE streams without forcing OpenAI max_tokens', () => {
    expect(buildAnthropicMessagesUrl('https://api.anthropic.com/v1')).toBe(
      'https://api.anthropic.com/v1/messages',
    );
    expect(
      buildGeminiGenerateUrl('https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-flash', true),
    ).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse',
    );

    const openaiAdapter = protocolFor({ apiFormat: 'openai' } as ProviderProfile);
    const body = openaiAdapter.buildBody(
      { id: 'o1', name: 'O1', baseUrl: 'https://api.openai.com/v1', apiKey: 'k', model: 'o3-mini' },
      [{ role: 'user', content: 'hi' }],
      { stream: true, temperature: 0.2 },
    );
    expect(body.max_tokens).toBeUndefined();

    const ant = parseSseChunk(
      protocolFor({ apiFormat: 'anthropic' } as ProviderProfile),
      [
        'event: message_start',
        'data: {"type":"message_start","message":{"usage":{"input_tokens":12}}}',
        'event: content_block_delta',
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"你好"}}',
        'event: message_delta',
        'data: {"type":"message_delta","usage":{"output_tokens":5}}',
        'event: message_stop',
        'data: {"type":"message_stop"}',
        '',
      ].join('\n'),
    );
    expect(ant.deltas).toEqual(['你好']);
    expect(ant.done).toBe(true);
    expect(ant.usage).toEqual({ promptTokens: 12, completionTokens: 5, totalTokens: 17 });

    const gem = parseSseChunk(
      protocolFor({ apiFormat: 'gemini' } as ProviderProfile),
      'data: {"candidates":[{"content":{"parts":[{"text":"世界"}]}}],"usageMetadata":{"promptTokenCount":8,"candidatesTokenCount":4,"totalTokenCount":12}}\n',
    );
    expect(gem.deltas).toEqual(['世界']);
    expect(gem.usage).toEqual({ promptTokens: 8, completionTokens: 4, totalTokens: 12 });
  });
});

describe('OpenAI SSE & ThinkBlockFilter', () => {
  const openaiAdapter = protocolFor({ apiFormat: 'openai' } as ProviderProfile);

  it('extracts streaming content deltas and preserves incomplete remainder', () => {
    const chunk = [
      ': keep-alive',
      'data: {"choices":[{"delta":{"reasoning_content":"thinking..."}}]}',
      'data: {"choices":[{"delta":{"content":"你好"}}]}',
      'data: {"choices":[{"delta":{"content":"，世界"}}]}',
      'data: {"choices":[{"delta":{"cont',
    ].join('\n');

    const res = parseSseChunk(openaiAdapter, chunk);
    expect(res.deltas).toEqual(['你好', '，世界']);
    expect(res.done).toBe(false);
    expect(res.remainder).toBe('data: {"choices":[{"delta":{"cont');
  });

  it('detects [DONE] marker with CRLF line endings', () => {
    const chunk = 'data: {"choices":[{"delta":{"content":"完成"}}]}\r\ndata: [DONE]\r\n';
    const res = parseSseChunk(openaiAdapter, chunk);
    expect(res.deltas).toEqual(['完成']);
    expect(res.done).toBe(true);
    expect(res.remainder).toBe('');
  });

  it('filters <think>...</think> blocks cleanly even when tags straddle streaming chunks', () => {
    const filter = new ThinkBlockFilter();
    const out = [
      filter.push('<thi'),
      filter.push('nk>先分析一下术语</th'),
      filter.push('ink>\n[[JX:1]]准确'),
      filter.push('译文[[/JX:1]]'),
      filter.flush(),
    ].join('');
    expect(out).toBe('[[JX:1]]准确译文[[/JX:1]]');
    expect(stripThinkBlocks('<think>hidden chain</think>\nVisible output')).toBe('Visible output');
  });
});

describe('streamChatCompletion retries', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retries automatically on HTTP 429 and succeeds on next attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'rate limited' } }), {
          status: 429,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: '[[JX:1]]你好[[/JX:1]]' } }] }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const chunks: string[] = [];
    await streamChatCompletion({
      profile: {
        id: 'p1',
        name: 'Test',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
      },
      messages: [{ role: 'user', content: 'hi' }],
      retryBaseDelayMs: 5,
      onDelta: (d) => chunks.push(d),
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(chunks).toEqual(['[[JX:1]]你好[[/JX:1]]']);
  });

  it('does not retry on HTTP 401 unauthorized', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      streamChatCompletion({
        profile: {
          id: 'p1',
          name: 'Test',
          baseUrl: 'https://api.deepseek.com/v1',
          apiKey: 'sk-bad',
          model: 'deepseek-chat',
        },
        messages: [{ role: 'user', content: 'hi' }],
        retryBaseDelayMs: 5,
        onDelta: () => {},
      }),
    ).rejects.toThrow(/HTTP 401/);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('allows local Ollama endpoints with empty API key and fetches OpenRouter models with pricing', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: '本地译文' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'deepseek/deepseek-v3.2',
                name: 'DeepSeek V3.2',
                pricing: { prompt: '0.00000027', completion: '0.0000011' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const chunks: string[] = [];
    await streamChatCompletion({
      profile: {
        id: 'ollama',
        name: 'Ollama',
        baseUrl: 'http://localhost:11434/v1',
        apiKey: '',
        model: 'qwen2.5:7b',
      },
      messages: [{ role: 'user', content: 'hi' }],
      onDelta: (d) => chunks.push(d),
    });
    expect(chunks).toEqual(['本地译文']);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'error', credentials: 'omit' });

    const modelsRes = await fetchProviderModels({
      id: 'or',
      name: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-test',
      model: 'deepseek/deepseek-v3.2',
    });
    expect(modelsRes.ok).toBe(true);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ redirect: 'error', credentials: 'omit' });
    expect(modelsRes.models[0]).toEqual({
      id: 'deepseek/deepseek-v3.2',
      name: 'DeepSeek V3.2',
      inputPricePerMillion: 0.27,
      outputPricePerMillion: 1.1,
    });
  });

  it('uses DeepSeek official translation temperature (1.3) while keeping other models conservative and respecting extraBody', async () => {
    const deepseekOfficial: ProviderProfile = {
      id: 'ds',
      name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-chat',
    };
    const deepseekOpenRouter: ProviderProfile = {
      id: 'or-ds',
      name: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-test',
      model: 'deepseek/deepseek-v3.2',
    };
    const deepseekReasoner: ProviderProfile = {
      id: 'ds-r1',
      name: 'DeepSeek R1',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-reasoner',
    };
    const claudeProfile: ProviderProfile = {
      id: 'claude',
      name: 'Claude',
      apiFormat: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      apiKey: 'sk-ant-test',
      model: 'claude-haiku-4-5',
    };
    const customTempProfile: ProviderProfile = {
      ...deepseekOfficial,
      extraBody: { temperature: 0.7 },
    };
    const geminiCustomTemp: ProviderProfile = {
      id: 'gem',
      name: 'Gemini',
      apiFormat: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'gem-test',
      model: 'gemini-2.5-flash',
      extraBody: { generationConfig: { temperature: 0.6 } },
    };

    expect(resolveDefaultTemperature(deepseekOfficial, 'translate')).toBe(1.3);
    expect(resolveDefaultTemperature(deepseekOfficial, 'explain')).toBe(1.3);
    expect(resolveDefaultTemperature(deepseekOpenRouter, 'translate')).toBe(1.3);
    expect(resolveDefaultTemperature(deepseekReasoner, 'translate')).toBe(0.2);
    expect(resolveDefaultTemperature(claudeProfile, 'translate')).toBe(0.2);
    expect(resolveDefaultTemperature(claudeProfile, 'explain')).toBe(0.3);
    expect(resolveEffectiveTemperature(customTempProfile, 'translate')).toBe(0.7);
    expect(resolveEffectiveTemperature(geminiCustomTemp, 'translate')).toBe(0.6);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: '译文A' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: '译文B' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await streamChatCompletion({
      profile: deepseekOfficial,
      messages: [{ role: 'user', content: 'Translate this.' }],
      onDelta: () => {},
    });
    await streamChatCompletion({
      profile: customTempProfile,
      messages: [{ role: 'user', content: 'Translate this.' }],
      onDelta: () => {},
    });

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(firstBody.temperature).toBe(1.3);
    expect(secondBody.temperature).toBe(0.7);

    const gemBody = protocolFor(geminiCustomTemp).buildBody(
      geminiCustomTemp,
      [{ role: 'user', content: 'hi' }],
      { stream: true, temperature: 0.2 },
    );
    expect((gemBody.generationConfig as Record<string, unknown>).temperature).toBe(0.6);
  });

  it('serializes multimodal image messages across OpenAI, Anthropic, and Gemini and avoids retrying vision 400 errors', async () => {
    const multimodalMessages: ChatMessage[] = [
      { role: 'system', content: 'Analyze diagram.' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Summarize Figure 1.' },
          { type: 'image', mimeType: 'image/jpeg', data: 'QUJDRA==' },
        ],
      },
    ];

    const openaiProfile: ProviderProfile = {
      id: 'oa',
      name: 'OpenAI',
      apiFormat: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
    };
    const anthropicProfile: ProviderProfile = {
      id: 'ant',
      name: 'Claude',
      apiFormat: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      apiKey: 'sk-ant-test',
      model: 'claude-sonnet-4-20250514',
    };
    const geminiProfile: ProviderProfile = {
      id: 'gem',
      name: 'Gemini',
      apiFormat: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'gem-key',
      model: 'gemini-2.5-flash',
    };

    const oaBody = protocolFor(openaiProfile).buildBody(openaiProfile, multimodalMessages, {
      stream: true,
      temperature: 0.3,
    });
    expect(oaBody.messages).toEqual([
      { role: 'system', content: 'Analyze diagram.' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Summarize Figure 1.' },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,QUJDRA==' } },
        ],
      },
    ]);

    const antBody = protocolFor(anthropicProfile).buildBody(anthropicProfile, multimodalMessages, {
      stream: true,
      temperature: 0.3,
    });
    expect(antBody.system).toBe('Analyze diagram.');
    expect(antBody.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Summarize Figure 1.' },
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJDRA==' },
          },
        ],
      },
    ]);

    const gemBody = protocolFor(geminiProfile).buildBody(geminiProfile, multimodalMessages, {
      stream: true,
      temperature: 0.3,
    });
    expect(gemBody.systemInstruction).toEqual({ parts: [{ text: 'Analyze diagram.' }] });
    expect(gemBody.contents).toEqual([
      {
        role: 'user',
        parts: [
          { text: 'Summarize Figure 1.' },
          { inlineData: { mimeType: 'image/jpeg', data: 'QUJDRA==' } },
        ],
      },
    ]);

    // Verify usage estimation handles multimodal messages and vision-unsupported 400 is not retried
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: '图解完成' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'unknown variant `image_url`, unsupported' } }),
          {
            status: 400,
            headers: { 'content-type': 'application/json' },
          },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    let capturedTokens = 0;
    await streamChatCompletion({
      profile: openaiProfile,
      messages: multimodalMessages,
      onDelta: () => {},
      onUsage: (u) => {
        capturedTokens = u.promptTokens;
      },
    });
    expect(capturedTokens).toBeGreaterThanOrEqual(600);

    let caughtErr: unknown;
    try {
      await streamChatCompletion({
        profile: openaiProfile,
        messages: multimodalMessages,
        onDelta: () => {},
      });
    } catch (err) {
      caughtErr = err;
    }
    expect(isVisionUnsupportedError(caughtErr)).toBe(true);
    // Must not retry the vision-unsupported 400 as a sampling-param error
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('parses cached prompt tokens across OpenAI, DeepSeek, Anthropic, and Gemini without double-counting and falls back if stream_options is rejected', async () => {
    const oa = parseSseChunk(
      protocolFor({ apiFormat: 'openai' } as ProviderProfile),
      'data: {"choices":[{"delta":{"content":"ok"}}],"usage":{"prompt_tokens":1000,"completion_tokens":200,"total_tokens":1200,"prompt_tokens_details":{"cached_tokens":750}}}\n',
    );
    expect(oa.usage).toEqual({
      promptTokens: 1000,
      cachedPromptTokens: 750,
      completionTokens: 200,
      totalTokens: 1200,
    });

    const ds = parseSseChunk(
      protocolFor({ apiFormat: 'openai' } as ProviderProfile),
      'data: {"choices":[],"usage":{"prompt_tokens":600,"completion_tokens":150,"prompt_cache_hit_tokens":512,"prompt_cache_miss_tokens":88}}\n',
    );
    expect(ds.usage).toEqual({
      promptTokens: 600,
      cachedPromptTokens: 512,
      completionTokens: 150,
      totalTokens: 750,
    });

    const ant = parseSseChunk(
      protocolFor({ apiFormat: 'anthropic' } as ProviderProfile),
      [
        'data: {"type":"message_start","message":{"usage":{"input_tokens":100,"cache_creation_input_tokens":50,"cache_read_input_tokens":850,"output_tokens":1}}}',
        'data: {"type":"message_delta","usage":{"output_tokens":120}}',
        'data: {"type":"message_stop"}',
        '',
      ].join('\n'),
    );
    expect(ant.usage).toEqual({
      promptTokens: 1000,
      cachedPromptTokens: 850,
      completionTokens: 120,
      totalTokens: 1120,
    });

    // Multi-chunk Gemini SSE repeats cumulative usageMetadata on every chunk — must replace, not sum!
    const gem = parseSseChunk(
      protocolFor({ apiFormat: 'gemini' } as ProviderProfile),
      [
        'data: {"candidates":[{"content":{"parts":[{"text":"A"}]}}],"usageMetadata":{"promptTokenCount":500,"cachedContentTokenCount":400,"candidatesTokenCount":10,"totalTokenCount":510}}',
        'data: {"candidates":[{"content":{"parts":[{"text":"B"}]}}],"usageMetadata":{"promptTokenCount":500,"cachedContentTokenCount":400,"candidatesTokenCount":28,"totalTokenCount":528}}',
        '',
      ].join('\n'),
    );
    expect(gem.usage).toEqual({
      promptTokens: 500,
      cachedPromptTokens: 400,
      completionTokens: 28,
      totalTokens: 528,
    });

    // Custom gateway rejecting `stream_options` retries once without `stream_options`
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'Extra inputs are not permitted: stream_options' } }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '重试成功' } }],
            usage: { prompt_tokens: 40, completion_tokens: 10, total_tokens: 50 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    let out = '';
    await streamChatCompletion({
      profile: {
        id: 'gw',
        name: 'StrictGW',
        baseUrl: 'https://gw.example.com/v1',
        apiKey: 'sk-gw',
        model: 'custom-model',
      },
      messages: [{ role: 'user', content: 'hello' }],
      onDelta: (d) => {
        out += d;
      },
    });
    expect(out).toBe('重试成功');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstPayload = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    const secondPayload = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(firstPayload.stream_options).toEqual({ include_usage: true });
    expect(secondPayload.stream_options).toBeUndefined();
  });
});
