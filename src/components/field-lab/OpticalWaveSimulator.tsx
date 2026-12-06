"use client";

import { useMemo, useState } from "react";
import { TOTAL_CCD_PIXELS, WAVE_MAX, WAVE_MIN, validateOpticalSignal } from "@/lib/optical-validator";

function buildWavePath(level: number, leftPx: number, rightPx: number, phaseOffset: number): string {
  const width = 760;
  const x0 = 20;
  // Map signal 0..255 -> y 230..20
  const yOf = (val: number) => Math.round((230 - (Math.max(0, Math.min(255, val)) / 255) * 210) * 10) / 10;
  const xOfPixel = (px: number) => Math.round((x0 + (px / TOTAL_CCD_PIXELS) * width) * 10) / 10;

  const pts: string[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const px = (i / steps) * TOTAL_CCD_PIXELS;
    // W-shape dip near chute boundaries
    const distLeft = Math.abs(px - leftPx);
    const distRight = Math.abs(px - rightPx);
    let val = level + Math.sin(i * 0.45 + phaseOffset) * 3.5;

    if (px < leftPx) {
      val = Math.max(12, level * 0.28);
    } else if (distLeft < 28) {
      val = level * (0.45 + (distLeft / 28) * 0.55);
    } else if (px > rightPx) {
      val = Math.max(12, level * 0.28);
    } else if (distRight < 28) {
      val = level * (0.45 + (distRight / 28) * 0.55);
    }

    const cmd = i === 0 ? "M" : "L";
    pts.push(`${cmd}${xOfPixel(px)},${yOf(val)}`);
  }
  return pts.join(" ");
}

