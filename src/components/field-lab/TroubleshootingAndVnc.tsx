"use client";

import { useState } from "react";
import troubleshootingSeed from "@/data/troubleshooting-tree.json";
import { INVERTER_FAULTS_INOVANCE, findInverterFault } from "@/data";
import type { TroubleshootingTree } from "@/types/contracts";
import { computeVncAdvancedPassword } from "@/lib/calibration-engine";

export function TroubleshootingWizardPanel() {
  const trees = troubleshootingSeed.trees as unknown as TroubleshootingTree[];
  const [selectedTreeId, setSelectedTreeId] = useState<string>(trees[0]!.id);
  const [trail, setTrail] = useState<string[]>([trees[0]!.rootNodeId]);
  const [errQuery, setErrQuery] = useState("Err04");

  const activeTree = trees.find((t) => t.id === selectedTreeId) ?? trees[0]!;
  const currentNodeId = trail[trail.length - 1] ?? activeTree.rootNodeId;
  const currentNode = activeTree.nodes[currentNodeId] ?? activeTree.nodes[activeTree.rootNodeId]!;

  function selectTree(tree: TroubleshootingTree) {
    setSelectedTreeId(tree.id);
    setTrail([tree.rootNodeId]);
  }

  const matchedFault = findInverterFault(errQuery);

  return (
    <section aria-labelledby="troubleshooting-heading" className="hp-panel p-4 sm:p-5 space-y-4">
      <div>
        <h2 id="troubleshooting-heading" className="text-xl font-bold">
          Cây chẩn đoán sự cố tương tác (6 Lỗi kinh điển + X-Ray &amp; LZB)
        </h2>
        <p className="text-sm text-[var(--hp-muted)]">
          Chọn hiện tượng hư hỏng và bấm trả lời từng bước kiểm tra để khoanh vùng đúng linh kiện.
        </p>
      </div>

      {/* Tree Selector Chips */}
      <div className="flex flex-wrap gap-2">
        {trees.map((tree) => (
          <button
            key={tree.id}
            type="button"
            onClick={() => selectTree(tree)}
            className={`hp-touch rounded-md border px-3 py-1.5 text-left text-xs font-bold ${
              tree.id === activeTree.id
                ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            {tree.title}
          </button>
        ))}
      </div>

      {/* Active Branching Card */}
      <div className="hp-subpanel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--hp-muted)]">
          <span>Hiện tượng: <strong className="text-[var(--hp-ink)]">{activeTree.symptom}</strong></span>
          <span className="hp-num font-bold">Bước kiểm tra #{trail.length}</span>
        </div>

        <h3 className="text-lg font-bold">{currentNode.prompt}</h3>
        <p className="text-sm text-[var(--hp-ink-secondary)]">{currentNode.checkDetail}</p>

        {currentNode.isLeaf ? (
          <div
            className={`rounded-md border-2 p-3.5 text-sm font-semibold ${
              currentNode.severity === "danger"
                ? "border-[#ef4444] bg-[#ef4444]/10 text-[#991b1b] dark:text-[#fca5a5]"
                : "border-[#10b981] bg-[#10b981]/10 text-[#047857] dark:text-[#34d399]"
            }`}
          >
            <strong className="block text-xs uppercase mb-1">✓ Hướng xử lý dứt điểm:</strong>
            <p>{currentNode.resolution}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
            {(currentNode.options ?? []).map((opt) => (
              <button
                key={opt.nextNodeId}
                type="button"
                onClick={() => setTrail((prev) => [...prev, opt.nextNodeId])}
                className="hp-touch rounded-md border border-[#0b4ea2] bg-[var(--hp-panel)] px-3.5 py-2.5 text-left text-sm font-bold hover:bg-[#0b4ea2] hover:text-white"
              >
                → {opt.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2 pt-2 border-t border-[var(--hp-border)]">
          <button
            type="button"
            disabled={trail.length <= 1}
            onClick={() => setTrail((prev) => prev.slice(0, -1))}
            className="hp-touch rounded-md border border-[var(--hp-border-strong)] px-3 py-1.5 text-xs font-bold disabled:opacity-40"
          >
            ← Quay lại bước trước
          </button>
          <button
            type="button"
            onClick={() => setTrail([activeTree.rootNodeId])}
            className="hp-touch rounded-md border border-[var(--hp-border-strong)] px-3 py-1.5 text-xs font-bold"
          >
            Làm lại cây này
          </button>
        </div>
      </div>

      {/* Quick Inovance Err02-Err14 Lookup */}
      <div className="hp-subpanel p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="quick-err-select" className="text-sm font-bold">
            Tra nhanh bảng mã biến tần Inovance (Err02–Err14):
          </label>
          <select
            id="quick-err-select"
            value={errQuery}
            onChange={(e) => setErrQuery(e.target.value)}
            className="hp-touch hp-mono rounded-md border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm font-bold"
          >
            {INVERTER_FAULTS_INOVANCE.map((f) => (
              <option key={f.code} value={f.code}>
                {f.code} — {f.name.slice(0, 36)}
              </option>
            ))}
          </select>
        </div>
        {matchedFault ? (
          <div className="rounded border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 text-xs space-y-1">
            <p className="text-sm font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
              {matchedFault.code}: {matchedFault.name}
            </p>
            {matchedFault.causes.length > 0 ? (
              <p><strong>Nguyên nhân:</strong> {matchedFault.causes.join("; ")}</p>
            ) : null}
            <p><strong>Kiểm tra:</strong> {matchedFault.checks.join("; ")}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function VncPasswordHelperPanel() {
  const [rawCode, setRawCode] = useState("6010-0784-1291-0301");
  const calc = computeVncAdvancedPassword(rawCode);

  return (
    <section
      id="vnc-password-helper-section"
      aria-labelledby="vnc-helper-heading"
      className="hp-panel p-4 sm:p-5 space-y-4"
    >
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="vnc-helper-heading" className="text-lg font-bold">
            Máy tính Mật khẩu nâng cao &amp; Hướng dẫn VNC (&ldquo;Htrợ từ xa&rdquo;)
          </h2>
          <span className="rounded bg-[#ef4444]/15 px-2 py-0.5 text-xs font-bold text-[#b91c1c] dark:text-[#fca5a5]">
            Bảo mật Kỹ sư / Admin
          </span>
        </div>
        <p className="mt-1 text-sm text-[var(--hp-muted)]">
          Nhập dãy mã trên màn hình HMI để tính tức thì mật khẩu kỹ thuật nâng cao và 4 số cuối VNC.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <label htmlFor="input-vnc-helper" className="block text-sm font-bold">
            Mã thiết bị hiển thị trên HMI:
          </label>
          <input
            id="input-vnc-helper"
            type="text"
            value={rawCode}
            onChange={(e) => setRawCode(e.target.value)}
            placeholder="6010-0784-1291-0301"
            className="hp-touch hp-mono w-full rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-base font-bold"
          />

          {calc.valid ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-md border-2 border-[#0b4ea2] bg-[#0b4ea2]/10 p-3">
                <span className="block text-xs font-bold text-[var(--hp-muted)]">Mật khẩu nâng cao:</span>
                <strong id="out-vnc-advanced" className="hp-mono mt-1 block text-2xl font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                  {calc.advancedPassword}
                </strong>
              </div>
              <div className="rounded-md border border-[#10b981] bg-[#10b981]/10 p-3">
                <span className="block text-xs font-bold text-[var(--hp-muted)]">4 số cuối VNC:</span>
                <strong id="out-vnc-last4" className="hp-mono mt-1 block text-2xl font-bold text-[#047857] dark:text-[#34d399]">
                  {calc.rawLast4}
                </strong>
              </div>
            </div>
          ) : (
            <p className="rounded border border-[#ef4444] bg-[#ef4444]/10 p-2.5 text-xs font-semibold text-[#b91c1c]">
              {calc.error}
            </p>
          )}
        </div>

        <div className="hp-subpanel p-3.5 space-y-2 text-sm">
          <strong className="block text-sm font-bold">Quy trình 4 bước mở kết nối VNC &amp; Dải IP nội bộ:</strong>
          <ol className="list-decimal pl-5 space-y-1 text-xs text-[var(--hp-ink-secondary)]">
            <li>Nhấn nút <code className="hp-mono font-bold">Htrợ từ xa</code> trên màn hình chính HMI Windows.</li>
            <li>Chuyển công tắc điều khiển mạng sang <code className="hp-mono font-bold">LAN Ctrl On</code>.</li>
            <li>Vào <code className="hp-mono font-bold">Net PARM</code> kiểm tra kết nối mạng / điểm phát Wi-Fi điện thoại.</li>
            <li>Đọc 4 số cuối hiển thị trên màn hình (hoặc trên HMI Linux vào icon <code className="hp-mono font-bold">i → ĐK từ xa</code>: IP <code className="hp-mono font-bold">192.168.1.100</code>, mật khẩu <code className="hp-mono font-bold">0000</code>).</li>
          </ol>
        </div>
      </div>
    </section>
  );
}
