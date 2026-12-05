"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getDb, newId } from "@/lib/db";
import { ensureKbV1Seeded } from "@/lib/knowledge/kb-v1-seed";
import { ensureCashewKbSeeded } from "@/lib/knowledge/cashew-kb-seed";
import { ensureLinuxZlLsKbSeeded } from "@/lib/knowledge/linux-zl-ls-seed";
import { hasActiveUserAiConfig, loadUserAiConfig, subscribeUserAiConfig } from "@/lib/ai/user-config";
import {
  DEFAULT_RESEARCH_CONFIG,
  executeContinuousResearchCycle,
  loadCustomResearchTopics,
  loadResearchConfig,
  loadResearchLogs,
  saveCustomResearchTopics,
  saveResearchConfig,
  type ContinuousResearchConfig,
  type ResearchCycleOutcome,
  type ResearchRunLog,
  type ResearchTopic,
} from "@/lib/ai/continuous-research";
import type { ResearchCategory } from "@/lib/knowledge/auto-memory";

interface ContinuousAiContextValue {
  loaded: boolean;
  hasCloudKey: boolean;
  config: ContinuousResearchConfig;
  customTopics: ResearchTopic[];
  logs: ResearchRunLog[];
  runningNow: boolean;
  activeTopicTitle: string | null;
  lastNotice: string | null;
  updateConfig: (patch: Partial<ContinuousResearchConfig>) => Promise<void>;
  runOneCycleNow: (topicId?: string) => Promise<ResearchCycleOutcome | null>;
  addCustomTopic: (input: { title: string; category: ResearchCategory; prompt?: string }) => Promise<ResearchTopic | null>;
  removeCustomTopic: (topicId: string) => Promise<void>;
  refreshState: () => Promise<void>;
}

const ContinuousAiContext = createContext<ContinuousAiContextValue | null>(null);

