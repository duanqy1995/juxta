export const DISPLAY_MODES = ['bilingual', 'replace'] as const;
export type DisplayMode = (typeof DISPLAY_MODES)[number];

export const TRANSLATION_THEMES = ['clean', 'weakening', 'border', 'subtle'] as const;
export type TranslationTheme = (typeof TRANSLATION_THEMES)[number];

export const TARGET_LANGUAGE_IDS = [
  'zh-CN',
  'zh-TW',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
  'pt-BR',
  'ru',
  'it',
  'ar',
] as const;
export type TargetLanguage = (typeof TARGET_LANGUAGE_IDS)[number];

export const FLOATING_BUTTON_MODE_IDS = ['auto', 'always', 'never'] as const;
export type FloatingButtonMode = (typeof FLOATING_BUTTON_MODE_IDS)[number];

export const SELECTION_TRIGGER_MODE_IDS = ['icon', 'direct'] as const;
export type SelectionTriggerMode = (typeof SELECTION_TRIGGER_MODE_IDS)[number];

export const HOVER_TRIGGER_KEYS = ['Alt', 'Shift', 'Control', 'off'] as const;
export type HoverTriggerKey = (typeof HOVER_TRIGGER_KEYS)[number];

export const TEXT_ACTION_MODES = ['translate', 'explain'] as const;
export type TextActionMode = (typeof TEXT_ACTION_MODES)[number];

export const IMAGE_ACTION_MODES = ['summary', 'translate'] as const;
export type ImageActionMode = (typeof IMAGE_ACTION_MODES)[number];

export const HOOK_EXTRACTOR_MODES = ['section', 'table', 'outline', 'text'] as const;
export type HookExtractorMode = (typeof HOOK_EXTRACTOR_MODES)[number];

export const FREE_ENGINE_IDS = ['microsoft', 'google', 'chrome'] as const;
export type FreeEngineId = (typeof FREE_ENGINE_IDS)[number];

export const TRANSLATION_MODE_IDS = ['auto', 'free'] as const;
export type TranslationMode = (typeof TRANSLATION_MODE_IDS)[number];

export const PROVIDER_API_FORMATS = ['openai', 'anthropic', 'gemini'] as const;
export type ProviderApiFormat = (typeof PROVIDER_API_FORMATS)[number];

export const PROVIDER_AUTH_MODES = [
  'bearer',
  'api-key',
  'x-api-key',
  'custom-header',
  'none',
] as const;
export type ProviderAuthMode = (typeof PROVIDER_AUTH_MODES)[number];

export const SITE_POLICIES = ['auto', 'always', 'never'] as const;
export type SitePolicy = (typeof SITE_POLICIES)[number];

export const TRANSLATION_SCENES = ['webpage', 'subtitle', 'pdf'] as const;
export type TranslationScene = (typeof TRANSLATION_SCENES)[number];

export const ASR_PROVIDER_IDS = [
  'follow',
  'siliconflow',
  'openrouter',
  'groq',
  'gemini',
  'openai',
  'local',
  'custom',
] as const;
export type AsrProvider = (typeof ASR_PROVIDER_IDS)[number];

export const ASR_PROTOCOL_IDS = ['auto', 'transcriptions', 'chat-audio', 'gemini'] as const;
export type AsrProtocol = (typeof ASR_PROTOCOL_IDS)[number];

export const ASR_SOURCE_LANG_IDS = [
  'auto',
  'en',
  'zh',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
  'ru',
] as const;
export type AsrSourceLang = (typeof ASR_SOURCE_LANG_IDS)[number];

export interface AsrSettings {
  /** 'follow' automatically reuses a ready audio-capable LLM profile (OpenRouter / Gemini / OpenAI / SiliconFlow / Groq). */
  provider: AsrProvider;
  baseUrl: string;
  /** Plaintext only inside privileged contexts; scrubbed from chrome.storage.local & content scripts. */
  apiKey: string;
  hasApiKey?: boolean;
  model: string;
  protocol: AsrProtocol;
  authMode: ProviderAuthMode;
  sourceLang: AsrSourceLang;
}

export interface ProviderProfile {
  id: string;
  name: string;
  /** 接口协议格式，默认 openai */
  apiFormat?: ProviderApiFormat;
  baseUrl: string;
  /** 为 true 时原样请求 baseUrl，不自动拼接 /v1/chat/completions 等路径后缀 */
  exactEndpoint?: boolean;
  /** 仅扩展特权上下文持有明文；写入共享存储或下发网页前会被剥离为空串 */
  apiKey: string;
  /** 脱敏存储态布尔标记，供界面与引擎解析判断是否已绑定有效密钥 */
  hasApiKey?: boolean;
  model: string;
  /** 鉴权头格式：OpenAI 默认 bearer，Anthropic/Gemini 默认 x-api-key，本地模型可选 none */
  authMode?: ProviderAuthMode;
  /** authMode === 'custom-header' 时的自定义请求头名称 */
  authHeaderName?: string;
  /** 附加请求头（仅保存在受信存储，不下发普通网页 Content Script） */
  customHeaders?: Record<string, string>;
  /** 附加 JSON 请求体字段（例如 {"enable_thinking": false}） */
  extraBody?: Record<string, unknown>;
  /** 可选自定义成本（美元 / 百万 tokens） */
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
}

export interface ProviderModelOption {
  id: string;
  name?: string;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
}

