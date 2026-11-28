"use client";

import Link from "next/link";
import { COMPANY } from "@/data";
import { SETTING_KEYS } from "@/lib/db";
import { computeVehicleStock } from "@/lib/spare-parts-log";
import { formatDateVi } from "@/lib/text";
import { BaseLinkList } from "../BaseLinks";
import { useLive, useMounted, useOnline, useSetting } from "../hooks";
import { Icon, type IconName } from "../icons";
import { Card, LinkButton, Notice } from "../ui";

const QUICK: { href: string; label: string; desc: string; icon: IconName }[] = [
  { href: "/hieu-chinh", label: "Hiệu chỉnh", desc: "Wizard HMI Windows / Linux", icon: "sliders" },
  { href: "/tinh-mau", label: "Tính mẫu", desc: "% lỗi, % sạch, % thu hồi", icon: "scale" },
  { href: "/e-form", label: "E-Form", desc: "7 biểu mẫu hiện trường", icon: "doc" },
  { href: "/passport", label: "Passport máy", desc: "Hồ sơ từng máy khách", icon: "id" },
  { href: "/vat-tu", label: "Vật tư trên xe", desc: "Tồn & Xuất lệnh", icon: "box" },
  { href: "/chan-doan", label: "Chẩn đoán", desc: "Err02–Err14, DIP, van", icon: "pulse" },
];

function Stat({ label, value, href, warn }: { label: string; value: string | number; href: string; warn?: boolean }) {
  return (
    <Link href={href} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 hover:border-brand/50">
      <span className={warn ? "text-2xl font-bold text-amber-700" : "text-2xl font-bold text-slate-900"}>{value}</span>
      <span className="text-sm text-slate-600">{label}</span>
    </Link>
  );
}

export function HomeScreen() {
  const online = useOnline();
  const [tech] = useSetting<string>(SETTING_KEYS.technicianName, "");
  const [lastBackup, , backupLoaded] = useSetting<string | null>(SETTING_KEYS.lastBackupAt, null);
  const mounted = useMounted();
  const stats = useLive(async (db) => {
    const [passports, drafts, items, movements] = await Promise.all([
      db.passports.count(),
      db.eforms.where("status").equals("nhap").count(),
      db.sparePartItems.toArray(),
      db.sparePartMovements.toArray(),
    ]);
    const stock = computeVehicleStock(items, movements);
    return { passports, drafts, lowStock: stock.filter((s) => s.belowMin || s.negative).length };
  });

  const backupOld = mounted && backupLoaded && (!lastBackup || Date.now() - Date.parse(lastBackup) > 7 * 24 * 3600 * 1000);

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl bg-gradient-to-br from-brand to-brand-dark p-5 text-white shadow">
        <p className="min-h-6 text-white/85">{mounted ? formatDateVi(new Date().toISOString()) : ""}</p>
        <h1 className="text-2xl font-bold">Xin chào{tech ? `, ${tech}` : ""}</h1>
        <p className="mt-1 text-white/90">
          {online ? "Đang online — Trợ lý AI và đồng bộ sẵn sàng." : "Đang offline — mọi chức năng hiện trường vẫn dùng được."}
        </p>
        {!tech && (
          <Link href="/cai-dat" className="mt-3 inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4">
            Cài tên kỹ thuật viên <Icon name="chevronRight" size={18} />
          </Link>
        )}
      </section>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Passport máy" value={stats?.passports ?? "…"} href="/passport" />
        <Stat label="E-Form nháp" value={stats?.drafts ?? "…"} href="/e-form" />
        <Stat label="Vật tư cần nạp" value={stats?.lowStock ?? "…"} href="/vat-tu" warn={(stats?.lowStock ?? 0) > 0} />
      </div>

      {backupOld && (
        <Notice level="warning" title={lastBackup ? `Lần sao lưu gần nhất: ${formatDateVi(lastBackup)}` : "Chưa sao lưu lần nào"}>
          Dữ liệu chỉ nằm trên máy này. <Link href="/sao-luu" className="font-semibold underline">Sao lưu ngay</Link>.
        </Notice>
      )}

      <section aria-labelledby="tac-vu-nhanh">
        <h2 id="tac-vu-nhanh" className="mb-2 text-lg font-semibold">
          Tác vụ nhanh
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {QUICK.map((q) => (
            <Link
              key={q.href}
              href={q.href}
              className="flex min-h-24 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-brand/60 hover:bg-brand-50"
            >
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-50 text-brand">
                <Icon name={q.icon} />
              </span>
              <span className="font-semibold text-slate-900">{q.label}</span>
              <span className="text-sm text-slate-600">{q.desc}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card title="Quy trình Base.vn">
          <BaseLinkList />
          <p className="mt-2 text-sm text-slate-600">
            Chưa có tiền tố URL Base Workflow ⇒ app hiện slug để sao chép. Cài tiền tố tại{" "}
            <Link href="/cai-dat" className="font-semibold text-brand underline">
              Cài đặt
            </Link>
            .
          </p>
        </Card>

        <Card title={COMPANY.legalName}>
          <dl className="grid grid-cols-1 gap-2">
            <div>
              <dt className="text-sm text-slate-600">Địa chỉ</dt>
              <dd>{COMPANY.address}</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">Mã số thuế</dt>
              <dd className="font-mono">{COMPANY.taxCode}</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">Website</dt>
              <dd>
                <a href={COMPANY.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">
                  {COMPANY.website}
                </a>
              </dd>
            </div>
          </dl>
          <LinkButton href={COMPANY.hotlineTel} icon="phone" variant="primary" className="mt-3 w-full">
            Hotline {COMPANY.hotline}
          </LinkButton>
        </Card>
      </div>
    </div>
  );
}
