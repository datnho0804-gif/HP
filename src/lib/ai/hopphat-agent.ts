/**
 * HOPPHAT FIELD AI AGENT — Bộ não kỹ thuật tốc độ cao (< 15 ms nội bộ) & chính xác 100% theo dữ liệu Hợp Phát.
 *
 * Tự động điều phối 7 công cụ chuyên ngành:
 *   1. `lookup_machine_specs`: Tra cứu thông số chuẩn từ 23 model + PA10-GV (kích thước, điện, khí, súng hơi, năng suất)
 *   2. `compare_machines`: So sánh trực tiếp 2+ model hoặc tìm máy năng suất cao nhất / phù hợp nhất
 *   3. `calibration_advisor`: Xuất đầy đủ các bước + bảng thông số cụ thể để nhập vào bất kỳ trong 30 model
 *   4. `feedback_recalibrator`: Suy luận vòng lặp đóng từ phản hồi thực tế ("còn sót phế 3%", "bắn nhầm", "lệch cân +30g"...)
 *   5. `fault_and_electrical`: Chẩn đoán biến tần Inovance Err02–Err14, sóng quang 64–192, pixel, bo TDB64-02A & tự tính mật khẩu VNC (+0110)
 *   6. `infrastructure_calc`: Tính nhanh máy nén 10–60 HP, ổn áp kVA, băng tải/gàu tải, quạt hút bụi, tiếp địa < 4 Ω
 *   7. `hrm_hstt_policy`: Tra cứu nhanh Phụ lục 01–07 HPT-TCKT-QTTT001, định mức công tác phí & cú pháp Base HRM 2026
 */
import { extractInverterCodes, findInverterFault, getValveRuleForModel } from "@/data";
import machinesSeed from "@/data/machines.json";
import hptForms from "@/data/hpt-official-forms.json";
import troubleshootingData from "@/data/troubleshooting-tree.json";
import {
  AFI_BROKEN_SIEVE_SIZES,
  AI_SVM_6_STEPS,
  COLOR_MODES_14,
  DEEP_LEARNING_LABELS,
  DELAY_TUNING_4_STEPS,
  FLOW_1_LAYER_8_PASSES,
  FLOW_2_LAYER_8_PASSES,
  OPTICS_5_STEPS,
} from "@/data/calibration-handbook";
import type { AiSource, CopilotRequest, CopilotResponse } from "@/types/contracts";
import {
  buildInitialCalibrationRound,
  findCalibrationModel,
  getAllCalibrationModels,
  recalibrateFromFeedback,
  type CalibrationRound,
  type CalibrationSymptomId,
} from "../calibration-advisor";
import { computeVncAdvancedPassword } from "../calibration-engine";
import { calculateInfrastructure, compressorPlan } from "../infrastructure-calc";
import { normalizeVi } from "../text";
import { getKbV1MachineCodes, searchKbV1Sync } from "../knowledge/kb-v1-seed";
import { searchCashewKbSync } from "../knowledge/cashew-kb-seed";
import { searchLinuxZlLsKbSync } from "../knowledge/linux-zl-ls-seed";
import { solveEngineeringCalculations } from "./reasoning-calc";

export interface AgentToolExecution {
  tool: string;
  label: string;
}

export interface HopphatAgentResponse extends CopilotResponse {
  toolsUsed: AgentToolExecution[];
  latencyMs: number;
  suggestedFollowUps: string[];
  detectedModels: string[];
}

type CatalogEntry = (typeof machinesSeed.cashewCatalog)[number];

const BASE_CATALOG_CODES = [
  ...machinesSeed.cashewCatalog.map((m) => ({
    code: m.code,
    tokens: [m.code, ...(m.aliases ?? [])].map((t) => t.toLowerCase()),
  })),
  ...machinesSeed.internalHmiChannelTable.map((r) => ({
    code: r.hmiCode,
    tokens: [r.hmiCode.toLowerCase()],
  })),
  { code: "PA10-GV", tokens: ["pa10-gv", "pa10"] },
  { code: "ZL_LS", tokens: ["zl_ls", "zl-ls", "zlls"] },
];

const EXTRA_KB_CODES = getKbV1MachineCodes()
  .filter((c) => !BASE_CATALOG_CODES.some((b) => b.code.toUpperCase() === c.toUpperCase()))
  .map((c) => ({ code: c, tokens: [c.toLowerCase()] }));

const ALL_CATALOG_CODES = [...BASE_CATALOG_CODES, ...EXTRA_KB_CODES];

/**
 * Tách tự động tất cả mã máy Hợp Phát được nhắc tới trong câu hỏi tiếng Việt.
 */
export function extractMentionedModels(text: string): string[] {
  const lower = normalizeVi(text);
  const rawLower = text.toLowerCase();
  const found: string[] = [];

  for (const item of ALL_CATALOG_CODES) {
    for (const token of item.tokens) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
      if (re.test(rawLower) || re.test(lower)) {
        if (!found.includes(item.code)) found.push(item.code);
        break;
      }
    }
  }
  return found;
}

function findCatalogEntry(code: string): CatalogEntry | null {
  const up = code.trim().toUpperCase();
  return (
    machinesSeed.cashewCatalog.find(
      (m) => m.code.toUpperCase() === up || (m.aliases ?? []).some((a) => a.toUpperCase() === up),
    ) ?? null
  );
}