export function OpticalWaveSimulator() {
  const [series, setSeries] = useState<"RC-BS" | "BF">("RC-BS");
  const [redWave, setRedWave] = useState(136);
  const [greenWave, setGreenWave] = useState(128);
  const [blueWave, setBlueWave] = useState(142);
  const [pixelLeft, setPixelLeft] = useState(30);
  const [pixelRight, setPixelRight] = useState(994);

  const check = useMemo(
    () =>
      validateOpticalSignal({
        series,
        redWave,
        greenWave,
        blueWave,
        pixelLeft,
        pixelRight,
      }),
    [series, redWave, greenWave, blueWave, pixelLeft, pixelRight],
  );

  const yMinSafe = 230 - (WAVE_MAX / 255) * 210;
  const yMaxSafe = 230 - (WAVE_MIN / 255) * 210;
  const leftLineX = 20 + (pixelLeft / TOTAL_CCD_PIXELS) * 760;
  const rightLineX = 20 + (pixelRight / TOTAL_CCD_PIXELS) * 760;

  return (
    <section aria-labelledby="optical-sim-heading" className="hp-panel p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="optical-sim-heading" className="text-xl font-bold">
            Mô phỏng Sóng nền RGB (64–192) &amp; Sóng biên chữ &ldquo;W&rdquo; (1024 Pixel)
          </h2>
          <p className="text-sm text-[var(--hp-muted)]">
            Kéo thanh trượt để kiểm tra dải đạt/lỗi tức thời và hướng dẫn chỉnh vít cơ khí (1), (2), (3).
          </p>
        </div>

        <span
          id="optical-pass-badge"
          className={`rounded-md border px-3 py-1.5 text-sm font-bold ${
            check.passed
              ? "border-[#10b981] bg-[#10b981]/15 text-[#047857] dark:text-[#34d399]"
              : "border-[#ef4444] bg-[#ef4444]/15 text-[#b91c1c] dark:text-[#fca5a5]"
          }`}
        >
          {check.passed ? "✓ TÍN HIỆU QUANG ĐẠT CHUẨN" : "✗ CẦN CANH CHỈNH LẠI SÓNG / BIÊN"}
        </span>
      </div>

      {/* Mode & Preset Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSeries("RC-BS");
              setPixelLeft(30);
              setPixelRight(994);
            }}
            className={`hp-touch rounded-md border px-3 py-1.5 text-xs font-bold ${
              series === "RC-BS"
                ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            Dòng RC / BS (25–35 &amp; 989–999)
          </button>
          <button
            type="button"
            onClick={() => {
              setSeries("BF");
              setPixelLeft(512);
              setPixelRight(513);
            }}
            className={`hp-touch rounded-md border px-3 py-1.5 text-xs font-bold ${
              series === "BF"
                ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            Dòng BF (Mép cảm biến 512 / 513)
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSeries("RC-BS");
              setRedWave(136);
              setGreenWave(128);
              setBlueWave(142);
              setPixelLeft(30);
              setPixelRight(994);
            }}
            className="hp-touch rounded border border-[var(--hp-border-strong)] px-2.5 py-1 text-xs font-bold"
          >
            Mẫu Đạt chuẩn
          </button>
          <button
            type="button"
            onClick={() => {
              setRedWave(46);
              setGreenWave(52);
              setBlueWave(49);
            }}
            className="hp-touch rounded border border-[var(--hp-border-strong)] px-2.5 py-1 text-xs font-bold"
          >
            Thử lỗi Thiếu sáng (&lt;64)
          </button>
          <button
            type="button"
            onClick={() => {
              setRedWave(215);
              setPixelLeft(14);
              setPixelRight(972);
            }}
            className="hp-touch rounded border border-[var(--hp-border-strong)] px-2.5 py-1 text-xs font-bold"
          >
            Thử lỗi Lóa &amp; Lệch biên
          </button>
        </div>
      </div>

      {/* Interactive SVG Oscilloscope */}
      <div className="overflow-hidden rounded-lg border border-[#334155] bg-[#0b1120] p-2">
        <svg
          viewBox="0 0 800 255"
          className="h-auto w-full"
          role="img"
          aria-label="Biểu đồ sóng quang học Đỏ Lục Lam và vạch canh biên Pixel"
        >
          {/* Safe 64-192 Target Zone */}
          <rect
            x="20"
            y={yMinSafe}
            width="760"
            height={yMaxSafe - yMinSafe}
            fill="#10b981"
            fillOpacity="0.13"
          />
          <line x1="20" y1={yMinSafe} x2="780" y2={yMinSafe} stroke="#10b981" strokeDasharray="5 4" strokeWidth="1" />
          <line x1="20" y1={yMaxSafe} x2="780" y2={yMaxSafe} stroke="#10b981" strokeDasharray="5 4" strokeWidth="1" />
          <text x="26" y={yMinSafe - 5} fill="#34d399" fontSize="11" fontWeight="bold">
            MAX 192
          </text>
          <text x="26" y={yMaxSafe + 13} fill="#34d399" fontSize="11" fontWeight="bold">
            MIN 64 (Dải chuẩn Sóng nền)
          </text>

          {/* RGB Waveforms */}
          <path d={buildWavePath(redWave, pixelLeft, pixelRight, 0)} fill="none" stroke="#ef4444" strokeWidth="2.4" />
          <path d={buildWavePath(greenWave, pixelLeft, pixelRight, 1.4)} fill="none" stroke="#10b981" strokeWidth="2.2" />
          <path d={buildWavePath(blueWave, pixelLeft, pixelRight, 2.8)} fill="none" stroke="#3b82f6" strokeWidth="2.2" />

          {/* Pixel Left & Right Boundary Cursors */}
          <line x1={leftLineX} y1="14" x2={leftLineX} y2="236" stroke="#f59e0b" strokeWidth="2" />
          <text x={Math.min(700, leftLineX + 5)} y="28" fill="#fbbf24" fontSize="12" fontWeight="bold">
            Trái: {pixelLeft}
          </text>

          <line x1={rightLineX} y1="14" x2={rightLineX} y2="236" stroke="#f59e0b" strokeWidth="2" />
          <text x={Math.max(24, rightLineX - 78)} y="44" fill="#fbbf24" fontSize="12" fontWeight="bold">
            Phải: {pixelRight}
          </text>

          {/* Bottom Axis */}
          <line x1="20" y1="236" x2="780" y2="236" stroke="#475569" strokeWidth="1" />
          <text x="20" y="250" fill="#94a3b8" fontSize="11">
            Pixel 0 (Sóng đầu)
          </text>
          <text x="365" y="250" fill="#94a3b8" fontSize="11">
            Tổng đối xứng: {check.pixelSumCheck} / 1024 px
          </text>
          <text x="715" y="250" fill="#94a3b8" fontSize="11">
            Pixel 1024
          </text>
        </svg>
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="hp-subpanel p-2.5 block">
          <span className="flex justify-between text-xs font-bold text-[#ef4444]">
            <span>Sóng Đỏ (R)</span>
            <span className="hp-mono">{redWave}</span>
          </span>
          <input
            id="slider-red-wave"
            type="range"
            min={0}
            max={255}
            value={redWave}
            onChange={(e) => setRedWave(Number(e.target.value))}
            className="mt-1 min-h-[44px] w-full cursor-pointer accent-[#ef4444]"
          />
        </label>

        <label className="hp-subpanel p-2.5 block">
          <span className="flex justify-between text-xs font-bold text-[#10b981]">
            <span>Sóng Lục (G)</span>
            <span className="hp-mono">{greenWave}</span>
          </span>
          <input
            id="slider-green-wave"
            type="range"
            min={0}
            max={255}
            value={greenWave}
            onChange={(e) => setGreenWave(Number(e.target.value))}
            className="mt-1 min-h-[44px] w-full cursor-pointer accent-[#10b981]"
          />
        </label>

        <label className="hp-subpanel p-2.5 block">
          <span className="flex justify-between text-xs font-bold text-[#3b82f6]">
            <span>Sóng Lam (B)</span>
            <span className="hp-mono">{blueWave}</span>
          </span>
          <input
            id="slider-blue-wave"
            type="range"
            min={0}
            max={255}
            value={blueWave}
            onChange={(e) => setBlueWave(Number(e.target.value))}
            className="mt-1 min-h-[44px] w-full cursor-pointer accent-[#3b82f6]"
          />
        </label>

        <label className="hp-subpanel p-2.5 block">
          <span className="flex justify-between text-xs font-bold">
            <span>Biên Trái (px)</span>
            <span className="hp-mono">{pixelLeft}</span>
          </span>
          <input
            id="slider-pixel-left"
            type="range"
            min={0}
            max={520}
            value={pixelLeft}
            onChange={(e) => setPixelLeft(Number(e.target.value))}
            className="mt-1 min-h-[44px] w-full cursor-pointer accent-[#f59e0b]"
          />
        </label>

        <label className="hp-subpanel p-2.5 block">
          <span className="flex justify-between text-xs font-bold">
            <span>Biên Phải (px)</span>
            <span className="hp-mono">{pixelRight}</span>
          </span>
          <input
            id="slider-pixel-right"
            type="range"
            min={510}
            max={1024}
            value={pixelRight}
            onChange={(e) => setPixelRight(Number(e.target.value))}
            className="mt-1 min-h-[44px] w-full cursor-pointer accent-[#f59e0b]"
          />
        </label>
      </div>

      {/* Mechanical Screw & Sóng Đầu Instructions */}
      <div className="space-y-2">
        {check.issues.map((iss, idx) => (
          <div
            key={idx}
            className={`rounded-md border px-3 py-2 text-sm font-semibold ${
              iss.level === "error"
                ? "border-[#ef4444] bg-[#ef4444]/10 text-[#b91c1c] dark:text-[#fca5a5]"
                : "border-[#f59e0b] bg-[#f59e0b]/15 text-[#92400e] dark:text-[#fcd34d]"
            }`}
          >
            {iss.level === "error" ? "[!] " : "[▲] "}
            {iss.message}
          </div>
        ))}

        <div className="hp-subpanel p-3.5 space-y-1.5">
          <span className="block text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
            Hướng dẫn thao tác cơ khí vít tấm nền (1), (2), (3) &amp; Sóng đầu:
          </span>
          {check.screwInstructions.map((step, idx) => (
            <p key={idx} className="text-sm text-[var(--hp-ink-secondary)]">
              • {step}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
