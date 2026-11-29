"use client";

import { useState } from "react";
import machinesSeed from "@/data/machines.json";
import { APP_VERSION, getDb } from "@/lib/db";
import { knowledgeStats } from "@/lib/knowledge/store";
import { runHopphatAgent } from "@/lib/ai/hopphat-agent";
import {
  buildInitialCalibrationRound,
  getAllCalibrationModels,
  recalibrateFromFeedback,
} from "@/lib/calibration-advisor";
import { checkForAppUpdate, isNativeAndroid } from "@/lib/app-updater";

interface DiagnosticItem {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  durationMs: number;
}

export function AppWatchdogPanel() {
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<DiagnosticItem[]>([]);
  const [ranAt, setRanAt] = useState<string | null>(null);
  const [copiedDigest, setCopiedDigest] = useState(false);

  async function runFullDiagnostics() {
    setRunning(true);
    setCopiedDigest(false);
    const results: DiagnosticItem[] = [];

    // 1. IndexedDB & Knowledge Store Health
    {
      const t0 = performance.now();
      try {
        const db = getDb();
        const [passports, recipes, reports, interactions, kStats] = await Promise.all([
          db.passports.count(),
          db.recipes.count(),
          db.fieldReports.count(),
          db.aiInteractions.count(),
          knowledgeStats(db),
        ]);
        results.push({
          id: "indexeddb",
          label: "Cơ sở dữ liệu ngoại tuyến (IndexedDB + Kho tri thức)",
          ok: true,
          detail: `${passports} Passport · ${recipes} Recipe · ${reports} Biên bản · ${kStats.total} đoạn tri thức (${kStats.machines} model) · ${interactions} lượt AI.`,
          durationMs: Math.max(1, Math.round(performance.now() - t0)),
        });
      } catch (err) {
        results.push({
          id: "indexeddb",
          label: "Cơ sở dữ liệu ngoại tuyến",
          ok: false,
          detail: err instanceof Error ? err.message : "Lỗi đọc IndexedDB",
          durationMs: Math.max(1, Math.round(performance.now() - t0)),
        });
      }
    }

    // 2. Machine Catalog + 30-Model Iterative Calibration Engine
    {
      const t0 = performance.now();
      const models = getAllCalibrationModels();
      const r1 = buildInitialCalibrationRound({
        modelCode: "P-LQL5",
        material: "Nhân điều trắng W240",
        targetDefect: "Sâu chấm, vỏ lụa",
      });
      const r2 = recalibrateFromFeedback(r1, {
        symptoms: ["defect_escape"],
        defectEscapePct: 3.2,
      });
      const ok = models.length >= 30 && machinesSeed.cashewCatalog.length >= 23 && r2.changes.length > 0;
      results.push({
        id: "calibration",
        label: "Bộ máy Hiệu chuẩn đủ 30 model & Suy luận vòng lặp",
        ok,
        detail: `${models.length} model sẵn sàng · Test P-LQL5 Vòng 1 → Vòng 2 sinh ${r2.changes.length} thông số điều chỉnh Δ chính xác.`,
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
      });
    }

    // 3. Hopphat AI Agent Speed & Accuracy Self-Test
    {
      const t0 = performance.now();
      const qSpec = runHopphatAgent({ question: "Thông số kỹ thuật máy CS-AP3/S?" });
      const qErr = runHopphatAgent({ question: "Biến tần báo lỗi Err04 xử lý sao?" });
      const qVnc = runHopphatAgent({ question: "Tính mật khẩu VNC 6010-0784-1291-0301" });
      const ok =
        qSpec.answer.includes("140–160") &&
        qErr.answer.includes("Err04") &&
        qVnc.answer.includes("0411");
      results.push({
        id: "ai-agent",
        label: "Hopphat AI Agent (Tốc độ & Độ chính xác nội bộ)",
        ok,
        detail: `3/3 bài test (CS-AP3/S · Err04 · VNC 0411) ${ok ? "CHÍNH XÁC" : "CẦN KIỂM TRA"} · trung bình ${Math.max(1, Math.round((performance.now() - t0) / 3))} ms/câu.`,
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
      });
    }

    // 4. Auto-Updater Readiness Check
    {
      const t0 = performance.now();
      const upd = await checkForAppUpdate({ recordTimestamp: false });
      const ok = upd.status === "up_to_date" || upd.status === "update_available" || upd.status === "offline";
      results.push({
        id: "auto-update",
        label: "Hệ thống Cập nhật tự động (Android APK & Web PWA)",
        ok,
        detail: `${upd.platform.toUpperCase()} v${upd.currentVersion} · Trạng thái: ${upd.message}`,
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
      });
    }

    setChecks(results);
    setRanAt(new Date().toLocaleString("vi-VN"));
    setRunning(false);
  }

  async function copyAntigravityDigest() {
    const db = getDb();
    const recent = await db.aiInteractions.orderBy("createdAt").reverse().limit(5).toArray().catch(() => []);
    const kStats = await knowledgeStats(db).catch(() => null);
    const lines = [
      `# Gói chẩn đoán nâng cấp Hopphat TechOps Pro (gửi Antigravity)`,
      `- Phiên bản: v${APP_VERSION} (${isNativeAndroid() ? "Android APK" : "Web PWA"})`,
      `- Thời điểm kiểm tra: ${ranAt ?? new Date().toLocaleString("vi-VN")}`,
      `- Kho tri thức tự học: ${kStats?.total ?? 0} đoạn (${kStats?.machines ?? 0} model)`,
      "",
      "## Kết quả Watchdog:",
      ...(checks.length > 0
        ? checks.map((c) => `- [${c.ok ? "PASS" : "WARN"}] ${c.label}: ${c.detail} (${c.durationMs} ms)`)
        : ["- Chưa chạy bài test Watchdog."]),
      "",
      "## 5 câu hỏi gần nhất trên thiết bị (phục vụ cải tiến AI Agent):",
      ...(recent.length > 0
        ? recent.map((r) => `- (${r.machineCode ?? "Chung"} · ${r.model}) ${r.question}`)
        : ["- Chưa có lịch sử hỏi đáp."]),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 2500);
    } catch {
      setCopiedDigest(false);
    }
  }

  const passCount = checks.filter((c) => c.ok).length;

  return (
    <section
      id="app-watchdog-section"
      aria-labelledby="app-watchdog-heading"
      className="hp-panel p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="app-watchdog-heading" className="text-lg font-bold">
            Giám sát sức khoẻ &amp; Gói chẩn đoán nâng cấp (Antigravity Watchdog)
          </h2>
          <p className="mt-0.5 text-xs text-[var(--hp-muted)]">
            Tự chạy thử toàn bộ chức năng lõi ngay trên máy và xuất báo cáo chuẩn để Antigravity theo dõi, nâng cấp app nhanh và chính xác.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            id="btn-run-app-watchdog"
            disabled={running}
            onClick={runFullDiagnostics}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#0b4ea2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#083b7c] disabled:opacity-60"
          >
            {running ? "Đang chạy thử..." : "Chạy kiểm tra toàn bộ chức năng"}
          </button>
          <button
            type="button"
            id="btn-copy-antigravity-digest"
            onClick={copyAntigravityDigest}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3.5 py-2 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
          >
            {copiedDigest ? "✓ Đã chép gói chẩn đoán" : "Xuất báo cáo gửi Antigravity"}
          </button>
        </div>
      </div>

      {checks.length > 0 ? (
        <div id="watchdog-results-list" className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--hp-muted)]">
            <span className="font-bold text-emerald-700 dark:text-emerald-300">
              Kết quả: {passCount}/{checks.length} hạng mục đạt chuẩn
            </span>
            <span>Lúc {ranAt}</span>
          </div>
          <ul className="space-y-2">
            {checks.map((c) => (
              <li
                key={c.id}
                className={`flex flex-col gap-1 rounded-xl border p-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                  c.ok
                    ? "border-emerald-500/35 bg-emerald-500/8"
                    : "border-amber-500/45 bg-amber-500/10"
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-[var(--hp-ink)]">
                    {c.ok ? "✓ " : "▲ "}
                    {c.label}
                  </div>
                  <div className="text-[var(--hp-ink-secondary)]">{c.detail}</div>
                </div>
                <span className="hp-mono shrink-0 font-semibold text-[var(--hp-muted)]">{c.durationMs} ms</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