export function ContinuousAiProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [hasCloudKey, setHasCloudKey] = useState(false);
  const [config, setConfig] = useState<ContinuousResearchConfig>(DEFAULT_RESEARCH_CONFIG);
  const [customTopics, setCustomTopics] = useState<ResearchTopic[]>([]);
  const [logs, setLogs] = useState<ResearchRunLog[]>([]);
  const [runningNow, setRunningNow] = useState(false);
  const [activeTopicTitle, setActiveTopicTitle] = useState<string | null>(null);
  const [lastNotice, setLastNotice] = useState<string | null>(null);

  const busyRef = useRef(false);
  const configRef = useRef(config);
  configRef.current = config;

  const refreshState = useCallback(async () => {
    if (typeof indexedDB === "undefined") return;
    try {
      const db = getDb();
      await ensureKbV1Seeded(db).catch(() => undefined);
      await ensureCashewKbSeeded(db).catch(() => undefined);
      await ensureLinuxZlLsKbSeeded(db).catch(() => undefined);
      const [cfg, topics, runLogs] = await Promise.all([
        loadResearchConfig(db),
        loadCustomResearchTopics(db),
        loadResearchLogs(db),
      ]);
      setConfig(cfg);
      setCustomTopics(topics);
      setLogs(runLogs);
      setHasCloudKey(hasActiveUserAiConfig(loadUserAiConfig()));
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshState();
    const unsub = subscribeUserAiConfig(() => {
      setHasCloudKey(hasActiveUserAiConfig(loadUserAiConfig()));
    });
    return () => unsub();
  }, [refreshState]);

  const updateConfig = useCallback(async (patch: Partial<ContinuousResearchConfig>) => {
    const db = getDb();
    const next = await saveResearchConfig(db, patch);
    setConfig(next);
  }, []);

  const runCycleInternal = useCallback(
    async (opts: { forceManual?: boolean; topicId?: string }): Promise<ResearchCycleOutcome | null> => {
      if (busyRef.current || typeof indexedDB === "undefined") return null;
      busyRef.current = true;
      setRunningNow(true);
      setActiveTopicTitle(opts.topicId ? "Đang nghiên cứu chủ đề đã chọn…" : "Đang tìm kiếm tài liệu & tổng hợp tri thức…");
      try {
        const db = getDb();
        const outcome = await executeContinuousResearchCycle(db, opts);
        setConfig(outcome.config);
        const nextLogs = await loadResearchLogs(db);
        setLogs(nextLogs);
        if (outcome.log) {
          setLastNotice(
            outcome.log.ok
              ? `✓ Đã nghiên cứu & ghi nhớ "${outcome.log.topicTitle}" (+${outcome.log.chunksSaved} đoạn tri thức${
                  outcome.log.sourcesCount > 0 ? `, ${outcome.log.sourcesCount} nguồn web` : ""
                }).`
              : `⚠ ${outcome.log.topicTitle}: ${outcome.log.summary}`,
          );
        } else if (outcome.skippedReason && opts.forceManual) {
          setLastNotice(outcome.skippedReason);
        }
        return outcome;
      } catch (err) {
        if (opts.forceManual) {
          setLastNotice(`⚠ Lỗi chu kỳ nghiên cứu: ${err instanceof Error ? err.message : "Không xác định."}`);
        }
        return null;
      } finally {
        busyRef.current = false;
        setRunningNow(false);
        setActiveTopicTitle(null);
      }
    },
    [],
  );

  const runOneCycleNow = useCallback(
    (topicId?: string) => runCycleInternal({ forceManual: true, topicId }),
    [runCycleInternal],
  );

  const addCustomTopic = useCallback(
    async (input: { title: string; category: ResearchCategory; prompt?: string }): Promise<ResearchTopic | null> => {
      const title = input.title.trim();
      if (!title) return null;
      const db = getDb();
      const existing = await loadCustomResearchTopics(db);
      const topic: ResearchTopic = {
        id: `custom-${newId().slice(0, 8)}`,
        title,
        category: input.category,
        prompt:
          input.prompt?.trim() ||
          `Nghiên cứu chuyên sâu, tìm tài liệu chính thống và tổng hợp công thức/nguyên lý ứng dụng cho chủ đề: "${title}" trong bối cảnh kỹ thuật máy tách màu và nhà máy chế biến hạt điều Hợp Phát.`,
        custom: true,
        createdAt: new Date().toISOString(),
      };
      const next = [topic, ...existing].slice(0, 40);
      await saveCustomResearchTopics(db, next);
      setCustomTopics(next);
      return topic;
    },
    [],
  );

  const removeCustomTopic = useCallback(async (topicId: string) => {
    const db = getDb();
    const existing = await loadCustomResearchTopics(db);
    const next = existing.filter((t) => t.id !== topicId);
    await saveCustomResearchTopics(db, next);
    setCustomTopics(next);
  }, []);

  // Continuous background scheduler: checks every 60s when app is visible + online + Cloud AI key active
  useEffect(() => {
    if (!loaded || !hasCloudKey || !config.enabled) return;

    const maybeRun = () => {
      if (busyRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;

      const cur = configRef.current;
      if (!cur.enabled) return;
      const intervalMs = Math.max(5, cur.intervalMinutes) * 60_000;
      const lastTs = cur.lastRunAt ? new Date(cur.lastRunAt).getTime() : 0;
      const elapsed = Date.now() - lastTs;
      if (lastTs === 0 || elapsed >= intervalMs) {
        void runCycleInternal({ forceManual: false });
      }
    };

    // Delay initial warm-up check by 15s so first paint & navigation remain instantaneous
    const warmupTimer = window.setTimeout(maybeRun, 15_000);
    const heartbeat = window.setInterval(maybeRun, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") maybeRun();
    };
    const onOnline = () => maybeRun();

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(warmupTimer);
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [loaded, hasCloudKey, config.enabled, config.intervalMinutes, runCycleInternal]);

  const value = useMemo<ContinuousAiContextValue>(
    () => ({
      loaded,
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
      refreshState,
    }),
    [
      loaded,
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
      refreshState,
    ],
  );

  return <ContinuousAiContext.Provider value={value}>{children}</ContinuousAiContext.Provider>;
}

export function useContinuousAi(): ContinuousAiContextValue {
  const ctx = useContext(ContinuousAiContext);
  if (!ctx) {
    throw new Error("useContinuousAi phải được gọi bên trong ContinuousAiProvider.");
  }
  return ctx;
}
