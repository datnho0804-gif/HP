"use client";

import { useState } from "react";
import { getDb } from "@/lib/db";
import { importBackup } from "@/lib/offline-backup";
import { formatDateVi } from "@/lib/text";
import type { BackupBundle, BackupCollection, ImportReport, ImportStrategy } from "@/types/contracts";
import { Button, Notice, Segmented } from "./ui";

export const COLLECTION_LABELS: Record<BackupCollection, string> = {
  passports: "Passport",
  recipes: "Công thức (Recipe)",
  eforms: "E-Form",
  sparePartItems: "Danh mục vật tư",
  sparePartMovements: "Nhật ký vật tư",
  calibrationSessions: "Phiên hiệu chỉnh",
  settings: "Cài đặt",
};

function reportLine(r: ImportReport, c: BackupCollection): string {
  const parts = [`+${r.inserted[c] ?? 0} mới`];
  if (r.strategy === "merge") parts.push(`${r.updated[c] ?? 0} cập nhật`, `${r.skipped[c] ?? 0} giữ bản trên máy`);
  return parts.join(", ");
}

/** Xem trước bundle hợp lệ, chọn cách nhập, nhập vào Dexie. */
export function ImportPreview({ bundle, onDone }: { bundle: BackupBundle; onDone?: (r: ImportReport) => void }) {
  const [strategy, setStrategy] = useState<ImportStrategy>("merge");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3">
      <p className="font-semibold">Bản sao lưu {formatDateVi(bundle.exportedAt)}</p>
      <p className="text-sm text-slate-600">
        Thiết bị <span className="font-mono">{bundle.deviceId.slice(0, 8)}…</span> · app {bundle.appVersion} · checksum hợp lệ ✓
      </p>
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {bundle.collections.map((c) => (
          <li key={c}>
            {COLLECTION_LABELS[c]}: <span className="font-semibold">{bundle.counts[c] ?? 0}</span>
            {report && <span className="block text-sm text-slate-600">{reportLine(report, c)}</span>}
          </li>
        ))}
      </ul>
      {!report && (
        <>
          <Segmented<ImportStrategy>
            ariaLabel="Cách nhập"
            value={strategy}
            onChange={setStrategy}
            options={[
              { value: "merge", label: "Gộp (giữ bản mới hơn)" },
              { value: "replace", label: "Thay thế" },
            ]}
          />
          {strategy === "replace" && (
            <Notice level="warning">Thay thế sẽ XOÁ dữ liệu hiện có của các mục trên rồi ghi lại từ bản sao lưu. ID thiết bị được giữ nguyên.</Notice>
          )}
          <Button
            icon="download"
            disabled={busy}
            className="self-start"
            onClick={async () => {
              if (strategy === "replace" && !window.confirm("Xoá dữ liệu hiện có của các mục này và thay bằng bản sao lưu?")) return;
              setBusy(true);
              const r = await importBackup(getDb(), bundle, strategy);
              setReport(r);
              setBusy(false);
              onDone?.(r);
            }}
          >
            {busy ? "Đang nhập…" : "Nhập vào máy này"}
          </Button>
        </>
      )}
      {report && <Notice level={report.errors.length ? "warning" : "info"} title="Đã nhập xong">{report.errors.join(" ") || "Dữ liệu đã có trên máy."}</Notice>}
    </div>
  );
}
