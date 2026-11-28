"use client";

import { useEffect, useRef, useState } from "react";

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
  const [drawing, setDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (value) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = value;
    }
  }, [value]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    ctx.strokeStyle = "#0b4ea2";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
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
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function handlePointerUp() {
    if (!drawing) return;
    setDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      onChange(canvas.toDataURL("image/png"));
    }
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    onChange(null);
  }

  function quickSignStamp() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#0b4ea2";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(40, 95);
    ctx.bezierCurveTo(95, 35, 165, 115, 240, 52);
    ctx.bezierCurveTo(270, 38, 290, 88, 330, 68);
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(signerName || "Đã ký xác nhận", 40, 122);
    onChange(canvas.toDataURL("image/png"));
  }

  return (
    <div className="hp-subpanel p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold">{label}</span>
        <div className="flex gap-1.5">
          <button
            type="button"
            id={`${id}-quick-sign`}
            onClick={quickSignStamp}
            className="hp-touch rounded border border-[#0b4ea2] px-2.5 py-1 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
          >
            Ký mẫu nhanh
          </button>
          <button
            type="button"
            id={`${id}-clear`}
            onClick={clearSignature}
            className="hp-touch rounded border border-[var(--hp-border-strong)] px-2.5 py-1 text-xs font-bold"
          >
            Xoá ký lại
          </button>
        </div>
      </div>

      <canvas
        id={id}
        ref={canvasRef}
        width={380}
        height={140}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full touch-none rounded border border-[#94a3b8] bg-white cursor-crosshair"
      />
      <p className="text-xs text-[var(--hp-muted)]">
        {value ? "✓ Đã ghi nhận chữ ký điện tử" : "Ký trực tiếp bằng ngón tay / bút cảm ứng trên khung trắng"}
      </p>
    </div>
  );
}
