"use client";

import { useEffect, useRef, useState } from "react";

const CANVAS_WIDTH = 760;
const CANVAS_HEIGHT = 280;

export function SignaturePadCanvas({
  id,
  label,
  signerName,
  value,
  onChange,
}: {
  id: string;
  label: string;
  signerName: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [drawing, setDrawing] = useState(false);

  useEffect(() => {
    // Skip re-rendering the bitmap when `value` came directly from our own pointerUp stroke
    if (value && value === lastEmittedRef.current) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (value) {
      const img = new Image();
      img.onload = () => {
        if (!img.width || !img.height) return;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        // Preserve aspect ratio centered inside signature pad
        const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (canvas.width - drawW) / 2;
        const dy = (canvas.height - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);
      };
      img.src = value;
    }
  }, [value]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const safeW = rect.width > 0 ? rect.width : canvas.width;
    const safeH = rect.height > 0 ? rect.height : canvas.height;
    return {
      x: ((e.clientX - rect.left) / safeW) * canvas.width,
      y: ((e.clientY - rect.top) / safeH) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    lastPointRef.current = pt;

    ctx.strokeStyle = "#0056b3";
    ctx.fillStyle = "#0056b3";
    ctx.lineWidth = 4.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setDrawing(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const pt = getPoint(e);
    const prev = lastPointRef.current ?? pt;
    const midX = (prev.x + pt.x) / 2;
    const midY = (prev.y + pt.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    lastPointRef.current = pt;
  }

  function handlePointerUp() {
    if (!drawing) return;
    setDrawing(false);
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (canvas) {
      const dataUrl = canvas.toDataURL("image/png");
      lastEmittedRef.current = dataUrl;
      onChange(dataUrl);
    }
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    lastEmittedRef.current = null;
    onChange(null);
  }

  function quickSignStamp() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#0056b3";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(84, 188);
    ctx.bezierCurveTo(192, 68, 330, 224, 480, 102);
    ctx.bezierCurveTo(540, 72, 580, 174, 660, 134);
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 26px sans-serif";
    ctx.fillText(signerName || "Đã ký xác nhận", 84, 242);
    const dataUrl = canvas.toDataURL("image/png");
    lastEmittedRef.current = dataUrl;
    onChange(dataUrl);
  }

  function handleUploadImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : null;
      if (!result) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) {
        onChange(result);
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (!img.width || !img.height) return;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const pad = 18;
        const scale = Math.min((canvas.width - pad * 2) / img.width, (canvas.height - pad * 2) / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.drawImage(img, (canvas.width - drawW) / 2, (canvas.height - drawH) / 2, drawW, drawH);
        const normalized = canvas.toDataURL("image/png");
        lastEmittedRef.current = normalized;
        onChange(normalized);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  return (
    <div className="hp-subpanel p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold text-[var(--hp-ink)]">{label}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadImage}
            className="hidden"
            aria-label={`Tải ảnh chữ ký cho ${label}`}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 py-1 text-xs font-semibold text-[var(--hp-ink-secondary)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
          >
            Tải ảnh ký
          </button>
          <button
            type="button"
            id={`${id}-quick-sign`}
            onClick={quickSignStamp}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-blue)] bg-[var(--hp-blue-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--hp-blue)] transition-colors hover:bg-[#0056b3] hover:text-white"
          >
            Ký mẫu nhanh
          </button>
          <button
            type="button"
            id={`${id}-clear`}
            onClick={clearSignature}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 py-1 text-xs font-semibold text-[var(--hp-ink-secondary)] transition-colors hover:border-red-400 hover:text-red-600"
          >
            Xoá
          </button>
        </div>
      </div>

      <div className="hp-keep-white relative overflow-hidden rounded-xl border border-[var(--hp-border-strong)] bg-white">
        <canvas
          id={id}
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ backgroundColor: "#ffffff" }}
          className="block h-[140px] w-full touch-none cursor-crosshair"
        />
        {!value && !drawing ? (
          <div className="pointer-events-none absolute inset-x-6 bottom-5 border-b border-dashed border-slate-300 text-center">
            <span className="inline-block translate-y-2 bg-white px-2 text-[11px] font-medium text-slate-600">
              Ký trực tiếp bằng tay hoặc bút cảm ứng
            </span>
          </div>
        ) : null}
      </div>

      <p className="flex items-center justify-between gap-2 text-xs text-[var(--hp-muted)]">
        <span className={value ? "font-semibold text-emerald-700 dark:text-emerald-400" : ""}>
          {value ? "✓ Đã ghi nhận chữ ký điện tử sắc nét (2× HiDPI)" : "Chưa có chữ ký"}
        </span>
        {signerName ? <span className="truncate font-medium">{signerName}</span> : null}
      </p>
    </div>
  );
}
