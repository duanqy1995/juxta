import { useMemo, useState } from 'react';
import { SectionCard } from '@/entrypoints/options/OptionPrimitives';
import { getUiLocale } from '@/lib/i18n';
import {
  createEmptyBucket,
  formatCompactTokens,
  formatLocalDateKey,
} from '@/lib/translation/usage';
import {
  USAGE_SCENE_IDS,
  type UsageBucket,
  type UsageMetrics,
  type UsageSceneId,
} from '@/types';

interface Props {
  usage: UsageMetrics | null;
  onRefresh: () => void;
  onReset: () => void;
}

const SCENE_LABELS: Record<UsageSceneId, { zh: string; en: string }> = {
  webpage: { zh: '网页双语阅读', en: 'Webpage Bilingual' },
  subtitle: { zh: '视频双语字幕', en: 'Video Subtitles' },
  pdf: { zh: '双语 PDF 阅读', en: 'Bilingual PDF' },
  explain: { zh: '划词翻译 & 解释', en: 'Selection & Explain' },
  image: { zh: '论文图表读图', en: 'Figure Explain' },
  hook: { zh: '论文阅读 Hook', en: 'Reading Hooks' },
};

function formatUsd(usd: number): string {
  const v = Math.max(0, Number(usd) || 0);
  if (v === 0) return '$0.00';
  if (v < 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}

function buildRecentDays(daily: Record<string, UsageBucket> | undefined, count = 14) {
  const map = daily ?? {};
  const keys = Object.keys(map)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort();
  const todayKey = formatLocalDateKey();
  const latestKey = keys.length > 0 && keys[keys.length - 1] > todayKey ? keys[keys.length - 1] : todayKey;
  const [y, m, d] = latestKey.split('-').map(Number);
  const anchor = new Date(y, (m || 1) - 1, d || 1);

  const out: Array<{
    dateKey: string;
    shortLabel: string;
    uncachedIn: number;
    cachedIn: number;
    out: number;
    total: number;
    req: number;
    localHits: number;
    cost: number;
  }> = [];

  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - i);
    const key = formatLocalDateKey(dt);
    const bucket = map[key] ?? createEmptyBucket();
    const cachedIn = Math.min(bucket.in, Math.max(0, bucket.cachedIn));
    const uncachedIn = Math.max(0, bucket.in - cachedIn);
    const outTok = Math.max(0, bucket.out);
    out.push({
      dateKey: key,
      shortLabel: `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')}`,
      uncachedIn,
      cachedIn,
      out: outTok,
      total: uncachedIn + cachedIn + outTok,
      req: bucket.req,
      localHits: bucket.localHits,
      cost: bucket.cost,
    });
  }
  return out;
}

