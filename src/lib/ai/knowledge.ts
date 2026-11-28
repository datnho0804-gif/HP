/**
 * Cơ sở tri thức cho AI — dựng TẤT ĐỊNH từ src/data (không timestamp, thứ tự cố định)
 * để prompt caching hoạt động: cùng dữ liệu ⇒ cùng chuỗi byte.
 */
import {
  BASE_LINKS,
  COMPANY,
  DIP_SWITCH_RULES,
  EFORM_DEFINITIONS,
  HMI_CODE_RANGE,
  HMI_PROFILES,
  INVERTER_FAULTS_INOVANCE,
  MACHINES,
  PENDING,
  VALVE_PART_RULES,
} from "@/data";
import type { HmiControl, HmiProfile, SpecEntry } from "@/types/contracts";

function specLine(s: SpecEntry): string {
  const value =
    s.status === "discrepancy"
      ? `[DISCREPANCY] ${(s.alternatives ?? []).join(" vs ")}${s.unit ? ` ${s.unit}` : ""}`
      : s.value === null
        ? PENDING
        : `${s.value}${s.unit ? ` ${s.unit}` : ""}`;
  return `${s.label}: ${value}${s.note ? ` (${s.note})` : ""}`;
}

function controlLines(list: HmiControl[], depth = 0): string[] {
  const out: string[] = [];
  for (const c of list) {
    const parts = [`"${c.label}"`, `[${c.kind}]`];
    if (c.default !== undefined) parts.push(`mặc định ${String(c.default)}${c.unit ? ` ${c.unit}` : ""}`);
    if (c.range) parts.push(`dải ${c.range.min}–${c.range.max}`);
    if (c.options?.length) parts.push(`lựa chọn: ${c.options.map((o) => (o.note ? `${o.label} (${o.note})` : o.label)).join(" / ")}`);
    if (c.references?.length) parts.push(`tham chiếu: ${c.references.map((r) => `${r.value} ${r.label}`).join(", ")}`);
    if (c.note) parts.push(`— ${c.note}`);
    out.push(`${"  ".repeat(depth)}- ${parts.join(" ")}`);
    if (c.children) out.push(...controlLines(c.children, depth + 1));
  }
  return out;
}

function profileSection(p: HmiProfile): string[] {
  const lines = [`### ${p.title}`, `Áp dụng: ${p.appliesTo}`, ...controlLines(p.controls)];
  lines.push(`Wizard (${p.wizard.status === "pending" ? "luồng đề xuất" : "đã xác nhận"}):`);
  for (const s of p.wizard.steps) lines.push(`  ${s.title}: ${s.description}`);
  for (const k of p.wizard.skipCommands) lines.push(`  Lệnh "${k.phrase}": ${k.note}`);
  lines.push(
    p.memory.kind === "slots"
      ? `Bộ nhớ công thức: "${p.memory.label}" ${p.memory.count} ô.`
      : `Bộ nhớ công thức: danh sách "${p.memory.label}" đặt tên + nút "${p.memory.addLabel}".`,
  );
  lines.push(
    p.remote.kind === "vnc"
      ? `Hỗ trợ từ xa: nút "${p.remote.buttonLabel}" (VNC) — ${p.remote.note}`
      : `Hỗ trợ từ xa: "${p.remote.menuLabel}" — IP mặc định ${p.remote.defaultIp}, mật khẩu ${p.remote.defaultPassword}.`,
  );
  return lines;
}

let cached: string | null = null;

export function buildKnowledgeBase(): string {
  if (cached) return cached;
  const lines: string[] = [
    "# CƠ SỞ TRI THỨC HOPPHAT TECHOPS PRO v2",
    `Quy tắc dữ liệu: thông số chưa có nguồn ghi "${PENDING}"; nguồn mâu thuẫn gắn cờ [DISCREPANCY]; điểm cần xác nhận gắn [CẦN XÁC NHẬN]; mục "tham chiếu hãng" phải đối chiếu đúng model thiết bị.`,
    "",
    "## Công ty",
    `${COMPANY.legalName} — ${COMPANY.address} — MST ${COMPANY.taxCode} — Hotline ${COMPANY.hotline} — ${COMPANY.website}`,
    "",
    "## Quy trình Base.vn",
    ...BASE_LINKS.map((l) => `- ${l.label}: ${l.url ?? l.slug}`),
    "",
    "## Danh mục máy ngành điều",
  ];
  for (const m of MACHINES) {
    const meta = [
      m.familyLabel,
      `HMI: ${m.hmiSystem ?? PENDING}`,
      `van: ${m.valveSeries ?? PENDING}`,
    ];
    lines.push(`- ${m.code} (${meta.join("; ")})`);
    for (const s of m.specs) lines.push(`  · ${specLine(s)}`);
    for (const f of m.flags) lines.push(`  · ${f.message}`);
    if (m.specs.length === 0 && m.note) lines.push(`  · ${m.note}`);
  }
  lines.push(`- Mã HMI máy BS/BF: ${HMI_CODE_RANGE.from} … ${HMI_CODE_RANGE.to} (${HMI_CODE_RANGE.note})`);

  lines.push("", "## HMI — 2 hệ", ...profileSection(HMI_PROFILES.windows), "", ...profileSection(HMI_PROFILES.linux));

  lines.push("", "## Mã lỗi biến tần Inovance");
  for (const f of INVERTER_FAULTS_INOVANCE) {
    lines.push(`- ${f.code}: ${f.name}${f.status === "reference" ? " (tham chiếu hãng)" : ""}`);
    if (f.causes.length) lines.push(`  Nguyên nhân thường gặp: ${f.causes.join("; ")}`);
    if (f.checks.length) lines.push(`  Kiểm tra: ${f.checks.join("; ")}`);
  }
  lines.push(`Ghi chú: ${INVERTER_FAULTS_INOVANCE[0]?.note ?? ""}`);

  lines.push("", "## DIP Switch & phụ tùng van");
  for (const r of DIP_SWITCH_RULES) lines.push(`- Bo ${r.board}: ${r.meaning}. ${r.note ?? ""}`);
  for (const v of VALVE_PART_RULES) lines.push(`- ${v.label}. ${v.note ?? ""}`);

  lines.push("", "## E-Forms");
  for (const d of Object.values(EFORM_DEFINITIONS)) lines.push(`- ${d.title} → Base.vn: ${d.baseLinkKey ?? "—"}`);

  cached = lines.join("\n");
  return cached;
}

/** Danh sách nhãn HMI rút gọn để Vision phân biệt Windows ↔ Linux. */
export function buildHmiLabelHints(): string {
  const labels = (p: HmiProfile) => {
    const out: string[] = [];
    const walk = (list: HmiControl[]) => {
      for (const c of list) {
        out.push(c.label);
        if (c.children) walk(c.children);
      }
    };
    walk(p.controls);
    return out.join(", ");
  };
  return [
    `HMI Windows (RC/BS/BF đời cũ) có các nhãn: ${labels(HMI_PROFILES.windows)}.`,
    `HMI Linux (AMD NY3 đời mới) có các nhãn: ${labels(HMI_PROFILES.linux)}.`,
  ].join("\n");
}
