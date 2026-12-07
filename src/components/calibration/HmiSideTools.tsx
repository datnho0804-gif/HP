"use client";

import { useState } from "react";
import type { Recipe, WizardAction } from "@/types/contracts";
import {
  WINDOWS_MEMORY_SLOTS,
  buildWindowsMemoryMap,
  extractVncCode,
  findFreeMemorySlot,
  getLanRemoteDefaults,
  linuxModelNames,
  quickTestSequence,
  validateValveNumber,
} from "@/lib/calibration-engine";

export function WindowsSideTools({
  recipes,
  selectedSlot,
  dispatch,
  onLoadRecipe,
}: {
  recipes: Recipe[];
  selectedSlot: number | null;
  dispatch: React.Dispatch<WizardAction>;
  onLoadRecipe: (recipe: Recipe) => void;
}) {
  const [rawVnc, setRawVnc] = useState("");
  const memoryMap = buildWindowsMemoryMap(recipes);
  const freeSlot = findFreeMemorySlot(recipes);
  const vncResult = rawVnc.trim() ? extractVncCode(rawVnc) : null;

  return (
    <div className="space-y-4">
      {/* 40 Memory Slots Grid (Cđ bộ nhớ) */}
      <section aria-labelledby="win-memory-heading" className="hp-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="win-memory-heading" className="text-base font-bold text-[#0f172a]">
              Sơ đồ 40 ô &ldquo;Cđ bộ nhớ&rdquo;
            </h3>
            <p className="text-xs text-[#475569]">
              Bấm chọn ô nhớ 1–{WINDOWS_MEMORY_SLOTS} để gán vào công thức hiện tại.
            </p>
          </div>
          {freeSlot !== null ? (
            <button
              type="button"
              id="btn-pick-free-slot"
              onClick={() => dispatch({ type: "SET_VALUE", controlId: "cd-bo-nho", value: freeSlot })}
              className="hp-touch rounded-md border border-[#0056b3] bg-[#eaf3fc] px-3 py-1.5 text-xs font-bold text-[#004494] hover:bg-[#0056b3] hover:text-white"
            >
              Gán ô trống #{freeSlot}
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8">
          {memoryMap.map((saved, idx) => {
            const slotNo = idx + 1;
            const isSelected = selectedSlot === slotNo;
            const isOccupied = saved !== null;
            return (
              <button
                key={slotNo}
                type="button"
                onClick={() => dispatch({ type: "SET_VALUE", controlId: "cd-bo-nho", value: slotNo })}
                title={saved ? `Ô ${slotNo}: ${saved.name}` : `Ô ${slotNo}: Trống`}
                className={`hp-touch hp-num flex flex-col items-center justify-center rounded border px-1 py-1.5 text-xs font-bold transition-colors ${
                  isSelected
                    ? "border-2 border-[#0056b3] bg-[#0056b3] text-white"
                    : isOccupied
                      ? "border-[#86efac] bg-[#f0fdf4] text-[#166534] hover:border-[#0056b3]"
                      : "border-[#cbd5e1] bg-[#f8fafc] text-[#334155] hover:bg-[#eaf3fc]"
                }`}
              >
                <span>{slotNo}</span>
                <span className="text-[10px] font-normal leading-none">
                  {isOccupied ? "Đã lưu" : "Trống"}
                </span>
              </button>
            );
          })}
        </div>

        {selectedSlot && memoryMap[selectedSlot - 1] ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#86efac] bg-[#f0fdf4] p-2.5 text-xs text-[#166534]">
            <span>
              Ô <strong>#{selectedSlot}</strong> đang lưu:{" "}
              <strong>{memoryMap[selectedSlot - 1]?.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                const r = memoryMap[selectedSlot - 1];
                if (r) onLoadRecipe(r);
              }}
              className="hp-touch rounded border border-[#166534] bg-white px-2.5 py-1 font-bold text-[#166534] hover:bg-[#dcfce7]"
            >
              Nạp thông số ô #{selectedSlot}
            </button>
          </div>
        ) : null}
      </section>

      {/* VNC Remote Support 4-digit Helper */}
      <section aria-labelledby="win-vnc-heading" className="hp-panel p-4 space-y-2.5">
        <h3 id="win-vnc-heading" className="text-base font-bold text-[#0f172a]">
          Trợ giúp nút &ldquo;Htrợ từ xa&rdquo; (VNC)
        </h3>
        <label htmlFor="input-vnc-raw" className="block text-sm text-[#475569]">
          Nhập dãy mã VNC hiển thị trên màn hình HMI Windows để tách đúng 4 số cuối đọc cho kỹ sư hỗ trợ:
        </label>
        <input
          id="input-vnc-raw"
          type="text"
          value={rawVnc}
          onChange={(e) => setRawVnc(e.target.value)}
          placeholder="VD: 192-485-7392"
          className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
        />
        {vncResult ? (
          vncResult.code ? (
            <div className="rounded border border-[#86efac] bg-[#f0fdf4] px-3 py-2 text-sm text-[#166534]">
              4 số cuối Htrợ từ xa: <strong className="hp-mono text-lg">{vncResult.code}</strong>
            </div>
          ) : vncResult.issue ? (
            <div className="rounded border border-[#fca5a5] bg-[#fef2f2] px-3 py-2 text-sm font-medium text-[#991b1b]">
              [!] {vncResult.issue.message}
            </div>
          ) : null
        ) : null}
      </section>
    </div>
  );
}

export function LinuxSideTools({
  recipes,
  valveCount,
  dispatch,
  onLoadRecipe,
}: {
  recipes: Recipe[];
  valveCount: number;
  dispatch: React.Dispatch<WizardAction>;
  onLoadRecipe: (recipe: Recipe) => void;
}) {
  const [singleValve, setSingleValve] = useState("1");
  const [quickFrom, setQuickFrom] = useState("1");
  const [quickTo, setQuickTo] = useState(String(valveCount));

  const savedNames = linuxModelNames(recipes);
  const lanDefaults = getLanRemoteDefaults();

  const parsedSingle = Number(singleValve);
  const singleIssue = singleValve.trim() === "" ? null : validateValveNumber(parsedSingle, valveCount);

  const seq = quickTestSequence(valveCount, Number(quickFrom) || 1, Number(quickTo) || valveCount);

  return (
    <div className="space-y-4">
      {/* Pneumatic Ejector Test Panel (Súng hơi) */}
      <section aria-labelledby="linux-valve-heading" className="hp-panel p-4 space-y-3">
        <h3 id="linux-valve-heading" className="text-base font-bold text-[#0f172a]">
          Tiện ích menu &ldquo;Súng hơi&rdquo; (1 → {valveCount})
        </h3>

        <div className="space-y-1.5">
          <label htmlFor="linux-single-valve" className="block text-sm font-semibold text-[#0f172a]">
            Kiểm tra van khí đơn (nhập số van 1–{valveCount}):
          </label>
          <input
            id="linux-single-valve"
            type="number"
            min={1}
            max={valveCount}
            value={singleValve}
            onChange={(e) => setSingleValve(e.target.value)}
            className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
          />
          {singleIssue ? (
            <p className="rounded border border-[#fca5a5] bg-[#fef2f2] px-2.5 py-1.5 text-sm font-medium text-[#991b1b]">
              [!] {singleIssue.message}
            </p>
          ) : singleValve.trim() !== "" ? (
            <p className="rounded border border-[#86efac] bg-[#f0fdf4] px-2.5 py-1.5 text-sm font-medium text-[#166534] hp-num">
              ✓ Van #{parsedSingle} hợp lệ — bấm &ldquo;Kiểm tra van khí đơn&rdquo; trên màn hình HMI.
            </p>
          ) : null}
        </div>

        <div className="border-t border-[#e2e8f0] pt-3 space-y-2">
          <span className="block text-sm font-semibold text-[#0f172a]">
            Dải &ldquo;Kiểm tra nhanh&rdquo; (tuần tự từng van):
          </span>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="linux-quick-from" className="block text-xs text-[#475569]">
                Từ van:
              </label>
              <input
                id="linux-quick-from"
                type="number"
                min={1}
                max={valveCount}
                value={quickFrom}
                onChange={(e) => setQuickFrom(e.target.value)}
                className="hp-touch hp-mono w-full rounded border border-[#94a3b8] bg-white px-2.5 py-1.5 text-base"
              />
            </div>
            <div>
              <label htmlFor="linux-quick-to" className="block text-xs text-[#475569]">
                Đến van:
              </label>
              <input
                id="linux-quick-to"
                type="number"
                min={1}
                max={valveCount}
                value={quickTo}
                onChange={(e) => setQuickTo(e.target.value)}
                className="hp-touch hp-mono w-full rounded border border-[#94a3b8] bg-white px-2.5 py-1.5 text-base"
              />
            </div>
          </div>
          <p className="text-xs text-[#334155] hp-num">
            Chuỗi chạy thử:{" "}
            <strong>
              {seq.length > 0 ? `Van ${seq[0]} → ${seq[seq.length - 1]} (${seq.length} van)` : "Dải van rỗng"}
            </strong>
          </p>
        </div>
      </section>

      {/* Saved Linux Named Configurations (Cấu hình - Add Model) */}
      <section aria-labelledby="linux-models-heading" className="hp-panel p-4 space-y-2.5">
        <h3 id="linux-models-heading" className="text-base font-bold text-[#0f172a]">
          Danh sách &ldquo;Cấu hình&rdquo; (Add Model) đã lưu
        </h3>
        {savedNames.length === 0 ? (
          <p className="text-sm text-[#475569]">
            Chưa có cấu hình HMI Linux nào lưu trên thiết bị này. Đặt tên ở Bước 4 rồi bấm Lưu công thức.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {recipes
              .filter((r) => r.hmiSystem === "linux")
              .map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    dispatch({ type: "SET_VALUE", controlId: "cau-hinh", value: r.name });
                    onLoadRecipe(r);
                  }}
                  className="hp-touch rounded-md border border-[#6ee7b7] bg-[#ecfdf5] px-3 py-1.5 text-sm font-semibold text-[#065f46] hover:bg-[#d1fae5]"
                >
                  {r.name}
                </button>
              ))}
          </div>
        )}
      </section>

      {/* Linux LAN Remote Info */}
      <section aria-labelledby="linux-lan-heading" className="hp-panel p-4 space-y-1.5">
        <h3 id="linux-lan-heading" className="text-base font-bold text-[#0f172a]">
          Thông số &ldquo;{lanDefaults.menuLabel}&rdquo; (Icon i → {lanDefaults.menuLabel})
        </h3>
        <p className="text-sm text-[#334155]">
          IP mặc định: <code className="hp-mono font-bold">{lanDefaults.ip}</code> · Mật khẩu:{" "}
          <code className="hp-mono font-bold">{lanDefaults.password}</code>
        </p>
      </section>
    </div>
  );
}
