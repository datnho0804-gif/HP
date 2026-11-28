"use client";

import { useState } from "react";
import electricalData from "@/data/electrical-nodes.json";
import type { ElectricalNode } from "@/types/contracts";

const CATEGORY_COLORS: Record<ElectricalNode["category"], { fill: string; stroke: string }> = {
  power: { fill: "#1e3a8a", stroke: "#60a5fa" },
  drive: { fill: "#065f46", stroke: "#34d399" },
  control: { fill: "#312e81", stroke: "#818cf8" },
  camera: { fill: "#78350f", stroke: "#fbbf24" },
  pneumatic: { fill: "#7f1d1d", stroke: "#f87171" },
};

export function ElectricalSchematicSvg() {
  const nodes = electricalData.nodes as ElectricalNode[];
  const [selectedId, setSelectedId] = useState<string>("SMPS");
  const [zoomPct, setZoomPct] = useState<100 | 125>(100);

  const selectedNode = nodes.find((n) => n.id === selectedId) ?? nodes[0]!;

  return (
    <section
      id="electrical-schematic-section"
      aria-labelledby="schematic-heading"
      className="hp-panel p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="schematic-heading" className="text-xl font-bold">
            Sơ đồ khối Tủ điện &amp; Bo mạch (Chạm vào từng khối để đo kiểm)
          </h2>
          <p className="text-sm text-[var(--hp-muted)]">
            Tài liệu kỹ thuật nội bộ Hợp Phát — sơ đồ nguồn SMPS, Camera TDB64-02A và Driver 64 kênh.
          </p>
        </div>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setZoomPct(100)}
            className={`hp-touch rounded border px-3 py-1 text-xs font-bold ${
              zoomPct === 100 ? "border-[#0b4ea2] bg-[#0b4ea2] text-white" : "border-[var(--hp-border)]"
            }`}
          >
            100%
          </button>
          <button
            type="button"
            onClick={() => setZoomPct(125)}
            className={`hp-touch rounded border px-3 py-1 text-xs font-bold ${
              zoomPct === 125 ? "border-[#0b4ea2] bg-[#0b4ea2] text-white" : "border-[var(--hp-border)]"
            }`}
          >
            Phóng to 125%
          </button>
        </div>
      </div>

      {/* Electrical Safety Banner */}
      <div
        role="alert"
        className="rounded-md border-2 border-[#ef4444] bg-[#ef4444]/10 px-3.5 py-2.5 text-xs font-bold text-[#991b1b] dark:text-[#fca5a5]"
      >
        ⚡ {electricalData.safetyBanner}
      </div>

      {/* Interactive Zoomable SVG */}
      <div className="overflow-x-auto rounded-lg border border-[#334155] bg-[#0b1120] p-2">
        <div style={{ minWidth: zoomPct === 125 ? "920px" : "100%" }}>
          <svg
            viewBox="0 0 820 415"
            className="h-auto w-full"
            role="img"
            aria-label="Sơ đồ nguyên lý tủ điện máy bắn màu Hợp Phát"
          >
            {/* Wiring Bus Lines */}
            <g stroke="#475569" strokeWidth="2" fill="none">
              <path d="M160 70 H192 M92 104 V124 M264 104 V124" />
              <path d="M336 156 H372 M264 188 V216 M92 188 V216" />
              <path d="M552 70 H588 M552 156 H588 M676 104 V124" />
              <path d="M462 188 V216 M676 192 V216 M568 262 H600" stroke="#38bdf8" strokeDasharray="5 3" />
              <path d="M264 300 V324 M420 308 V324" />
            </g>

            {/* Clickable Hardware Blocks */}
            {nodes.map((node) => {
              const palette = CATEGORY_COLORS[node.category];
              const isSelected = node.id === selectedNode.id;
              const { x, y, w, h } = node.svgRect;
              return (
                <g
                  key={node.id}
                  id={`svg-node-${node.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Khối mạch ${node.title}`}
                  onClick={() => setSelectedId(node.id)}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === " ") {
                      ev.preventDefault();
                      setSelectedId(node.id);
                    }
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={8}
                    fill={palette.fill}
                    stroke={isSelected ? "#ffffff" : palette.stroke}
                    strokeWidth={isSelected ? 3.2 : 1.6}
                  />
                  <text x={x + 10} y={y + 24} fill="#ffffff" fontSize="13" fontWeight="bold">
                    {node.code}
                  </text>
                  <text x={x + 10} y={y + 44} fill="#cbd5e1" fontSize="10.5">
                    {node.voltageOut.slice(0, 28)}
                  </text>
                  {isSelected ? (
                    <circle cx={x + w - 14} cy={y + 16} r={5} fill="#10b981" />
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Bottom Sheet / Detail Drawer for Selected Block */}
      <div
        id="schematic-node-detail"
        className="rounded-lg border-2 border-[#0b4ea2] bg-[var(--hp-subpanel)] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hp-border)] pb-2.5">
          <div>
            <span className="hp-mono text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
              ĐANG ĐO KIỂM KHỐI: {selectedNode.id}
            </span>
            <h3 className="text-lg font-bold">{selectedNode.title}</h3>
          </div>
          <span className="hp-mono rounded bg-[#10b981]/15 px-2.5 py-1 text-xs font-bold text-[#047857] dark:text-[#34d399]">
            Vào: {selectedNode.voltageIn}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-sm">
          <div className="rounded border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 space-y-1.5">
            <strong className="block text-xs font-bold text-[var(--hp-muted)]">Điện áp ngõ ra &amp; Sơ đồ chân (Pinout):</strong>
            <p className="font-semibold text-[#0b4ea2] dark:text-[#60a5fa]">{selectedNode.voltageOut}</p>
            <ul className="space-y-1 text-xs text-[var(--hp-ink-secondary)]">
              {selectedNode.pinout.map((p, i) => (
                <li key={i}>• {p}</li>
              ))}
            </ul>
          </div>

          <div className="rounded border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 space-y-1.5">
            <strong className="block text-xs font-bold text-[var(--hp-muted)]">Đèn báo trạng thái &amp; Điểm hư hỏng thường gặp:</strong>
            <ul className="space-y-1 text-xs font-semibold text-[#10b981]">
              {selectedNode.ledIndicators.map((led, i) => (
                <li key={i}>● {led}</li>
              ))}
            </ul>
            <ul className="space-y-1 pt-1 text-xs text-[var(--hp-ink-secondary)]">
              {selectedNode.commonFaults.map((f, i) => (
                <li key={i}>▲ {f}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