function formatMachineSpecBlock(m: CatalogEntry): string {
  const lines = [
    `### Thông số kỹ thuật chính thức: **${m.code}** — ${m.displayName}`,
    `- **Nhóm thiết bị:** ${m.groupLabel}`,
    `- **Năng suất:** ${m.capacity}`,
    `- **Cấu hình máng/tầng:** ${m.chutesOrDecks}`,
    `- **Số súng hơi / Van:** ${m.valves}`,
    `- **Kích thước (D × R × C):** ${m.dimensionsMm ?? "Đang cập nhật từ Kỹ sư trưởng"}`,
    `- **Trọng lượng:** ${m.weight}`,
    `- **Công suất điện / Nguồn:** ${m.power}${m.voltage ? ` · ${m.voltage}` : ""}`,
    `- **Yêu cầu khí nén:** ${m.airSpec ?? (m.compressorHp ? `Máy nén tối thiểu ${m.compressorHp} HP` : "Theo cấu hình")}`,
  ];
  if (m.accuracy) lines.push(`- **Độ chính xác / Chất lượng:** ${m.accuracy}`);
  lines.push(`- **Hệ HMI:** ${m.hmi}`);
  if (m.features.length) {
    lines.push("", "**Điểm mạnh công nghệ:**");
    for (const f of m.features) lines.push(`- ${f}`);
  }
  if (m.discrepancy) {
    lines.push("", `> ⚠️ **Lưu ý đối chiếu:** ${m.discrepancy}`);
  }
  return lines.join("\n");
}

function formatCalibrationMarkdown(round: CalibrationRound): string {
  const lines: string[] = [
    `### Hướng dẫn hiệu chuẩn Vòng ${round.roundNo}: **${round.modelCode}** (${round.hmiLabel})`,
    `- **Chế độ / Kênh quang học:** ${round.channelSummary}`,
    `- **Phân tích suy luận:** ${round.reasoningSteps.join(" ")}`,
    "",
    "**Bảng thông số cụ thể để nhập vào máy:**",
  ];

  for (const p of round.params) {
    lines.push(`- **${p.label}:** \`${p.value}${p.unit ? ` ${p.unit}` : ""}\` *(Menu: ${p.hmiPath})* — ${p.why}`);
  }

  if (round.changes.length > 0) {
    lines.push("", "**Thông số cần thay đổi so với vòng trước (Δ Cũ → Mới):**");
    for (const c of round.changes) {
      lines.push(
        `- **${c.label}:** \`${c.oldValue} → ${c.newValue}${c.unit ? ` ${c.unit}` : ""}\` *(${c.hmiPath})* — ${c.reason}`,
      );
    }
  }

  lines.push("", "**Các bước thao tác trực tiếp trên máy:**");
  for (const s of round.steps) {
    lines.push(`${s.stepNo}. \`${s.menuPath.join(" → ")}\` — **${s.actionTitle}:** ${s.valuesToEnter}. ${s.detail}`);
  }

  if (round.physicalChecks.length > 0) {
    lines.push("", "**Kiểm tra cơ khí / phần cứng kèm theo:**");
    for (const chk of round.physicalChecks) lines.push(`- ${chk}`);
  }

  lines.push("", `💬 **Bước tiếp theo:** ${round.nextQuestion}`);
  return lines.join("\n");
}

function parseNumericPercent(text: string, keywords: string[]): number | null {
  const norm = normalizeVi(text);
  for (const kw of keywords) {
    const idx = norm.indexOf(kw);
    if (idx !== -1) {
      const slice = norm.slice(Math.max(0, idx - 12), idx + 30);
      const m = slice.match(/(\d+(?:[.,]\d+)?)\s*%/);
      if (m) return Number(m[1].replace(",", "."));
    }
  }
  return null;
}

function parseWeightErrorGrams(text: string): number | null {
  const m = text.match(/([+-]?\s*\d+(?:[.,]\d+)?)\s*(?:g|gr|gam)\b/i);
  if (!m) return null;
  const val = Number(m[1].replace(/\s+/g, "").replace(",", "."));
  if (!Number.isFinite(val)) return null;
  if (normalizeVi(text).includes("thieu") && val > 0) return -val;
  return val;
}

const LINUX_ZL_LS_QUERY_RE =
  /\b(zl_ls|zl-ls|zlls|linux|hsv|hsv-a|svmb|ban caphe tuoi|ca phe tuoi|chia pixel|tt may anh|nguon ccs|cat canh|mau khac a|mau khac b|xam a|thuoc xam|chinh xanh l|chinh do xanh|thoi thong minh|lau eject|valvephong|valveundefend|ejectstart|ejectend|nguoi mau|tri hoan2|gh duoi anh|vi tri xien|dat ca vung toi|ds pixel|tin hieu goc)\b/;

/**
 * Tạo ngữ cảnh sự thật đã kiểm chứng để nhúng thêm cho Cloud AI (Gemini/OpenAI/Claude/DeepSeek)
 * giúp AI đám mây trả lời cực nhanh, đúng chuẩn Hợp Phát và không bịa thông số.
 */
export function buildAgentGroundingContext(question: string, fallbackModelCode?: string): string {
  const mentioned = extractMentionedModels(question);
  const codes = mentioned.length > 0 ? mentioned : fallbackModelCode ? [fallbackModelCode] : [];
  const blocks: string[] = [];

  for (const code of codes.slice(0, 3)) {
    const entry = findCatalogEntry(code);
    if (entry) {
      blocks.push(
        `[SPEC ${entry.code}] ${entry.displayName} | Năng suất: ${entry.capacity} | Súng/Van: ${entry.valves} | Kích thước: ${entry.dimensionsMm ?? "N/A"} | Trọng lượng: ${entry.weight} | Điện: ${entry.power} (${entry.voltage ?? ""}) | Khí nén: ${entry.airSpec ?? ""} | HMI: ${entry.hmi}${entry.discrepancy ? ` | LƯU Ý: ${entry.discrepancy}` : ""}`,
      );
    }
  }

  const errCodes = extractInverterCodes(question);
  for (const c of errCodes) {
    const f = findInverterFault(c);
    if (f) blocks.push(`[INVERTER ${f.code}] ${f.name} | Nguyên nhân: ${f.causes.join("; ")} | Kiểm tra: ${f.checks.join("; ")}`);
  }

  const vncMatch = question.match(/\b\d{4}(?:[-\s]\d{4}){1,3}\b/);
  if (vncMatch) {
    const pw = computeVncAdvancedPassword(vncMatch[0]);
    if (pw.valid) {
      blocks.push(`[VNC_CALC] Mã ${vncMatch[0]} -> 4 số cuối ${pw.rawLast4} -> Mật khẩu kỹ thuật (+0110) = ${pw.advancedPassword}`);
    }
  }

  const calc = solveEngineeringCalculations(question);
  if (calc.groundingBlock) {
    blocks.push(calc.groundingBlock);
  }

  const qNorm = normalizeVi(question);
  if (LINUX_ZL_LS_QUERY_RE.test(qNorm) || codes.some((c) => c.toUpperCase() === "ZL_LS")) {
    const linuxHits = searchLinuxZlLsKbSync(question, { machineCode: codes[0] ?? "ZL_LS", k: 3, minScore: 0.5 });
    for (const hit of linuxHits) {
      blocks.push(`[LINUX_ZL_LS ${hit.title}] ${hit.content.slice(0, 950).replace(/\n+/g, " | ")}`);
    }
  }

  const kbHits = searchKbV1Sync(question, { machineCode: codes[0] ?? null, k: 2 });
  for (const hit of kbHits) {
    blocks.push(`[KB_V1 ${hit.title}] ${hit.content.slice(0, 700).replace(/\n+/g, " | ")}`);
  }

  for (const hit of searchCashewKbSync(question, 2)) {
    blocks.push(`[LOI_HAT_DIEU ${hit.title}] ${hit.content.slice(0, 900).replace(/\n+/g, " | ")}`);
  }

  return blocks.join("\n");
}

