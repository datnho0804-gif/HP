"use client";

import { useState } from "react";

export function EjectorPinoutSvg() {
  const [mode, setMode] = useState<"direct" | "u-tube">("direct");
  const [activePin, setActivePin] = useState<number>(1);

  // Direct: Pin 1..8 -> Nozzle 1..8 (Left -> Right)
  // 4mm U-Tube loop: Manifold flips U-bend -> Pin 1..8 maps to 8..1
  const mappedNozzle = mode === "direct" ? activePin : 9 - activePin;

  return (
    <section aria-labelledby="ejector-pinout-heading" className="hp-panel p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ejector-pinout-heading" className="text-lg font-bold">
            Sơ đồ ánh xạ Chân súng hơi 1–8 (Trực tiếp vs Ống hơi 4 mm chữ U)
          </h2>
          <p className="text-sm text-[var(--hp-muted)]">
            Bấm chọn chân kích 1–8 trên giắc bo <code className="hp-mono">JZDCF64QDB-01A</code> để xem đúng đầu béc nổ tương ứng.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            id="btn-ejector-direct"
            onClick={() => setMode("direct")}
            className={`hp-touch rounded-md border px-3 py-1.5 text-xs font-bold ${
              mode === "direct"
                ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            Đấu trực tiếp (Trái → Phải: 1→8)
          </button>
          <button
            type="button"
            id="btn-ejector-utube"
            onClick={() => setMode("u-tube")}
            className={`hp-touch rounded-md border px-3 py-1.5 text-xs font-bold ${
              mode === "u-tube"
                ? "border-[#f59e0b] bg-[#d97706] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            Ống 4 mm vòng chữ U (Đảo chiều 8←1)
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[#334155] bg-[#0b1120] p-3">
        <svg viewBox="0 0 760 210" className="h-auto w-full" role="img" aria-label="Sơ đồ nối ống hơi súng 1 đến 8">
          <text x="24" y="24" fill="#94a3b8" fontSize="12" fontWeight="bold">
            Giắc kích trên bo JZDCF64QDB-01A (Chân 1 → 8)
          </text>
          <text x="24" y="198" fill="#94a3b8" fontSize="12" fontWeight="bold">
            Đầu béc thổi trên máng hạt điều (Trái → Phải)
          </text>

          {Array.from({ length: 8 }, (_, idx) => {
            const pin = idx + 1;
            const targetNozzle = mode === "direct" ? pin : 9 - pin;
            const xPin = 60 + idx * 88;
            const xNozzle = 60 + (targetNozzle - 1) * 88;
            const isActive = pin === activePin;

            const pathD =
              mode === "direct"
                ? `M${xPin},66 L${xNozzle},146`
                : `M${xPin},66 C${xPin},115 ${xNozzle},95 ${xNozzle},146`;

            return (
              <g key={pin}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={isActive ? "#fbbf24" : "#334155"}
                  strokeWidth={isActive ? 4 : 2}
                />
                {/* Top Driver Pin */}
                <g
                  role="button"
                  tabIndex={0}
                  onClick={() => setActivePin(pin)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setActivePin(pin);
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    x={xPin - 24}
                    y="34"
                    width="48"
                    height="32"
                    rx="6"
                    fill={isActive ? "#0b4ea2" : "#1e293b"}
                    stroke={isActive ? "#60a5fa" : "#64748b"}
                    strokeWidth="2"
                  />
                  <text x={xPin} y="55" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="bold">
                    P{pin}
                  </text>
                </g>

                {/* Bottom Nozzle */}
                <rect
                  x={60 + idx * 88 - 24}
                  y="146"
                  width="48"
                  height="32"
                  rx="6"
                  fill={mappedNozzle === idx + 1 ? "#047857" : "#1e293b"}
                  stroke={mappedNozzle === idx + 1 ? "#34d399" : "#64748b"}
                  strokeWidth="2"
                />
                <text x={60 + idx * 88} y="167" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="bold">
                  Béc {idx + 1}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="hp-subpanel flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
        <span>
          Đang kích thử <strong>Chân P{activePin}</strong> → Nổ tại{" "}
          <strong className="text-[#10b981]">Béc #{mappedNozzle}</strong> ({mode === "direct" ? "Đấu thẳng 1:1" : "Vòng chữ U ống 4 mm"}).
        </span>
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setActivePin(n)}
              className={`hp-touch rounded border px-2.5 py-1 text-xs font-bold hp-num ${
                activePin === n ? "border-[#0b4ea2] bg-[#0b4ea2] text-white" : "border-[var(--hp-border)]"
              }`}
            >
              P{n}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