export interface FetchModelsResult {
  ok: boolean;
  models: ProviderModelOption[];
  error?: string;
}

export interface TestConnectionResult {
  ok: boolean;
  latencyMs: number;
  reply?: string;
  error?: string;
}

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
  note?: string;
  enabled: boolean;
}

export const USAGE_SCENE_IDS = [
  'webpage',
  'subtitle',
  'pdf',
  'explain',
  'image',
  'hook',
] as const;
export type UsageSceneId = (typeof USAGE_SCENE_IDS)[number];

export interface UsageBucket {
  /** Total prompt / input tokens (uncached + cachedIn). */
  in: number;
  /** Subset of `in` served from API Prompt Cache (`0 <= cachedIn <= in`). */
  cachedIn: number;
  /** Output / completion tokens. */
  out: number;
  /** Upstream LLM API request count. */
  req: number;
  /** Local translation cache hit segments (0 network tokens consumed). */
  localHits: number;
  /** Estimated USD cost (incorporating Prompt Cache discount). */
  cost: number;
}

export interface UsageModelBucket extends UsageBucket {
  label: string;
  updatedAt: number;
}

export interface ReadingHookRule {
  id: string;
  name: string;
  enabled: boolean;
  /** URL wildcard pattern matched against `hostname + pathname`, e.g. `arxiv.org/html/*` or `*`. */
  urlPattern: string;
  /** CSS selector matching the target content container (e.g. `section.ltx_section`, `figure.ltx_table`). */
  selector: string;
  /** Optional CSS selector inside the container where the subtle pill anchors (e.g. `:scope > .ltx_title`). */
  anchorSelector?: string;
  /** How content is extracted from the matched container. */
  extractor: HookExtractorMode;
  /** Short pill label rendered on the page (e.g. `总结本节`, `解读表格`). */
  buttonLabel: string;
  /** Prompt template supporting `{{text}}`, `{{title}}`, `{{heading}}`, `{{caption}}`, `{{targetLang}}`. */
  promptTemplate: string;
  /** Marks built-in presets that can be restored cleanly. */
  builtIn?: boolean;
}

export interface ReadingHooksSettings {
  enabled: boolean;
  rules: ReadingHookRule[];
  /** Opt-in bridge allowing Tampermonkey/Userscripts to trigger Juxta UI via `juxta:run` event. */
  enableUserscriptBridge: boolean;
  /** Allowed hostnames for the userscript bridge (e.g. `['arxiv.org']`). */
  userscriptBridgeDomains: string[];
}

export interface SubtitleSettings {
  enabled: boolean;
  bilingual: boolean;
  fontSize: number;
  bgOpacity: number;
  useLlmSegmentation: boolean;
  positionX: number;
  positionY: number;
}

export interface UsageMetrics {
  /** Total input tokens (uncached + cachedPromptTokens). */
  promptTokens: number;
  /** Subset of `promptTokens` served from API Prompt Cache (`0 <= cachedPromptTokens <= promptTokens`). */
  cachedPromptTokens?: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  requests: number;
  /** Free-engine request count (0 LLM tokens consumed). */
  freeRequests?: number;
  /** Local translation cache hit segments (0 network requests needed). */
  cacheHits: number;
  estimated: boolean;
  /** Count of LLM requests whose token usage was estimated locally rather than returned by API. */
  estimatedRequests?: number;
  engineLabel?: string;
  isFreeEngine?: boolean;
  updatedAt?: number;
  /** Bounded incremental daily buckets (`YYYY-MM-DD`, most recent 30 days). */
  daily?: Record<string, UsageBucket>;
  /** Bounded incremental per-model buckets (top/recent 12 LLM models). */
  byModel?: Record<string, UsageModelBucket>;
  /** Fixed incremental per-scene buckets. */
  byScene?: Partial<Record<UsageSceneId, UsageBucket>>;
}

export interface UserSettings {
  activeProfileId: string;
  profiles: ProviderProfile[];
  targetLang: TargetLanguage;
  displayMode: DisplayMode;
  theme: TranslationTheme;
  floatingButtonMode: FloatingButtonMode;
  hiddenFloatingDomains: string[];
  enableSelectionTranslate: boolean;
  selectionTriggerMode: SelectionTriggerMode;
  enableHoverTranslate: boolean;
  hoverTriggerKey: HoverTriggerKey;
  /** 网页大图悬停出现「读图」入口（默认开启） */
  enableImageExplain: boolean;
  /** 读图专用视觉模型 Profile ID；空串表示自动选择已配置的视觉模型 */
  visionProfileId?: string;
  translationMode: TranslationMode;
  freeEngine: FreeEngineId;
  subtitle: SubtitleSettings;
  asr: AsrSettings;
  sitePolicies: Record<string, SitePolicy>;
  glossary: GlossaryEntry[];
  readingHooks: ReadingHooksSettings;
}

export interface TranslationContext {
  pageTitle?: string;
  preceding?: string;
}

export interface BatchItemInput {
  id: number;
  text: string;
}

export interface ItemUpdate {
  id: number;
  text: string;
  done: boolean;
}

export interface PageTranslationState {
  active: boolean;
  displayMode: DisplayMode;
  totalBlocks: number;
  translatedBlocks: number;
  translatingBlocks: number;
  errorCount: number;
  hostname?: string;
  pageIsTargetLang?: boolean;
  usage?: UsageMetrics;
  engineLabel?: string;
  sitePolicy?: SitePolicy;
}