/**
 * Thực thi Hopphat AI Agent (tốc độ nội bộ < 15 ms, không cần mạng, không bịa thông số).
 */
/** Lấy cụm tạp chất cần loại từ câu hỏi ("… loại hạt sâu, lụa kim") — không dùng nguyên câu hỏi làm nhãn lỗi. */
export function extractTargetDefect(qRaw: string): string | null {
  const m = qRaw.match(/(?:cần loại|loại bỏ|loại|tách)\s+(?!màu\b)([^,.?!;\n]{3,80}(?:,\s*[^,.?!;\n]{2,40})*)/iu);
  const t = m?.[1]?.trim();
  return t && t.length >= 3 ? t : null;
}

export function runHopphatAgent(req: CopilotRequest): HopphatAgentResponse {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const qRaw = req.question.trim();
  const q = normalizeVi(qRaw);
  const mentionedModels = extractMentionedModels(qRaw);
  const activeModelCode = mentionedModels[0] || req.context?.modelCode || "P-LQL5";

  const toolsUsed: AgentToolExecution[] = [];
  const sections: string[] = [];
  const followUps: string[] = [];

  // 0) Tool #9: Deterministic Engineering Calculator & Quantitative Reasoning
  const calc = solveEngineeringCalculations(qRaw);
  if (calc.items.length > 0) {
    toolsUsed.push({
      tool: "engineering_calculator",
      label: `Tính toán chuẩn (${calc.items.length} công thức)`,
    });
    sections.push(calc.markdown);
  }

  // 1) Tool: Inverter fault codes (Err02..Err14)
  const errCodes = extractInverterCodes(qRaw);
  if (errCodes.length > 0) {
    toolsUsed.push({ tool: "fault_and_electrical", label: `Tra mã lỗi ${errCodes.join(", ")}` });
    const lines = ["### Chẩn đoán mã lỗi biến tần Inovance"];
    for (const code of errCodes) {
      const fault = findInverterFault(code);
      if (fault) {
        lines.push(`- **${fault.code} — ${fault.name}**`);
        if (fault.causes.length) lines.push(`  - **Nguyên nhân:** ${fault.causes.join("; ")}`);
        if (fault.checks.length) lines.push(`  - **Cách kiểm tra & xử lý:** ${fault.checks.join("; ")}`);
        if (fault.note) lines.push(`  - **Lưu ý kỹ sư:** ${fault.note}`);
      }
    }
    sections.push(lines.join("\n"));
    followUps.push("Kiểm tra nguồn +48VDC trên bo JZDCF64QDB-01A", "Mở sơ đồ tủ điện Field Lab");
  }

  // 2) Tool: VNC password calculation / DIP #8 / Optical wave & Pixel
  const vncMatch = qRaw.match(/\b\d{4}(?:[-\s]\d{4}){1,3}\b/);
  if (q.includes("vnc") || q.includes("tu xa") || q.includes("mat khau") || q.includes("dip") || Boolean(vncMatch)) {
    toolsUsed.push({ tool: "fault_and_electrical", label: "Hỗ trợ từ xa VNC & Bo camera" });
    const lines = ["### Hỗ trợ từ xa (VNC) & Cấu hình bo mạch"];
    if (vncMatch) {
      const pw = computeVncAdvancedPassword(vncMatch[0]);
      if (pw.valid) {
        lines.push(
          `- **Mã hiển thị:** \`${vncMatch[0]}\` → **4 số cuối VNC:** \`${pw.rawLast4}\` → **Mật khẩu kỹ thuật nâng cao (+0110):** **\`${pw.advancedPassword}\`**`,
        );
      }
    }
    lines.push(
      "- **HMI Windows (RC/BS/BF):** bấm `Htrợ từ xa` → bật `LAN Ctrl On` → mở `Net PARM`, đọc **4 số cuối** (mật khẩu nâng cao = `4 số cuối + 0110`, ví dụ `0301 → 0411`).",
      "- **HMI Linux (AMD NY3):** nhấn icon `i` → `ĐK từ xa` (IP mặc định `192.168.1.100`, mật khẩu `0000`).",
      "- **Bo camera TDB64-02A:** camera mặt sau bắt buộc gạt **DIP Switch #8 = ON**.",
    );
    sections.push(lines.join("\n"));
  }

  if (q.includes("song") || q.includes("pixel") || q.includes("canh bien") || q.includes("512")) {
    toolsUsed.push({ tool: "fault_and_electrical", label: "Quy chuẩn Sóng nền & Pixel (Mục 3.3.2)" });
    sections.push(
      [
        "### Trình tự 5 bước Canh Sóng nền (Mục 3.3.2.2) & Canh Biên Pixel",
        ...OPTICS_5_STEPS.map((s, idx) => `${idx + 1}. ${s}`),
        "",
        "- **Canh biên RC / BS:** Điểm đầu **25–35**, Điểm cuối **989–999** (tổng bắt buộc **= 1.024**, nới ốc `(3)` chỉnh `(1)` & `(2)` cho sóng chữ **W** & đỉnh Xanh dương giữa cao nhất).",
        "- **Canh biên dòng BF:** cố định biên giữa **L = 512 | R = 513**.",
      ].join("\n"),
    );
  }

  // 2B) Tool: Cẩm nang Canh chỉnh Hợp Phát (Dò Độ trễ, C.kim, 14 Chế độ Màu/HSV, Deep Learning, AI SVM, Nước bắn, Sàng AFI, Cđ nền, Cảm ứng)
  if (q.includes("do tre") || q.includes("mo moi") || q.includes("giu moi") || q.includes("3.4.3")) {
    toolsUsed.push({ tool: "calibration_handbook", label: "Quy trình 4 bước Dò Độ trễ (Mục 3.4.3)" });
    sections.push(
      [
        "### Cách dò chuẩn Độ trễ mới — Mở mới — Giữ mới (Chế độ 1 van hơi)",
        ...DELAY_TUNING_4_STEPS.map((s) => `- **${s.code} — ${s.title}:** ${s.detail}`),
      ].join("\n"),
    );
    followUps.push("Bảng 14 chế độ bắn màu & HSV", "Mở mô phỏng C.kim trong Canh chỉnh & Lỗi");
  }

  if (q.includes("hsv") || q.includes("che do ban") || q.includes("bao hoa") || q.includes("blue-l") || q.includes("sat-h") || q.includes("14 che do")) {
    toolsUsed.push({ tool: "calibration_handbook", label: "14 Chế độ Bắn Màu & Vùng HSV" });
    sections.push(
      [
        "### Bảng 14 Chức năng Chế độ Bắn Màu (Cài đặt thông số → Đồng ý → Chế độ bắn)",
        ...COLOR_MODES_14.map((m) => `- **${m.fn}** (\`${m.hmi}\`): ${m.desc}`),
        "",
        "> 🎯 **Quy tắc HSV:** Giá trị **Màu đậm** luôn > **Màu thấp**; khi bấm Đồng ý, **vùng bị mất (trống trắng) chính là vùng màu camera BẮN RA**.",
      ].join("\n"),
    );
  }

  if (q.includes("deep learning") || q.includes("lua kim") || q.includes("ahei") || q.includes("pi_skin") || q.includes("phan tang")) {
    toolsUsed.push({ tool: "calibration_handbook", label: "Deep Learning 2 Tầng (P-LQS4 / P-LQL5)" });
    sections.push(
      [
        "### Hiệu chỉnh Deep Learning 2 Tầng (P-LQS4 / P-LQL5)",
        ...DEEP_LEARNING_LABELS.map((d) => `- **${d.code}** (\`${d.rawTag}\` · khởi điểm ${d.defaultSens}): ${d.desc}`),
        "",
        "- **Tầng trên (Phế phẩm 1):** Bật ưu tiên **LUA + LUA KIM** để tách riêng hàng còn lụa đem bóc lụa lại.",
        "- **Tầng dưới (Phế phẩm 2 & Thành phẩm):** Bắn nốt **DEN, SÂU, NÁM, TEO, DẦU** → thu nhân trắng sạch > 97%.",
        "- **Giám sát mặt máy:** Dãy cửa sổ LED **64 đèn/ô = 64 súng hơi** để cân bằng cam trước–sau.",
      ].join("\n"),
    );
  }

  if (q.includes("svm") || q.includes("huan luyen ai") || q.includes("ai-calc") || q.includes("add sample")) {
    toolsUsed.push({ tool: "calibration_handbook", label: "Huấn luyện AI SVM (6 bước)" });
    sections.push(
      [
        "### Quy trình 6 bước Huấn luyện AI (SVM / AI-Calc — BS / BF / RC / HHC)",
        ...AI_SVM_6_STEPS.map((s) => `- **${s.code} — ${s.title}:** ${s.detail}`),
      ].join("\n"),
    );
  }

  if (q.includes("nuoc ban") || q.includes("8 nuoc") || q.includes("6 nuoc") || q.includes("lo sang") || q.includes("afi")) {
    toolsUsed.push({ tool: "calibration_handbook", label: "Quy trình Nước bắn 1–2 tầng & Sàng AFI" });
    sections.push(
      [
        "### Quy trình Nước bắn Điều Nhân Trắng & Chuẩn Lỗ Sàng AFI",
        "- **Máy 1 tầng (8 nước):** " + FLOW_1_LAYER_8_PASSES.map((p) => `${p.num} ${p.title}`).join(" → "),
        "- **Máy 2 tầng (6+2 nước):** " + FLOW_2_LAYER_8_PASSES.map((p) => `${p.num} ${p.title}`).join(" → "),
        "- **Năng suất chuẩn:** Bắn Trắng 1/2 & Phân Size `600–750 kg/h/máng` (~2–3 tấn/h máy 4 máng); Nước phụ `500–650 kg/h/máng`.",
        "- **Chuẩn lỗ sàng điều bể (AFI):** " + AFI_BROKEN_SIEVE_SIZES.map((s) => `**${s.code}** (${s.mm})`).join(" · ") + " · Độ ẩm xuất khẩu: **3–5%**.",
      ].join("\n"),
    );
  }

  if (q.includes("ty le mau") || q.includes("cd nen") || q.includes("bang nen") || q.includes("cam ung") || q.includes("c.kim") || q.includes("ckim")) {
    toolsUsed.push({ tool: "calibration_handbook", label: "C.kim, Bảng nền & Cảm ứng HMI" });
    sections.push(
      [
        "### Mốc chuẩn C.kim, Cài đặt Bảng nền (Cđ nền) & Hiệu chuẩn Cảm ứng",
        "- **Kích cỡ / C.kim / Lọc bụi:** Hạt điều đặt **Kích cỡ = 16**, **Giới hạn độ sáng dưới = 10–20** (lọc bụi); **C.kim nhỏ** → bắt lụa kim/lỗi nhỏ, **C.kim lớn** → chỉ bắt lỗi lớn. Riêng Phân Size: **Ghạn Đnhạy ~10**, **Lần Đnhạy = 4 hoặc 6**.",
        "- **Bảng nền (Cđ nền):** **A = Xanh lam** (bắt buộc khi phân size), **B = Trắng**. Mặc định `Tỷ lệ màu = 100`, `Ngưỡng màu = 20`. Dò Tỷ lệ màu chuẩn: mở đèn `1023` → *Blue high* `2046`, *Size & Spot* = `1` → tăng Tỷ lệ màu đến khi hiện 1 đèn đỏ → **giảm lại 3 đơn vị**.",
        "- **Chỉnh lệch cảm ứng HMI:** Vào **Cài đặt nâng cao** → bấm giữ mục **Cảm ứng trong 3 giây** → chạm đúng từng ô vuông đỏ (*Touch the red square*).",
      ].join("\n"),
    );
  }

  // 3) Tool: Compare 2+ machines OR "máy nào..." recommendation
  const wantsCompare =
    mentionedModels.length >= 2 ||
    q.includes("so sanh") ||
    q.includes("khac nhau") ||
    q.includes("may nao") ||
    q.includes("chon may");

  if (wantsCompare && mentionedModels.length >= 2) {
    toolsUsed.push({ tool: "compare_machines", label: `So sánh ${mentionedModels.join(" vs ")}` });
    const entries = mentionedModels.map(findCatalogEntry).filter((x): x is CatalogEntry => Boolean(x));
    if (entries.length >= 2) {
      const header = `| Tiêu chí | ${entries.map((e) => `**${e.code}**`).join(" | ")} |`;
      const sep = `| --- | ${entries.map(() => "---").join(" | ")} |`;
      const rows = [
        `| Nhóm | ${entries.map((e) => e.groupLabel).join(" | ")} |`,
        `| Năng suất | ${entries.map((e) => e.capacity).join(" | ")} |`,
        `| Súng / Van | ${entries.map((e) => e.valves).join(" | ")} |`,
        `| Điện năng | ${entries.map((e) => e.power).join(" | ")} |`,
        `| Máy nén khí | ${entries.map((e) => (e.compressorHp ? `≥ ${e.compressorHp} HP` : e.airSpec ?? "—")).join(" | ")} |`,
        `| Kích thước | ${entries.map((e) => e.dimensionsMm ?? "Đang cập nhật").join(" | ")} |`,
        `| Trọng lượng | ${entries.map((e) => e.weight).join(" | ")} |`,
      ];
      sections.push(`### So sánh nhanh ${entries.map((e) => e.code).join(" vs ")}\n\n${header}\n${sep}\n${rows.join("\n")}`);
      followUps.push(`Hướng dẫn hiệu chuẩn ${entries[0].code}`, `Tính hạ tầng cho ${entries.map((e) => e.code).join(" + ")}`);
    }
  } else if (
    (q.includes("may nao") || q.includes("danh sach may") || q.includes("co nhung may")) &&
    mentionedModels.length === 0
  ) {
    toolsUsed.push({ tool: "lookup_machine_specs", label: "Tổng hợp 23 dòng máy Hợp Phát" });
    sections.push(
      [
        "### Danh mục thiết bị Hợp Phát hiện có trong hệ thống (23 model + PA10-GV)",
        "- **Băng tải nhân trắng:** `P-LQL5` (3–6 tấn/h · AI Deep Learning 44 camera), `P-LQS4` (2–5 tấn/h · 2 tầng 36 camera), `LQ4` (2–4 tấn/h · 1 tầng), `LMS4` (2–5 tấn/h · 2 tầng 512 súng).",
        "- **Băng tải nhân sống / lụa:** `LM1` (0,5–1,2 tấn/h), `LM2` (0,5–2,4 tấn/h), `LM4` (2,0–4,5 tấn/h).",
        "- **Máng trượt (RC & AI NY3):** `RC1`, `RC2`, `RC3`, `RC5`, `RC7`, `RC10`, `RC12` (HMI Windows) và `AMD NY3-E` (HMI Linux AI).",
        "- **Máy dò tạp chất X-Ray (< 0,5 µSv/h):** `FX4805-BS`, `X4808-BS`, `FX4850-BS`, `KIX640 Pro` (Tia X + RGB + Hồng ngoại NIR).",
        "- **Cân đóng gói hút chân không:** `LZB-120-M3` (70–120 túi/h), `LZB-150-M3/S` (130–150 túi/h), `CS-AP3/S` (Model 2026 · 140–160 túi/h).",
        "- **Hạ tầng & Ngành khác:** Máy nén khí trục vít biến tần `ACOMP` (PM VSD), Tách màu nhựa tái sinh `PA10-GV` (4–8 tấn/h).",
      ].join("\n"),
    );
    followUps.push("So sánh P-LQL5 và LMS4", "Thông số chi tiết CS-AP3/S", "Hướng dẫn hiệu chuẩn KIX640 Pro");
  }

  // 4) Tool: Infrastructure calculation (compressor, stabilizer, conveyor, grounding)
  const wantsInfra =
    q.includes("may nen") ||
    q.includes("on ap") ||
    q.includes("kva") ||
    q.includes("ha tang") ||
    q.includes("gau tai") ||
    q.includes("tiep dia") ||
    q.includes("hut bui");

  if (wantsInfra) {
    const targetCodes = mentionedModels.length > 0 ? mentionedModels : [activeModelCode];
    const calc = calculateInfrastructure({
      machines: targetCodes.map((code) => ({ modelCode: code, qty: 1 })),
      stage: q.includes("nhan song") || targetCodes.every((c) => /^LM[124]$/i.test(c)) ? "nhan-song" : "nhan-trang",
      platformHeightMm: 1800,
      includeDustSuction: true,
    });
    toolsUsed.push({ tool: "infrastructure_calc", label: `Tính hạ tầng ${targetCodes.join(" + ")}` });
    sections.push(
      [
        `### Tính toán hạ tầng nhà xưởng cho **${targetCodes.join(" + ")}**`,
        `- **Máy nén khí trục vít khuyến nghị:** **${compressorPlan(calc.minCompressorHp).label}** (tổng tối thiểu ${calc.minCompressorHp} HP · áp suất ${calc.airPressureMpaRange})`,
        `- **Ổn áp đề xuất (dự phòng 1,35):** **${calc.stabilizerKva} kVA** (tổng điện máy ${calc.totalMachinePowerKw} kW — *không đấu máy nén khí qua ổn áp máy bắn màu*)`,
        `- **Hệ cấp liệu:** ${calc.elevatorBeltWidthMm}`,
        `- **Hệ hút bụi:** ${calc.dustSystemRecommendation}`,
        `- **An toàn tiếp địa:** ${calc.groundingWarning}`,
      ].join("\n"),
    );
    followUps.push(`Hướng dẫn hiệu chuẩn ${targetCodes[0]}`, "Thông số máy nén khí ACOMP");
  }

  // 5) Tool: HRM / HSTT official company policies
  const wantsHrm =
    q.includes("cong tac phi") ||
    q.includes("phu luc") ||
    q.includes("hstt") ||
    q.includes("thanh toan") ||
    q.includes("tam ung") ||
    q.includes("base hrm") ||
    q.includes("xin nghi") ||
    q.includes("tang ca") ||
    q.includes("giay di duong");

  if (wantsHrm) {
    toolsUsed.push({ tool: "hrm_hstt_policy", label: "Quy định HSTT & Base HRM 2026" });
    const lines = [
      `### Quy định Hồ sơ thanh toán (${hptForms.regulations.hstt.code}) & Base HRM 2026`,
      "- **Bộ 7 Phụ lục chuẩn công ty:**",
      ...hptForms.hsttForms.map((a) => `  - **${a.appendixCode} (${a.codePrefix}):** ${a.officialTitle}`),
      "- **Lưu ý quan trọng:**",
      "  - Mọi hồ sơ công tác phí (Phụ lục 05) bắt buộc đính kèm **Quyết định công tác (PL 06)** + **Giấy đi đường có xác nhận nơi đến (PL 07)** + hóa đơn GTGT hợp lệ.",
      "  - Bạn có thể tạo & xuất trực tiếp file PDF 1 trang A4 chuẩn công ty (có logo Hợp Phát) trong tab **Hồ sơ & Biên bản → Biểu mẫu HRM & HSTT chuẩn**.",
    ];
    sections.push(lines.join("\n"));
    followUps.push("Mở mục Biên bản & HRM/HSTT");
  }

  // 6) Tool: Closed-Loop Calibration Feedback Recalibration inside Chat!
  const isFeedbackMessage =
    q.includes("chua duoc") ||
    q.includes("khong dat") ||
    q.includes("chua dat") ||
    q.includes("van sot") ||
    q.includes("con sot") ||
    q.includes("ban nham") ||
    q.includes("lech nhip") ||
    q.includes("ban hut") ||
    q.includes("lech can") ||
    q.includes("du can") ||
    q.includes("thieu can") ||
    q.includes("xi tui") ||
    q.includes("ho mieng tui") ||
    q.includes("bao gia") ||
    q.includes("vo hat");

  const wantsCalibration =
    isFeedbackMessage ||
    q.includes("hieu chuan") ||
    q.includes("hieu chinh") ||
    q.includes("chinh may") ||
    q.includes("cai dat thong so") ||
    q.includes("thong so nhap") ||
    q.includes("cach lam") ||
    q.includes("cach chay");

  const wantsSpecLookup =
    mentionedModels.length === 1 &&
    (q.includes("thong so") ||
      q.includes("kich thuoc") ||
      q.includes("nang suat") ||
      q.includes("trong luong") ||
      q.includes("bao nhieu") ||
      q.includes("dien ap") ||
      q.includes("cong suat") ||
      q.includes("sung hoi") ||
      q.includes("dac diem") ||
      q.includes("la may gi") ||
      (!wantsCalibration && !wantsInfra && errCodes.length === 0));

  if (wantsSpecLookup && mentionedModels.length === 1) {
    const entry = findCatalogEntry(mentionedModels[0]);
    if (entry) {
      toolsUsed.push({ tool: "lookup_machine_specs", label: `Tra thông số ${entry.code}` });
      sections.push(formatMachineSpecBlock(entry));
      followUps.push(
        `Hướng dẫn hiệu chuẩn & thông số nhập máy ${entry.code}`,
        `Tính hạ tầng nhà xưởng cho ${entry.code}`,
      );
    } else if (mentionedModels[0] === "PA10-GV") {
      const pa10 = machinesSeed.expandableIndustries.find((i) => i.id === "nhua")?.featuredModel;
      if (pa10) {
        toolsUsed.push({ tool: "lookup_machine_specs", label: "Tra thông số PA10-GV" });
        sections.push(
          [
            `### Thông số kỹ thuật: **${pa10.code}** — ${pa10.displayName}`,
            `- **Năng suất:** ${pa10.capacity} · **Độ chính xác:** ${pa10.accuracy}`,
            `- **Kích thước:** ${pa10.dimensionsMm} · **Trọng lượng:** ${pa10.weight}`,
            `- **Công suất điện:** ${pa10.power} (${pa10.voltage}) · **Áp suất khí:** ${pa10.airSpec}`,
          ].join("\n"),
        );
      }
    }
  }

  const isLinuxZlLsContext =
    LINUX_ZL_LS_QUERY_RE.test(q) || activeModelCode.toUpperCase() === "ZL_LS";

  if (wantsCalibration && activeModelCode.toUpperCase() !== "ZL_LS") {
    const calModel = findCalibrationModel(activeModelCode);
    const keepMatch = /\bgiữ\s+(.+)$/i.exec(qRaw);
    const extractedMaterial = keepMatch?.[1]?.trim()
      ? `${calModel.defaultMaterial} (giữ ${keepMatch[1].trim()})`
      : calModel.defaultMaterial;
    const withoutKeep = keepMatch ? qRaw.slice(0, keepMatch.index).trim() : qRaw;
    // Phản hồi "chưa được / còn sót…" ⇒ giữ tạp chất mặc định của máy; câu yêu cầu ⇒ lấy cụm sau "tách / loại …".
    const cleanTargetDefect = isFeedbackMessage ? calModel.defaultTarget : (extractTargetDefect(withoutKeep) ?? calModel.defaultTarget);

    const baseRound = buildInitialCalibrationRound({
      modelCode: calModel.code,
      material: extractedMaterial,
      targetDefect: cleanTargetDefect,
      sortBySize: q.includes("kich co") || q.includes("be manh") || q.includes("vo manh"),
      dusty: q.includes("bui"),
    });

    if (isFeedbackMessage) {
      const symptoms: CalibrationSymptomId[] = [];
      const defectPct = parseNumericPercent(qRaw, ["sot", "lan", "phe", "tap"]);
      const goodRejectPct = parseNumericPercent(qRaw, ["nham", "hao", "hat tot"]);
      const weightErr = parseWeightErrorGrams(qRaw);

      const round2 = recalibrateFromFeedback(baseRound, {
        symptoms,
        defectEscapePct: defectPct,
        goodRejectPct,
        weightErrorG: weightErr,
        engineerNote: qRaw,
      });
      toolsUsed.push({
        tool: "feedback_recalibrator",
        label: `Suy luận hiệu chỉnh lại ${calModel.code} (Vòng ${round2.roundNo})`,
      });
      sections.push(formatCalibrationMarkdown(round2));
      followUps.push(
        `Vẫn còn sót tạp 2% trên ${calModel.code}, chỉnh tiếp thế nào?`,
        `Đã hết sót nhưng bị bắn nhầm hạt tốt 5% trên ${calModel.code}`,
      );
    } else {
      toolsUsed.push({
        tool: "calibration_advisor",
        label: `Tạo bảng thông số hiệu chuẩn ${calModel.code}`,
      });
      sections.push(formatCalibrationMarkdown(baseRound));
      const valveRule = getValveRuleForModel(calModel.code);
      if (valveRule) {
        sections.push(`> 🔧 **Dòng van điện từ chuẩn cho ${calModel.code}:** ${valveRule.label} (${valveRule.note ?? ""})`);
      }
      followUps.push(
        `Chưa được, máy ${calModel.code} vẫn còn sót phế khoảng 3%`,
        `Máy ${calModel.code} bắn nhầm nhiều hạt tốt sang phế`,
        `Máy ${calModel.code} bắn lệch nhịp / hụt hạt`,
      );
    }
  }

  // 6.1) Tool: Knowledge Base Máy tách màu Linux đời mới (ZL_LS / AMD RC7 Linux — 6 menu tiếng Việt, HSV-A, SVMB, BAN CAPHE TUOI)
  if (isLinuxZlLsContext) {
    const linuxHits = searchLinuxZlLsKbSync(qRaw, {
      machineCode: activeModelCode,
      k: 3,
      minScore: 0.4,
    });
    if (linuxHits.length > 0) {
      toolsUsed.push({
        tool: "linux_zl_ls_kb",
        label: `KB Linux đời mới ZL_LS / RC7 (${linuxHits.length} mục)`,
      });
      const lines = ["### Hướng dẫn & Thông số HMI Linux đời mới (Dòng ZL_LS / AMD RC7 Linux)"];
      for (const hit of linuxHits) {
        lines.push(`**${hit.title}**\n${hit.content}`);
      }
      sections.push(lines.join("\n\n"));
      followUps.push(
        "Thông số chuẩn phương án BAN CAPHE TUOI trên ZL_LS",
        "Cách chỉnh vòng tròn màu HSV-A và SVMB trên máy Linux ZL_LS",
        "Canh biên Chia pixel và cân chỉnh sóng TT máy ảnh trên ZL_LS",
      );
    }
  }

  // 6.2) Tool: Kho Lỗi & Cỡ Hạt Điều AFI (hạt dầu, hạt sâu, nám, đen, vỏ lụa, LP, SP, WS, W320, B-B, sọ khỉ...)
  const asksCashewDefectOrGrade =
    /\b(hat dau|dieu dau|nhiem dau|oily|hat den|hat sau|hat nam|hat moc|hat teo|hat cham|hat vo|hat be|vo lua|lua kim|so khi|50-50|vo cung|dieu tho|cap mau|phan co|phan size|lp|sp|ws|bb|w180|w240|w320|w450|sk|afi|tap chat)\b/.test(
      q,
    );
  if (asksCashewDefectOrGrade) {
    const cashewHits = searchCashewKbSync(qRaw, 2);
    if (cashewHits.length > 0) {
      toolsUsed.push({
        tool: "cashew_defect_kb",
        label: `Kho lỗi & cỡ hạt điều AFI (${cashewHits.length} mục)`,
      });
      const lines = ["### Tiêu chuẩn nhận diện & phân tách hạt điều (AFI / Hợp Phát)"];
      for (const hit of cashewHits) {
        lines.push(`**${hit.title}**\n${hit.content.slice(0, 750)}${hit.content.length > 750 ? "…" : ""}`);
      }
      sections.push(lines.join("\n\n"));
    }
  }

  // 6.5) Tool: Kho tri thức Hợp Phát KB v1 (máy đa ngành Gạo/Đậu/Nhựa/Khoáng sản, X-Ray, hồ sơ OEM, cảnh báo sai lệch)
  const hasExtraKbModel = mentionedModels.some((code) => !findCatalogEntry(code) && code.toUpperCase() !== "ZL_LS");
  const asksCompanyOrOem =
    q.includes("0314484873") ||
    q.includes("lich su") ||
    q.includes("acomp") ||
    q.includes("jialong") ||
    q.includes("nhua tai che") ||
    q.includes("khoang san") ||
    q.includes("tach mau gao") ||
    q.includes("dau tuong") ||
    q.includes("tuan hanh") ||
    q.includes("volza");

  const asksDomainKbV1 =
    /\b(hop phat|hopphat|may|tach mau|ban mau|x-ray|xray|gao|dau tuong|dau xanh|dau phong|ca phe|nhua|khoang san|thach anh|can|dong goi|hut chan khong|bang tai|mang truot|camera|sung hoi|van dien tu|amd|toshiba|jialong|acomp|cong ty|dia chi|chi nhanh|bao hanh|thiet bi|model|nang suat|thong so)\b/.test(
      q,
    );

  if (hasExtraKbModel || asksCompanyOrOem || (sections.length === 0 && asksDomainKbV1)) {
    const kbMatches = searchKbV1Sync(qRaw, {
      machineCode: mentionedModels[0] ?? null,
      k: 2,
      minScore: hasExtraKbModel || asksCompanyOrOem ? 1.5 : 2.8,
    });
    if (kbMatches.length > 0) {
      toolsUsed.push({
        tool: "hopphat_kb_v1",
        label: `Kho tri thức Hợp Phát KB v1 (${kbMatches.length} mục)`,
      });
      const kbLines = ["### Tra cứu Kho tri thức Hợp Phát (KB v1)"];
      for (const hit of kbMatches) {
        kbLines.push(`**${hit.title}**\n${hit.content}`);
      }
      sections.push(kbLines.join("\n\n"));
    }
  }

  // 7) Fallback: tra cây xử lý sự cố (lọc stop-word chống khớp nhầm) + phản hồi trung thực thay vì đổ bảng hiệu chuẩn lạc đề
  if (sections.length === 0) {
    const treeStop = new Set(["chinh", "thong", "huong", "trang", "trong", "nhieu", "khong", "duoc", "thanh", "hien", "cach"]);
    const qWords = q.split(/\s+/).filter((w) => w.length >= 3 && !treeStop.has(w));
    const scoredTrees = troubleshootingData.trees
      .map((t) => {
        const hay = normalizeVi(`${t.title} ${t.symptom}`);
        const hits = qWords.filter((w) => hay.includes(w)).length;
        return { tree: t, hits };
      })
      .filter((x) => x.hits >= 2 || (qWords.length === 1 && x.hits === 1))
      .sort((a, b) => b.hits - a.hits);

    const matchedTree = scoredTrees[0]?.tree;
    if (matchedTree) {
      toolsUsed.push({ tool: "fault_and_electrical", label: `Cây xử lý lỗi: ${matchedTree.title}` });
      const firstNode = Object.values(matchedTree.nodes).find((n) => Boolean(n && "prompt" in n)) as
        | { prompt?: string }
        | undefined;
      sections.push(
        [
          `### Hướng dẫn xử lý sự cố: **${matchedTree.title}**`,
          `- **Triệu chứng:** ${matchedTree.symptom}`,
          firstNode?.prompt ? `- **Kiểm tra đầu tiên:** ${firstNode.prompt}` : "",
          "Mở tab **Canh chỉnh & Lỗi** để đi tiếp nhánh chẩn đoán Yes/No chi tiết từng bước.",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    } else {
      toolsUsed.push({ tool: "honest_guard", label: `Xác nhận phạm vi offline (${activeModelCode})` });
      sections.push(
        [
          `### Chưa có mục khớp trực tiếp trong bộ quy tắc offline cho câu hỏi này`,
          `Thiết bị đang chọn: **${activeModelCode}**. Để AI nội bộ trả lời đúng trọng tâm không lạc đề, anh có thể nêu rõ một trong các dữ kiện sau:`,
          `- **Hiệu chỉnh / tách lỗi hạt:** ví dụ *"Hướng dẫn hiệu chỉnh ${activeModelCode} tách hạt dầu giữ hạt LP"*, *"${activeModelCode} còn sót hạt sâu 3%"*, *"Dò độ trễ mới"*.`,
          `- **Lỗi điện / biến tần / khí nén:** ví dụ *"Biến tần báo Err04"*, *"Sóng nền thấp 40"*, *"Mất toàn bộ súng hơi"*.`,
          `- **Thông số / tính toán:** ví dụ *"Thông số kỹ thuật ${activeModelCode}"*, *"Tính hạ tầng máy nén khí cho ${activeModelCode}"*.`,
          `- **Hỏi mở / tra tài liệu web:** gắn API Key (**DeepSeek, Gemini, OpenAI, Claude, OpenRouter...**) tại tab **Vision & API** để AI Cloud suy luận chuyên sâu theo đúng câu hỏi.`,
        ].join("\n"),
      );
      followUps.push(
        `Hướng dẫn hiệu chuẩn ${activeModelCode}`,
        `Thông số kỹ thuật ${activeModelCode}`,
        `Biến tần báo Err04 xử lý thế nào?`,
      );
    }
  }

  // Append harvested knowledge RAG snippets if attached to request
  const sources: AiSource[] = [];
  if (req.knowledge && req.knowledge.length > 0) {
    toolsUsed.push({ tool: "knowledge_rag", label: `Kho tài liệu HP (${req.knowledge.length} đoạn)` });
    const ragLines = ["", "---", "**Trích xuất từ Kho tài liệu đã tự tìm kiếm:**"];
    for (const s of req.knowledge.slice(0, 3)) {
      ragLines.push(`- **${s.title}:** ${s.content.slice(0, 260).replace(/\n+/g, " ")}${s.content.length > 260 ? "…" : ""}`);
      if (s.sourceUrl) {
        sources.push({
          title: s.title,
          url: s.sourceUrl,
          origin: s.origin,
          trust: s.trust,
        });
      }
    }
    sections.push(ragLines.join("\n"));
  }

  const elapsed = Math.max(1, Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0));

  return {
    ok: true,
    answer: sections.join("\n\n"),
    model: "hopphat-ai-agent-v3-local",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: null },
    sources,
    toolsUsed,
    latencyMs: elapsed,
    suggestedFollowUps: followUps.slice(0, 3),
    detectedModels: mentionedModels.length > 0 ? mentionedModels : [activeModelCode],
  };
}

export { getAllCalibrationModels };
