"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { findMachine, inferHmiSystem } from "@/data";
import type { MachinePassport, Recipe } from "@/types/contracts";
import { buildWindowsMemoryMap } from "@/lib/calibration-engine";
import { DEFAULT_TECHNICIAN_NAME, SETTING_KEYS, getDb, newId, nowIso, resolveTechnicianName } from "@/lib/db";
import {
  FIELD_SHARE_COLLECTIONS,
  backupFileName,
  encodeBundleToQrFrames,
  exportBackup,
  importBackup,
  parseBackupJson,
  renderQrDataUrls,
  serializeBundle,
} from "@/lib/offline-backup";
import {
  buildXuatLenhText,
  computeVehicleStock,
  pendingXuatLenhMovements,
  recordMovement,
  upsertSparePartItem,
} from "@/lib/spare-parts-log";
import { isApiError, pushBackup } from "@/lib/api/client";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { Tab5SubNav } from "@/components/reports/Tab5SubNav";

export default function PassportsAndRecipesPage() {
  const { isCustomer } = useUiPreferences();

  // Passport creation form
  const [modelCode, setModelCode] = useState("NY3");
  const [serial, setSerial] = useState("HP-NY3-202601");
  const [customerName, setCustomerName] = useState("Xưởng Điều Hoàng Gia — Bình Phước");
  const [operatingHours, setOperatingHours] = useState("1420");
  const [nextMaintHours, setNextMaintHours] = useState("1500");
  const [passportMsg, setPassportMsg] = useState<string | null>(null);

  // QR Export Modal
  const [qrImages, setQrImages] = useState<string[]>([]);
  const [qrTitle, setQrTitle] = useState<string>("");

  // Backup & Cloud Sync status
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  // Quick Recipe Slot form
  const [slotNo, setSlotNo] = useState("1");
  const [recipeName, setRecipeName] = useState("Điều trắng W320 chuẩn");

  // Spare parts quick form
  const [partCode, setPartCode] = useState("VAN-LD-01");
  const [partName, setPartName] = useState("Van điện từ súng hơi dòng LD");
  const [moveQty, setMoveQty] = useState("2");
  const [spareMsg, setSpareMsg] = useState<string | null>(null);

  const data = useLiveQuery(async () => {
    const db = getDb();
    const [passports, recipes, items, movements, techRow] = await Promise.all([
      db.passports.orderBy("updatedAt").reverse().toArray(),
      db.recipes.orderBy("updatedAt").reverse().toArray(),
      db.sparePartItems.toArray(),
      db.sparePartMovements.toArray(),
      db.settings.get(SETTING_KEYS.technicianName),
    ]);
    return {
      passports,
      recipes,
      items,
      movements,
      stock: computeVehicleStock(items, movements),
      technicianName: resolveTechnicianName(typeof techRow?.value === "string" ? techRow.value : ""),
    };
  }, []);

  async function handleCreatePassport(e: React.FormEvent) {
    e.preventDefault();
    if (!serial.trim() || !customerName.trim()) return;
    const now = nowIso();
    const passport: MachinePassport = {
      id: newId(),
      modelCode: modelCode.trim().toUpperCase(),
      family: findMachine(modelCode)?.family ?? null,
      hmiSystem: inferHmiSystem(modelCode),
      serial: serial.trim(),
      customerName: customerName.trim(),
      operatingHours: Number(operatingHours) || 0,
      nextMaintenanceHours: Number(nextMaintHours) || 1500,
      boardVersions: [
        { board: "TDB64-02A", ok: true, version: "v2.4 (DIP #8 Checked)" },
        { board: "CKTXZJB-03", ok: true, version: "v1.8" },
      ],
      events: [
        { id: newId(), at: now, kind: "lap-dat", summary: "Khởi tạo Passport thiết bị tại nhà máy" },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await getDb().passports.put(passport);
    setPassportMsg(`✓ Đã lưu Passport máy ${passport.modelCode} (S/N: ${passport.serial}).`);
  }

  async function handleShowPassportQr(passport: MachinePassport) {
    const bundle = await exportBackup(getDb(), {
      collections: FIELD_SHARE_COLLECTIONS,
      passportIds: [passport.id],
    });
    const urls = await renderQrDataUrls(encodeBundleToQrFrames(bundle));
    setQrTitle(`${passport.modelCode} · S/N ${passport.serial}`);
    setQrImages(urls);
  }

  async function handleSaveQuickSlot(e: React.FormEvent) {
    e.preventDefault();
    const s = Math.max(1, Math.min(40, Number(slotNo) || 1));
    const now = nowIso();
    const rec: Recipe = {
      id: newId(),
      passportId: data?.passports[0]?.id ?? null,
      hmiSystem: "windows",
      slot: s,
      name: recipeName.trim() || `Ô nhớ ${s}`,
      values: { "kich-co": 16, "song-nen": 128, "canh-bien-dau": 30, "canh-bien-cuoi": 994, "cd-bo-nho": s },
      createdAt: now,
      updatedAt: now,
    };
    await getDb().recipes.put(rec);
    setBackupNotice(`✓ Đã lưu công thức "${rec.name}" vào Ô nhớ #${s} (Cđ bộ nhớ).`);
  }

  async function handleExportJson() {
    const bundle = await exportBackup(getDb());
    const blob = new Blob([serializeBundle(bundle)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(bundle);
    a.click();
    URL.revokeObjectURL(url);
    setBackupNotice(`✓ Đã xuất file sao lưu JSON (SHA-256: ${bundle.checksum.slice(0, 12)}…).`);
  }

  async function handleImportJsonFile(file: File | null) {
    if (!file) return;
    const parsed = await parseBackupJson(await file.text());
    if (!parsed.ok) {
      setBackupNotice(`[!] File JSON lỗi: ${parsed.errors.join("; ")}`);
      return;
    }
    const rep = await importBackup(getDb(), parsed.bundle, "merge");
    setBackupNotice(`✓ Nhập sao lưu thành công (merge): +${rep.inserted.passports ?? 0} Passport, +${rep.inserted.recipes ?? 0} Recipe.`);
  }

  async function handlePushCloudBackup() {
    const bundle = await exportBackup(getDb());
    const res = await pushBackup(bundle);
    if (isApiError(res)) {
      setBackupNotice(`Thông báo đồng bộ mây: ${res.message} (Dữ liệu đã an toàn 100% trên IndexedDB cục bộ).`);
    } else {
      setBackupNotice(`✓ Đã đồng bộ snapshot lên đám mây Supabase (ID: ${res.id.slice(0, 8)}…).`);
    }
  }

  async function handleAddAndUseSparePart(kind: "nap-xe" | "xuat-dung") {
    const db = getDb();
    const item = await upsertSparePartItem(db, {
      code: partCode,
      name: partName,
      unit: "cái",
      series: partCode.includes("LD") ? "LD" : partCode.includes("LT") ? "LT" : null,
      minOnVehicle: 2,
    });
    const res = await recordMovement(
      db,
      {
        itemId: item.id,
        kind,
        qty: Math.max(1, Number(moveQty) || 1),
        customerName: customerName || "Khách hàng hiện trường",
      },
      { allowWarnings: true },
    );
    if (res.ok) {
      setSpareMsg(`✓ Đã ghi nhận ${kind === "nap-xe" ? "Nạp lên xe" : "Xuất dùng"} ${moveQty} ${item.code}.`);
    }
  }

  async function handleCopyXuatLenh() {
    const db = getDb();
    const pending = await pendingXuatLenhMovements(db);
    const text = buildXuatLenhText({
      movements: pending,
      items: data?.items ?? [],
      technicianName: data?.technicianName ?? DEFAULT_TECHNICIAN_NAME,
    });
    await navigator.clipboard.writeText(text);
    setSpareMsg("✓ Đã sao chép văn bản Xuất lệnh vật tư theo chuẩn Base.vn!");
  }

  const memoryMap = buildWindowsMemoryMap(data?.recipes ?? []);

  return (
    <div className="space-y-6">
      <Tab5SubNav />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">Hồ sơ &amp; Biên bản</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">QR Machine Passport &amp; Đám mây 40 Ô nhớ</h1>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
            Hồ sơ vòng đời thiết bị theo Giờ hđ, chia sẻ QR ngoại tuyến nhiều khung và 40 ô Cđ bộ nhớ.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            id="btn-export-backup-json"
            onClick={handleExportJson}
            className="hp-touch rounded-md bg-[#0b4ea2] px-3.5 py-2 text-xs font-bold text-white"
          >
            ⬇ Tải Backup JSON
          </button>
          <label className="hp-touch inline-flex cursor-pointer items-center justify-center rounded-md border border-[var(--hp-border-strong)] px-3.5 py-2 text-xs font-bold">
            <span>⬆ Nhập JSON</span>
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => handleImportJsonFile(e.target.files?.[0] ?? null)}
            />
          </label>
          {!isCustomer ? (
            <button
              type="button"
              onClick={handlePushCloudBackup}
              className="hp-touch rounded-md border border-[#10b981] px-3.5 py-2 text-xs font-bold text-[#047857] dark:text-[#34d399]"
            >
              ☁ Đồng bộ Supabase
            </button>
          ) : null}
        </div>
      </div>

      {backupNotice ? (
        <div role="status" className="rounded-md border border-[#10b981] bg-[#10b981]/10 px-4 py-2.5 text-sm font-semibold">
          {backupNotice}
        </div>
      ) : null}

      {/* QR Share Modal */}
      {qrImages.length > 0 ? (
        <section className="hp-panel border-2 border-[#0b4ea2] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Mã QR chia sẻ ngoại tuyến: {qrTitle} ({qrImages.length} khung)</h2>
            <button
              type="button"
              onClick={() => setQrImages([])}
              className="hp-touch rounded border border-[var(--hp-border)] px-3 py-1 text-xs font-bold"
            >
              Đóng QR
            </button>
          </div>
          <div className="flex flex-wrap gap-4 justify-center">
            {qrImages.map((src, idx) => (
              <div key={idx} className="hp-keep-white rounded border border-[var(--hp-border)] bg-white p-2 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`Khung QR ${idx + 1}`} className="h-48 w-48" />
                <span className="mt-1 block text-xs font-bold text-[#0f172a]">
                  Khung {idx + 1}/{qrImages.length}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Create & List Passports */}
        <section aria-labelledby="passport-form-heading" className="hp-panel p-4 sm:p-5 space-y-4 lg:col-span-6">
          <h2 id="passport-form-heading" className="text-lg font-bold">
            1. Hồ sơ lý lịch máy (Machine Passport)
          </h2>

          {!isCustomer ? (
            <form onSubmit={handleCreatePassport} className="hp-subpanel p-3.5 space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="pp-model" className="block text-xs font-bold">Model máy:</label>
                  <input
                    id="pp-model"
                    type="text"
                    value={modelCode}
                    onChange={(e) => setModelCode(e.target.value)}
                    className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label htmlFor="pp-serial" className="block text-xs font-bold">Số Serial (S/N):</label>
                  <input
                    id="pp-serial"
                    type="text"
                    value={serial}
                    onChange={(e) => setSerial(e.target.value)}
                    className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="pp-customer" className="block text-xs font-bold">Nhà máy / Khách hàng:</label>
                  <input
                    id="pp-customer"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pp-hours" className="block text-xs font-bold">Giờ hoạt động (Giờ hđ):</label>
                  <input
                    id="pp-hours"
                    type="number"
                    value={operatingHours}
                    onChange={(e) => setOperatingHours(e.target.value)}
                    className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pp-maint" className="block text-xs font-bold">Mốc bảo dưỡng (h):</label>
                  <input
                    id="pp-maint"
                    type="number"
                    value={nextMaintHours}
                    onChange={(e) => setNextMaintHours(e.target.value)}
                    className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                id="btn-create-passport"
                className="hp-touch w-full rounded-md bg-[#0b4ea2] px-4 py-2 text-sm font-bold text-white hover:bg-[#083a7a]"
              >
                + Lưu Passport máy ngoại tuyến
              </button>
              {passportMsg ? <p className="text-xs font-bold text-[#10b981]">{passportMsg}</p> : null}
            </form>
          ) : null}

          <div className="space-y-2.5">
            {(data?.passports ?? []).length === 0 ? (
              <p className="text-sm text-[var(--hp-muted)]">Chưa có Passport nào trên thiết bị này.</p>
            ) : (
              (data?.passports ?? []).map((pp) => (
                <div key={pp.id} className="hp-subpanel p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="hp-mono text-base font-bold">{pp.modelCode}</strong>{" "}
                      <span className="hp-mono text-xs text-[var(--hp-muted)]">· S/N {pp.serial}</span>
                      <p className="text-sm font-semibold">{pp.customerName}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleShowPassportQr(pp)}
                      className="hp-touch rounded border border-[#0b4ea2] px-3 py-1.5 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
                    >
                      ⊞ Xuất QR máy
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="hp-num rounded bg-[#f59e0b]/15 px-2 py-0.5 font-bold text-[#b45309] dark:text-[#fcd34d]">
                      Giờ hđ: {(pp.operatingHours ?? 0).toLocaleString("vi-VN")} / {(pp.nextMaintenanceHours ?? 1500).toLocaleString("vi-VN")} h
                    </span>
                    {(pp.boardVersions ?? []).map((bv) => (
                      <span key={bv.board} className="rounded bg-[#10b981]/15 px-2 py-0.5 font-semibold text-[#047857] dark:text-[#34d399]">
                        ✓ {bv.board}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: 40-Slot Recipe Cloud */}
        <section aria-labelledby="recipe-cloud-heading" className="hp-panel p-4 sm:p-5 space-y-4 lg:col-span-6">
          <h2 id="recipe-cloud-heading" className="text-lg font-bold">
            2. Bảng 40 Ô nhớ Công thức (&ldquo;Cđ bộ nhớ&rdquo; 1–40)
          </h2>

          {!isCustomer ? (
            <form onSubmit={handleSaveQuickSlot} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="number"
                min={1}
                max={40}
                value={slotNo}
                onChange={(e) => setSlotNo(e.target.value)}
                aria-label="Số ô nhớ 1 đến 40"
                className="hp-touch hp-mono w-20 rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-center text-sm font-bold"
              />
              <input
                type="text"
                value={recipeName}
                onChange={(e) => setRecipeName(e.target.value)}
                placeholder="Tên công thức (VD: W240 sạch)"
                className="hp-touch flex-1 rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="hp-touch rounded-md bg-[#0b4ea2] px-3.5 py-1.5 text-xs font-bold text-white"
              >
                Ghi ô #{slotNo}
              </button>
            </form>
          ) : null}

          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8">
            {memoryMap.map((rec, i) => {
              const num = i + 1;
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => setSlotNo(String(num))}
                  title={rec ? `Ô ${num}: ${rec.name}` : `Ô ${num}: Trống`}
                  className={`hp-touch hp-num flex flex-col items-center justify-center rounded border p-1 text-xs font-bold ${
                    rec
                      ? "border-[#10b981] bg-[#10b981]/15 text-[#047857] dark:text-[#34d399]"
                      : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-muted)]"
                  }`}
                >
                  <span>{num}</span>
                  <span className="text-[9px] font-normal">{rec ? "Có CT" : "Trống"}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Vehicle Spare Parts Log (Internal Staff Only) */}
      {!isCustomer ? (
        <section aria-labelledby="spare-parts-heading" className="hp-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="spare-parts-heading" className="text-lg font-bold">
                3. Nhật ký Vật tư mang theo xe &amp; Xuất lệnh Base.vn
              </h2>
              <p className="text-sm text-[var(--hp-muted)]">
                Quản lý tồn van LD (BS/BF), van LT (RC), lõi lọc 1 µm và sao chép văn bản sang quy trình <code className="hp-mono">xuatlenhcotbdphp-6107</code>.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyXuatLenh}
              className="hp-touch rounded-md bg-[#0b4ea2] px-4 py-2 text-xs font-bold text-white"
            >
              📋 Sao chép văn bản Xuất lệnh Base.vn
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <input
              type="text"
              value={partCode}
              onChange={(e) => setPartCode(e.target.value)}
              placeholder="Mã VT (VAN-LD-01)"
              className="hp-touch hp-mono rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
            />
            <input
              type="text"
              value={partName}
              onChange={(e) => setPartName(e.target.value)}
              placeholder="Tên vật tư"
              className="hp-touch rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={1}
              value={moveQty}
              onChange={(e) => setMoveQty(e.target.value)}
              placeholder="Số lượng"
              className="hp-touch hp-mono rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleAddAndUseSparePart("nap-xe")}
                className="hp-touch flex-1 rounded bg-[#047857] px-3 py-2 text-xs font-bold text-white"
              >
                + Nạp xe
              </button>
              <button
                type="button"
                onClick={() => handleAddAndUseSparePart("xuat-dung")}
                className="hp-touch flex-1 rounded bg-[#b45309] px-3 py-2 text-xs font-bold text-white"
              >
                − Xuất dùng
              </button>
            </div>
          </div>

          {spareMsg ? <p className="text-xs font-bold text-[#10b981]">{spareMsg}</p> : null}

          {(data?.stock ?? []).length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(data?.stock ?? []).map((line) => (
                <div key={line.item.id} className="hp-subpanel flex items-center justify-between p-3 text-sm">
                  <div>
                    <strong className="hp-mono font-bold">{line.item.code}</strong>
                    <span className="block text-xs text-[var(--hp-muted)]">{line.item.name}</span>
                  </div>
                  <span
                    className={`hp-num text-base font-bold ${
                      line.negative ? "text-[#ef4444]" : line.belowMin ? "text-[#f59e0b]" : "text-[#10b981]"
                    }`}
                  >
                    Tồn: {line.onHand} {line.item.unit}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