export default function UsageAnalyticsCard({ usage, onRefresh, onReset }: Props) {
  const isZh = getUiLocale() === 'zh-CN';
  const [confirmReset, setConfirmReset] = useState(false);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const promptTokens = Math.max(0, usage?.promptTokens ?? 0);
  const cachedPromptTokens = Math.min(promptTokens, Math.max(0, usage?.cachedPromptTokens ?? 0));
  const uncachedPromptTokens = Math.max(0, promptTokens - cachedPromptTokens);
  const completionTokens = Math.max(0, usage?.completionTokens ?? 0);
  const totalTokens = Math.max(promptTokens + completionTokens, usage?.totalTokens ?? 0);
  const requests = Math.max(0, usage?.requests ?? 0);
  const cacheHits = Math.max(0, usage?.cacheHits ?? 0);
  const estimatedCostUsd = Math.max(0, usage?.estimatedCostUsd ?? 0);
  const estimatedRequests = Math.max(0, usage?.estimatedRequests ?? 0);

  const apiCacheRate = promptTokens > 0 ? (cachedPromptTokens / promptTokens) * 100 : 0;
  const uncachedPct = totalTokens > 0 ? (uncachedPromptTokens / totalTokens) * 100 : 0;
  const cachedPct = totalTokens > 0 ? (cachedPromptTokens / totalTokens) * 100 : 0;
  const outputPct = totalTokens > 0 ? (completionTokens / totalTokens) * 100 : 0;

  const days = useMemo(() => buildRecentDays(usage?.daily, 14), [usage?.daily]);
  const maxDayTokens = useMemo(
    () => Math.max(100, ...days.map((d) => d.total)),
    [days],
  );

  const activeDay = useMemo(() => {
    if (hoveredDate) {
      const matched = days.find((d) => d.dateKey === hoveredDate);
      if (matched) return matched;
    }
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].total > 0 || days[i].localHits > 0 || days[i].req > 0) return days[i];
    }
    return days[days.length - 1];
  }, [days, hoveredDate]);

  const sceneRows = useMemo(() => {
    const byScene = usage?.byScene ?? {};
    return USAGE_SCENE_IDS.map((id) => {
      const b = byScene[id] ?? createEmptyBucket();
      const cachedIn = Math.min(b.in, Math.max(0, b.cachedIn));
      const uncachedIn = Math.max(0, b.in - cachedIn);
      const total = uncachedIn + cachedIn + b.out;
      return {
        id,
        label: isZh ? SCENE_LABELS[id].zh : SCENE_LABELS[id].en,
        uncachedIn,
        cachedIn,
        out: b.out,
        total,
        req: b.req,
        localHits: b.localHits,
      };
    }).filter((r) => r.total > 0 || r.localHits > 0 || r.req > 0);
  }, [usage?.byScene, isZh]);

  const maxSceneTokens = useMemo(
    () => Math.max(1, ...sceneRows.map((r) => r.total)),
    [sceneRows],
  );

  const modelRows = useMemo(() => {
    const byModel = usage?.byModel ?? {};
    return Object.values(byModel)
      .map((m) => {
        const cachedIn = Math.min(m.in, Math.max(0, m.cachedIn));
        const uncachedIn = Math.max(0, m.in - cachedIn);
        const total = uncachedIn + cachedIn + m.out;
        const cacheRate = m.in > 0 ? Math.round((cachedIn / m.in) * 100) : 0;
        return {
          label: m.label,
          uncachedIn,
          cachedIn,
          out: m.out,
          total,
          req: m.req,
          cost: m.cost,
          cacheRate,
          updatedAt: m.updatedAt,
        };
      })
      .filter((m) => m.total > 0 || m.req > 0)
      .sort((a, b) => b.total - a.total || b.updatedAt - a.updatedAt)
      .slice(0, 8);
  }, [usage?.byModel]);

  const maxModelTokens = useMemo(
    () => Math.max(1, ...modelRows.map((m) => m.total)),
    [modelRows],
  );

  return (
    <SectionCard
      title={isZh ? '8. 本地 Token 与缓存统计' : '8. Local Token & Cache Analytics'}
      description={
        isZh
          ? '纯本机轻量增量汇总（按请求去重，仅保留近 30 天聚合计数，不记录任何原文或网址）。清晰拆解新输入（Uncached Input）、API Prompt Cache 命中（Cached Input）、输出（Output）与本地译文缓存命中。'
          : 'Lightweight local incremental counters (deduplicated per request, bounded to 30 days, zero text or URL logs). Breaks down Uncached Input, API Prompt Cache hits, Output tokens, and local cache hits.'
      }
      badge={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50"
          >
            {isZh ? '刷新' : 'Refresh'}
          </button>
          {confirmReset ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onReset();
                }}
                className="cursor-pointer rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
              >
                {isZh ? '确认清零' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="cursor-pointer rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50"
              >
                {isZh ? '取消' : 'Cancel'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 transition hover:border-red-200 hover:text-red-600"
            >
              {isZh ? '清零统计' : 'Reset'}
            </button>
          )}
        </div>
      }
    >
      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {isZh ? '累计总 Token' : 'Total Tokens'}
          </div>
          <div className="mt-1 text-lg font-bold tracking-tight text-slate-900 tabular-nums">
            {formatCompactTokens(totalTokens)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {totalTokens.toLocaleString()} · {requests}{' '}
            {isZh ? '次请求' : 'reqs'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {isZh ? '输入 Token（新 + 缓存）' : 'Input (New + Cached)'}
          </div>
          <div className="mt-1 text-lg font-bold tracking-tight text-blue-700 tabular-nums">
            {formatCompactTokens(promptTokens)}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 tabular-nums">
            <span>
              {isZh ? '新' : 'New'} {formatCompactTokens(uncachedPromptTokens)}
            </span>
            <span className="text-emerald-700">
              {isZh ? '缓存' : 'Cache'} {formatCompactTokens(cachedPromptTokens)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {isZh ? '输出 Token（Output）' : 'Output Tokens'}
          </div>
          <div className="mt-1 text-lg font-bold tracking-tight text-indigo-700 tabular-nums">
            {formatCompactTokens(completionTokens)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {isZh
              ? `占总量 ${outputPct.toFixed(1)}%`
              : `${outputPct.toFixed(1)}% of total`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            {isZh ? '缓存效率 & 预估花费' : 'Cache Rate & Est. Cost'}
          </div>
          <div className="mt-1 text-lg font-bold tracking-tight text-emerald-700 tabular-nums">
            {apiCacheRate.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {isZh
              ? `本地命中 ${cacheHits} 段 · ${formatUsd(estimatedCostUsd)}`
              : `${cacheHits} local hits · ${formatUsd(estimatedCostUsd)}`}
          </div>
        </div>
      </div>

      {/* Stacked Token Composition Bar */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800">
            {isZh ? 'Token 构成比例（Input / API Cache / Output）' : 'Token Composition'}
          </span>
          {estimatedRequests > 0 && (
            <span className="text-[11px] text-slate-400">
              {isZh
                ? `注：含 ${estimatedRequests} 次未返回 usage 接口的本地估算`
                : `Includes ${estimatedRequests} locally estimated request(s)`}
            </span>
          )}
        </div>

        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          {totalTokens > 0 ? (
            <>
              {uncachedPct > 0 && (
                <div
                  style={{ width: `${uncachedPct}%` }}
                  className="bg-blue-500 transition-all"
                  title={`Uncached Input: ${uncachedPromptTokens.toLocaleString()}`}
                />
              )}
              {cachedPct > 0 && (
                <div
                  style={{ width: `${cachedPct}%` }}
                  className="bg-emerald-500 transition-all"
                  title={`Cached Input: ${cachedPromptTokens.toLocaleString()}`}
                />
              )}
              {outputPct > 0 && (
                <div
                  style={{ width: `${outputPct}%` }}
                  className="bg-indigo-500 transition-all"
                  title={`Output: ${completionTokens.toLocaleString()}`}
                />
              )}
            </>
          ) : (
            <div className="w-full bg-slate-100" />
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-600 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-blue-500" />
            {isZh ? '新输入 Input' : 'Uncached Input'}:{' '}
            <strong className="text-slate-800">{uncachedPromptTokens.toLocaleString()}</strong> (
            {uncachedPct.toFixed(1)}%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {isZh ? 'API 缓存命中 Cache' : 'API Cache Hit'}:{' '}
            <strong className="text-emerald-700">{cachedPromptTokens.toLocaleString()}</strong> (
            {cachedPct.toFixed(1)}%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-indigo-500" />
            {isZh ? '模型输出 Output' : 'Output'}:{' '}
            <strong className="text-indigo-700">{completionTokens.toLocaleString()}</strong> (
            {outputPct.toFixed(1)}%)
          </span>
        </div>
      </div>

      {/* 14-Day SVG Stacked Bar Chart */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            {isZh ? '近 14 天每日 Token 增量趋势' : '14-Day Daily Token Trend'}
          </span>
          {activeDay && (
            <span className="rounded-md bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200/80">
              {activeDay.dateKey} · {formatCompactTokens(activeDay.total)} tok (
              {isZh ? '新' : 'In'} {formatCompactTokens(activeDay.uncachedIn)} /{' '}
              {isZh ? '缓' : 'Cache'} {formatCompactTokens(activeDay.cachedIn)} /{' '}
              {isZh ? '出' : 'Out'} {formatCompactTokens(activeDay.out)}) · {activeDay.req}{' '}
              {isZh ? '次' : 'reqs'}
              {activeDay.localHits > 0
                ? isZh
                  ? ` · 本地命中 ${activeDay.localHits} 段`
                  : ` · ${activeDay.localHits} local hits`
                : ''}
            </span>
          )}
        </div>

        <svg
          viewBox="0 0 640 168"
          className="h-42 w-full select-none overflow-visible"
          role="img"
          aria-label={isZh ? '近 14 天每日 Token 趋势图' : '14-day daily token usage chart'}
          onMouseLeave={() => setHoveredDate(null)}
        >
          {/* Y-axis horizontal dashed gridlines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = 136 - ratio * 116;
            const val = Math.round(maxDayTokens * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={44}
                  y1={y}
                  x2={632}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={38}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill="#94a3b8"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {val === 0 && ratio > 0 ? '' : formatCompactTokens(val)}
                </text>
              </g>
            );
          })}

          {/* 14 stacked daily bars */}
          {days.map((day, idx) => {
            const slotW = (632 - 48) / days.length;
            const slotX = 48 + idx * slotW;
            const barW = Math.min(24, slotW * 0.6);
            const barX = slotX + (slotW - barW) / 2;
            const chartH = 116;
            const baseY = 136;

            const hUncached = (day.uncachedIn / maxDayTokens) * chartH;
            const hCached = (day.cachedIn / maxDayTokens) * chartH;
            const hOut = (day.out / maxDayTokens) * chartH;

            const yUncached = baseY - hUncached;
            const yCached = yUncached - hCached;
            const yOut = yCached - hOut;
            const isHovered = activeDay?.dateKey === day.dateKey;

            return (
              <g
                key={day.dateKey}
                onMouseEnter={() => setHoveredDate(day.dateKey)}
                className="cursor-pointer"
              >
                {isHovered && (
                  <rect
                    x={slotX + 2}
                    y={14}
                    width={slotW - 4}
                    height={126}
                    rx={6}
                    fill="#f1f5f9"
                  />
                )}
                {day.total === 0 && day.localHits > 0 && (
                  <rect
                    x={barX}
                    y={baseY - 3}
                    width={barW}
                    height={3}
                    rx={1.5}
                    fill="#94a3b8"
                  />
                )}
                {hUncached > 0 && (
                  <rect
                    x={barX}
                    y={yUncached}
                    width={barW}
                    height={Math.max(1.5, hUncached)}
                    fill="#3b82f6"
                  />
                )}
                {hCached > 0 && (
                  <rect
                    x={barX}
                    y={yCached}
                    width={barW}
                    height={Math.max(1.5, hCached)}
                    fill="#10b981"
                  />
                )}
                {hOut > 0 && (
                  <rect
                    x={barX}
                    y={yOut}
                    width={barW}
                    height={Math.max(1.5, hOut)}
                    fill="#6366f1"
                  />
                )}
                <rect
                  x={slotX}
                  y={12}
                  width={slotW}
                  height={146}
                  fill="transparent"
                />
                <text
                  x={slotX + slotW / 2}
                  y={154}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={isHovered ? '600' : '400'}
                  fill={isHovered ? '#0f172a' : '#64748b'}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {day.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Scene & Model Breakdown */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="mb-2.5 text-xs font-semibold text-slate-800">
            {isZh ? '按场景消耗分布' : 'Usage by Scene'}
          </div>
          {sceneRows.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              {isZh ? '暂无场景统计记录' : 'No scene usage recorded yet'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {sceneRows.map((row) => {
                const wUncached = (row.uncachedIn / maxSceneTokens) * 100;
                const wCached = (row.cachedIn / maxSceneTokens) * 100;
                const wOut = (row.out / maxSceneTokens) * 100;
                return (
                  <div key={row.id} className="text-xs">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700">{row.label}</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatCompactTokens(row.total)} tok
                        {row.localHits > 0
                          ? isZh
                            ? ` · 命中 ${row.localHits} 段`
                            : ` · ${row.localHits} hits`
                          : ''}
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      {wUncached > 0 && (
                        <div style={{ width: `${wUncached}%` }} className="bg-blue-500" />
                      )}
                      {wCached > 0 && (
                        <div style={{ width: `${wCached}%` }} className="bg-emerald-500" />
                      )}
                      {wOut > 0 && (
                        <div style={{ width: `${wOut}%` }} className="bg-indigo-500" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="mb-2.5 text-xs font-semibold text-slate-800">
            {isZh ? '按模型消耗分布' : 'Usage by Model'}
          </div>
          {modelRows.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              {isZh
                ? '暂无大模型 Token 记录（免费引擎不消耗 Token）'
                : 'No LLM token usage yet (free engines use 0 tokens)'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {modelRows.map((m) => {
                const wUncached = (m.uncachedIn / maxModelTokens) * 100;
                const wCached = (m.cachedIn / maxModelTokens) * 100;
                const wOut = (m.out / maxModelTokens) * 100;
                return (
                  <div key={m.label} className="text-xs">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span
                        className="truncate font-mono text-[11px] font-medium text-slate-700"
                        title={m.label}
                      >
                        {m.label}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                        {formatCompactTokens(m.total)}
                        {m.cacheRate > 0 ? ` (${m.cacheRate}% cache)` : ''} · {formatUsd(m.cost)}
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      {wUncached > 0 && (
                        <div style={{ width: `${wUncached}%` }} className="bg-blue-500" />
                      )}
                      {wCached > 0 && (
                        <div style={{ width: `${wCached}%` }} className="bg-emerald-500" />
                      )}
                      {wOut > 0 && (
                        <div style={{ width: `${wOut}%` }} className="bg-indigo-500" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  );
}
