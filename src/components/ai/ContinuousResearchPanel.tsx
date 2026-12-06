"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import {
  BUILT_IN_RESEARCH_CURRICULUM,
  type ContinuousResearchConfig,
} from "@/lib/ai/continuous-research";
import {
  deleteMemoryChunk,
  getAiMemoryStats,
  type ResearchCategory,
} from "@/lib/knowledge/auto-memory";
import { useContinuousAi } from "@/components/providers/ContinuousAiProvider";

const CATEGORY_LABELS: Record<ResearchCategory, string> = {
  "tai-lieu-may": "Tài liệu máy",
  "hoc-thuat": "Học thuật",
  "suy-luan-tinh-toan": "Suy luận & Tính toán",
};

const INTERVAL_OPTIONS: readonly ContinuousResearchConfig["intervalMinutes"][] = [5, 15, 30, 60];

function fmtTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("vi-VN") : "Chưa chạy";
}

export function ContinuousResearchPanel() {
  const {
    hasCloudKey,
    config,
    customTopics,
    logs,
    runningNow,
    activeTopicTitle,
    lastNotice,
    updateConfig,
    runOneCycleNow,
    addCustomTopic,
    removeCustomTopic,
  } = useContinuousAi();

  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<ResearchCategory>("hoc-thuat");
  const [topicFilter, setTopicFilter] = useState<"all" | ResearchCategory>("all");
  const [expandedMemoryId, setExpandedMemoryId] = useState<string | null>(null);
  const [memorySearch, setMemorySearch] = useState("");

  const memoryStats = useLiveQuery(async () => {
    const db = getDb();
    return getAiMemoryStats(db, 40);
  }, []);

  const memories = memoryStats?.recent ?? [];
  const totalMemories = memoryStats?.total ?? 0;
  const researchedTopicIds = new Set(memoryStats?.researchedTopicIds ?? []);

  const allTopics = [...customTopics, ...BUILT_IN_RESEARCH_CURRICULUM];
  const filteredTopics =
    topicFilter === "all" ? allTopics : allTopics.filter((t) => t.category === topicFilter);

  const filteredMemories = memories.filter((m) => {
    const q = memorySearch.trim().toLowerCase();
    if (!q) return true;
    return m.title.toLowerCase().includes(q) || m.content.toLowerCase().includes(q);
  });

  async function handleAddTopic(e: React.FormEvent, runImmediately: boolean) {
    e.preventDefault();
    const created = await addCustomTopic({ title: newTitle, category: newCategory });
    if (!created) return;
    setNewTitle("");
    if (runImmediately) {
      await runOneCycleNow(created.id);
    }
  }

  return (
    <section
      id="continuous-ai-research-panel"
      aria-labelledby="continuous-ai-heading"
      className="hp-panel p-4 sm:p-5 space-y-5"
    >
      {/* Header + Master Switch */}
      <div className="flex flex-col gap-3 border-b border-[var(--hp-border)] pb-4 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1">
          <div className="hp-kicker">API AI hoạt động liên tục · Tự học &amp; Ghi nhớ</div>
          <h2 id="continuous-ai-heading" className="text-base font-bold sm:text-lg">
            Trung tâm Nghiên cứu Tài liệu, Học thuật &amp; Suy luận Tự động
          </h2>
          <p className="max-w-3xl text-xs leading-relaxed text-[var(--hp-muted)]">
            Khai thác toàn lực API AI đã gắn (Web Search Grounding + Suy luận sâu) để tự động tìm tài liệu máy,
            nghiên cứu học thuật (quang phổ RGB/NIR, khí động học van, chuẩn AFI, X-Ray, EMC) và chưng cất vào bộ nhớ
            offline IndexedDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-toggle-continuous-ai"
            role="switch"
            aria-checked={config.enabled}
            onClick={() => void updateConfig({ enabled: !config.enabled })}
            className="hp-btn-ghost !min-h-[44px] gap-2.5 px-3.5 text-xs"
          >
            <span>Chạy nền liên tục</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                config.enabled ? "bg-emerald-600" : "bg-[var(--hp-border-strong)]"
              }`}
            >
              <span
                className={`hp-keep-white inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  config.enabled ? "translate-x-[18px]" : "translate-x-0.5"
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            id="btn-run-research-now"
            disabled={runningNow}
            onClick={() => void runOneCycleNow()}
            className="hp-btn-primary !min-h-[44px] px-4 text-xs disabled:opacity-60"
          >
            {runningNow ? "Đang nghiên cứu…" : "Nghiên cứu ngay 1 chủ đề"}
          </button>
        </div>
      </div>

      {/* Live Status & Quota Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="hp-subpanel p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">
            Trạng thái API
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs font-bold">
            <span
              className={`h-2 w-2 rounded-full ${
                runningNow
                  ? "animate-pulse bg-[var(--hp-blue)]"
                  : hasCloudKey && config.enabled
                    ? "bg-emerald-500"
                    : "bg-amber-500"
              }`}
            />
            <span>
              {runningNow
                ? "Đang nghiên cứu"
                : hasCloudKey
                  ? config.enabled
                    ? "Đang hoạt động nền"
                    : "Đang tạm dừng"
                  : "Chế độ nội bộ (chưa Key)"}
            </span>
          </div>
        </div>

        <div className="hp-subpanel p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">
            Hạn mức hôm nay
          </div>
          <div className="hp-num mt-1 text-base font-bold text-[var(--hp-ink)]">
            {config.dailyCountUsed} / {config.dailyLimit} phiên
          </div>
        </div>

        <div className="hp-subpanel p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">
            Đã phủ giáo trình
          </div>
          <div className="hp-num mt-1 text-base font-bold text-[var(--hp-blue)]">
            {researchedTopicIds.size} / {allTopics.length} chủ đề
          </div>
        </div>

        <div className="hp-subpanel p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">
            Bộ nhớ AI đã lưu
          </div>
          <div className="hp-num mt-1 text-base font-bold text-emerald-700">
            {totalMemories} đoạn nhớ
          </div>
        </div>
      </div>

      {!hasCloudKey ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <strong>Chưa gắn API Key AI Cloud:</strong> Bạn vẫn bấm &ldquo;Nghiên cứu ngay&rdquo; để lập chỉ mục dữ liệu xưởng nội bộ, hoặc mở{" "}
          <Link href="/ai-copilot?tab=vision" className="inline-flex min-h-[44px] items-center font-bold text-[#0056b3] underline underline-offset-2">
            AI Kỹ sư → Vision &amp; API
          </Link>{" "}
          để gắn khóa Gemini / Vertex AI / OpenAI / Claude / DeepSeek / Ollama cho AI tự tra cứu web, đọc học thuật và suy luận liên tục.
        </div>
      ) : null}

      {runningNow && activeTopicTitle ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--hp-blue)]"
        >
          ⏳ {activeTopicTitle}
        </div>
      ) : null}

      {lastNotice ? (
        <div
          id="continuous-ai-notice"
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-900"
        >
          {lastNotice}
        </div>
      ) : null}

      {/* Controls: Interval, Daily Limit, Capabilities */}
      <div className="hp-subpanel p-3.5 space-y-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <span className="hp-kicker block">Chu kỳ tự động chạy nền</span>
            <div className="hp-segment" role="radiogroup" aria-label="Chu kỳ nghiên cứu AI">
              {INTERVAL_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  role="radio"
                  aria-checked={config.intervalMinutes === mins}
                  onClick={() => void updateConfig({ intervalMinutes: mins })}
                  className="hp-segment-item !min-h-[44px] !px-3 text-xs"
                >
                  {mins} phút
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="research-daily-limit" className="hp-kicker block">
              Giới hạn tối đa/ngày (tiết kiệm hạn mức API)
            </label>
            <div className="flex items-center gap-2">
              <select
                id="research-daily-limit"
                value={config.dailyLimit}
                onChange={(e) => void updateConfig({ dailyLimit: Number(e.target.value) })}
                className="hp-input !min-h-[44px] !w-auto px-3 py-1.5 text-xs font-semibold"
              >
                {[4, 8, 12, 20, 30, 50].map((n) => (
                  <option key={n} value={n}>
                    {n} phiên / ngày
                  </option>
                ))}
              </select>
              <span className="hp-num text-[11px] text-[var(--hp-muted)]">
                Chạy gần nhất: {fmtTime(config.lastRunAt)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {(
            [
              { key: "webSearch", label: "Tra cứu Web trực tuyến" },
              { key: "deepReasoning", label: "Suy luận sâu & Công thức" },
              { key: "autoMemorize", label: "Tự ghi nhớ hỏi đáp AI" },
              { key: "includeDocs", label: "Nhóm Tài liệu máy" },
              { key: "includeAcademic", label: "Nhóm Học thuật" },
              { key: "includeCalcReasoning", label: "Nhóm Suy luận & Tính toán" },
            ] as const
          ).map((item) => {
            const active = Boolean(config[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() => void updateConfig({ [item.key]: !active })}
                className={`hp-chip !min-h-[44px] text-xs ${
                  active
                    ? "!border-[var(--hp-blue-border)] !bg-[var(--hp-blue-soft)] !text-[var(--hp-blue)]"
                    : "opacity-75"
                }`}
              >
                {active ? "✓ " : "+ "}
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Add Custom Research Topic */}
      <form
        onSubmit={(e) => void handleAddTopic(e, false)}
        className="hp-subpanel p-3.5 space-y-2.5"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <strong className="text-xs font-bold">
            Giao chủ đề tài liệu / học thuật mới cho AI tự tìm &amp; ghi nhớ
          </strong>
          <span className="text-[11px] text-[var(--hp-muted)]">
            Chủ đề bạn thêm luôn được ưu tiên nghiên cứu trước giáo trình mặc định.
          </span>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            aria-label="Phân nhóm chủ đề nghiên cứu"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as ResearchCategory)}
            className="hp-input !min-h-[44px] sm:!w-44 text-xs font-semibold"
          >
            <option value="tai-lieu-may">Tài liệu máy</option>
            <option value="hoc-thuat">Học thuật</option>
            <option value="suy-luan-tinh-toan">Suy luận &amp; Tính toán</option>
          </select>
          <input
            id="input-custom-research-topic"
            type="text"
            aria-label="Chủ đề nghiên cứu mới cho AI"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="VD: Phổ NIR phân biệt nhân điều dính vỏ lụa độ ẩm cao, hoặc thông số van Matrix…"
            className="hp-input !min-h-[44px] flex-1 text-xs"
          />
          <button
            type="submit"
            disabled={!newTitle.trim() || runningNow}
            className="hp-btn-ghost !min-h-[44px] shrink-0 px-3.5 text-xs disabled:opacity-50"
          >
            + Vào hàng đợi
          </button>
          <button
            type="button"
            disabled={!newTitle.trim() || runningNow}
            onClick={(e) => void handleAddTopic(e, true)}
            className="hp-btn-primary !min-h-[44px] shrink-0 px-3.5 text-xs disabled:opacity-50"
          >
            Tìm &amp; nhớ ngay
          </button>
        </div>
      </form>

      {/* Curriculum & Queue */}
      <div className="space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-bold">
            Hàng đợi Tài liệu &amp; Học thuật ({filteredTopics.length} chủ đề)
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "tai-lieu-may", label: "Tài liệu máy" },
                { id: "hoc-thuat", label: "Học thuật" },
                { id: "suy-luan-tinh-toan", label: "Suy luận & Tính toán" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTopicFilter(f.id)}
                className={`hp-chip !min-h-[44px] !px-3 text-xs ${
                  topicFilter === f.id
                    ? "!border-[var(--hp-blue-border)] !bg-[var(--hp-blue-soft)] !text-[var(--hp-blue)]"
                    : ""
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid max-h-[340px] grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2">
          {filteredTopics.map((topic) => {
            const done = researchedTopicIds.has(topic.id);
            return (
              <div
                key={topic.id}
                className="hp-subpanel flex items-start justify-between gap-2.5 p-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[var(--hp-blue-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--hp-blue)]">
                      {CATEGORY_LABELS[topic.category]}
                    </span>
                    {topic.custom ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        Kỹ sư giao
                      </span>
                    ) : null}
                    {done ? (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        ✓ Đã ghi nhớ
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs font-semibold leading-snug text-[var(--hp-ink)]">
                    {topic.title}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={runningNow}
                    onClick={() => void runOneCycleNow(topic.id)}
                    className="hp-btn-ghost !min-h-[44px] !px-3 text-xs disabled:opacity-50"
                  >
                    {done ? "Cập nhật" : "Chạy"}
                  </button>
                  {topic.custom ? (
                    <button
                      type="button"
                      aria-label={`Xoá chủ đề ${topic.title}`}
                      onClick={() => void removeCustomTopic(topic.id)}
                      className="hp-btn-ghost !min-h-[44px] !min-w-[44px] !px-2 text-xs text-red-600"
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stored AI Memory Browser + Recent Activity Log */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* AI Long-Term Memory Cards */}
        <div className="hp-subpanel p-3.5 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
              Bộ nhớ AI đã ghi nhận ({filteredMemories.length}
              {totalMemories > memories.length ? ` / ${totalMemories}` : ""})
            </h3>
            <input
              type="search"
              aria-label="Lọc trong bộ nhớ AI"
              value={memorySearch}
              onChange={(e) => setMemorySearch(e.target.value)}
              placeholder="Lọc trong bộ nhớ AI…"
              className="hp-input !min-h-[44px] sm:!w-48 px-3 py-1.5 text-xs"
            />
          </div>

          {filteredMemories.length === 0 ? (
            <p className="text-xs text-[var(--hp-muted)]">
              Chưa có mục ghi nhớ tự động nào. Bấm &ldquo;Nghiên cứu ngay 1 chủ đề&rdquo; hoặc hỏi AI Cloud để AI tự động tích luỹ kiến thức vào đây.
            </p>
          ) : (
            <ul className="max-h-[280px] space-y-2 overflow-y-auto pr-1">
              {filteredMemories.map((m) => {
                const expanded = expandedMemoryId === m.id;
                return (
                  <li key={m.id} className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedMemoryId(expanded ? null : m.id)}
                        className="min-h-[44px] min-w-0 flex-1 text-left text-xs font-bold text-[var(--hp-ink)] hover:text-[var(--hp-blue)]"
                      >
                        {m.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMemoryChunk(getDb(), m.id)}
                        aria-label={`Xoá ghi nhớ ${m.title}`}
                        className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        Xoá
                      </button>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-[var(--hp-ink-secondary)] whitespace-pre-wrap">
                      {expanded ? m.content : `${m.content.slice(0, 170).replace(/\s+/g, " ")}${m.content.length > 170 ? "…" : ""}`}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--hp-muted)]">
                      <span className="hp-num">{fmtTime(m.updatedAt)}</span>
                      {m.sourceUrl ? (
                        <a
                          href={m.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-[var(--hp-blue)] hover:underline"
                        >
                          Nguồn tham khảo ↗
                        </a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Continuous Run Log */}
        <div className="hp-subpanel p-3.5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
            Nhật ký phiên nghiên cứu gần đây ({logs.length})
          </h3>
          {logs.length === 0 ? (
            <p className="text-xs text-[var(--hp-muted)]">
              Chưa có phiên nghiên cứu nào được ghi nhận. Khi bật &ldquo;Chạy nền liên tục&rdquo; kèm API Key AI, ứng dụng sẽ tự định kỳ tra cứu &amp; ghi nhật ký tại đây.
            </p>
          ) : (
            <ul className="max-h-[280px] space-y-2 overflow-y-auto pr-1">
              {logs.map((lg) => (
                <li
                  key={lg.id}
                  className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--hp-ink)] truncate">
                      {lg.ok ? "✓" : "⚠"} {lg.topicTitle}
                    </span>
                    <span className="hp-mono shrink-0 text-[10px] text-[var(--hp-muted)]">
                      {lg.latencyMs} ms
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[var(--hp-ink-secondary)]">{lg.summary}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-[var(--hp-muted)]">
                    <span className="hp-num">{fmtTime(lg.at)}</span>
                    <span>· {lg.model}</span>
                    <span>· +{lg.chunksSaved} đoạn</span>
                    {lg.sourcesCount > 0 ? <span>· {lg.sourcesCount} nguồn web</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
