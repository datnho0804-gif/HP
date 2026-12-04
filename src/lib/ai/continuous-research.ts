/**
 * ĐỘNG CƠ NGHIÊN CỨU & TỰ HỌC AI LIÊN TỤC (Autonomous Continuous AI Research Engine).
 *
 * Khai thác toàn lực API AI tích hợp trong app (Gemini / Vertex / OpenAI / Claude / OpenRouter /
 * DeepSeek / Groq / Perplexity / Ollama...) để hoạt động liên tục theo chu kỳ:
 *   1. Tìm kiếm tài liệu thiết bị & quy trình kỹ thuật (hopphattech.vn / AMD / web grounding)
 *   2. Nghiên cứu học thuật & khoa học kỹ thuật chuyên sâu (quang phổ RGB/NIR, khí động học, AFI, X-Ray, EMC...)
 *   3. Suy luận & tổng hợp công thức tính toán định lượng
 *   4. Tự động chưng cất & ghi nhớ vĩnh viễn vào IndexedDB (`db.knowledgeChunks`) để dùng cả khi offline.
 *
 * Có cơ chế bảo vệ hạn mức API (dailyLimit, backoff khi HTTP 429, tạm nghỉ khi offline hoặc ẩn tab).
 */
import type { AiSource } from "@/types/contracts";
import { isApiError, isOnline, runAiResearch } from "@/lib/api/client";
import { SETTING_KEYS, getSetting, nowIso, setSetting, type TechOpsDB } from "@/lib/db";
import { hasActiveUserAiConfig, loadUserAiConfig } from "@/lib/ai/user-config";
import { discoverMachineDocs } from "@/lib/knowledge/auto-discover-client";
import { memorizeResearchTopic, type ResearchCategory } from "@/lib/knowledge/auto-memory";
import { indexFieldLearning } from "@/lib/knowledge/learning";

export interface ResearchTopic {
  id: string;
  title: string;
  category: ResearchCategory;
  prompt: string;
  machineCodes?: string[];
  custom?: boolean;
  createdAt?: string;
}

export interface ContinuousResearchConfig {
  enabled: boolean;
  intervalMinutes: 5 | 15 | 30 | 60;
  dailyLimit: number;
  webSearch: boolean;
  deepReasoning: boolean;
  autoMemorize: boolean;
  includeDocs: boolean;
  includeAcademic: boolean;
  includeCalcReasoning: boolean;
  dailyCountDate: string;
  dailyCountUsed: number;
  lastRunAt: string | null;
  lastTopicId: string | null;
  rateLimitedUntil: string | null;
}

export interface ResearchRunLog {
  id: string;
  at: string;
  topicId: string;
  topicTitle: string;
  category: ResearchCategory;
  mode: "cloud-ai" | "offline-fallback";
  ok: boolean;
  model: string;
  chunksSaved: number;
  sourcesCount: number;
  latencyMs: number;
  summary: string;
  sources: AiSource[];
}

export const DEFAULT_RESEARCH_CONFIG: ContinuousResearchConfig = {
  enabled: true,
  intervalMinutes: 15,
  dailyLimit: 12,
  webSearch: true,
  deepReasoning: true,
  autoMemorize: true,
  includeDocs: true,
  includeAcademic: true,
  includeCalcReasoning: true,
  dailyCountDate: "",
  dailyCountUsed: 0,
  lastRunAt: null,
  lastTopicId: null,
  rateLimitedUntil: null,
};

export const BUILT_IN_RESEARCH_CURRICULUM: readonly ResearchTopic[] = [
  // --- 1. Tài liệu máy & Quy trình thiết bị Hợp Phát (6 chủ đề) ---
  {
    id: "doc-plql5-plqs4-dl",
    title: "Kiến trúc Deep Learning & phân loại đa tầng trên P-LQL5 / P-LQS4",
    category: "tai-lieu-may",
    machineCodes: ["P-LQL5", "P-LQS4"],
    prompt:
      "Nghiên cứu kỹ thuật về máy tách màu hạt điều băng tải tích hợp Deep Learning (tương đương dòng P-LQL5 / P-LQS4 của Hợp Phát / AMD): vai trò học sâu trong phân biệt nhân dính vỏ lụa, sâu đục lỗ, hạt vỡ và tối ưu cấu hình bắn nhiều tầng. Nêu rõ ranh giới thông số tham chiếu.",
  },
  {
    id: "doc-lq4-lms4-kix640",
    title: "So sánh cơ chế tách màu băng tải 2 tầng (LQ4, LMS4, KIX640 Pro)",
    category: "tai-lieu-may",
    machineCodes: ["LQ4", "LMS4", "KIX640 PRO"],
    prompt:
      "Tổng hợp tài liệu kỹ thuật & nguyên lý vận hành máy tách màu băng tải 2 tầng trong dây chuyền chế biến hạt điều nhân trắng (tương đương LQ4, LMS4, KIX640 Pro): cách phối hợp tầng 1 (chính) và tầng 2 (tái phân loại phế) để tối ưu độ sạch thành phẩm và giảm lẫn hạt tốt trong phế.",
  },
  {
    id: "doc-cs-ap3-as6",
    title: "Công nghệ tách nhân vỏ lụa & nhân sống (CS-AP3/S, CS-AS6/S)",
    category: "tai-lieu-may",
    machineCodes: ["CS-AP3/S", "CS-AS6/S"],
    prompt:
      "Nghiên cứu nguyên lý quang học & quy trình tinh chỉnh máy tách vỏ lụa và nhân sống hạt điều (tương đương CS-AP3/S, CS-AS6/S): nhận diện dải màu nâu/đỏ vỏ lụa, chống bụi mờ kính buồng quang và cách kiểm soát hạt vỡ.",
  },
  {
    id: "doc-dual-hmi-win-linux",
    title: "Kiến trúc điều khiển Dual-HMI Windows (RC/BS/BF) và Linux (AMD NY3)",
    category: "tai-lieu-may",
    machineCodes: ["RC6", "NY3"],
    prompt:
      "Phân tích hệ thống điều khiển HMI máy tách màu công nghiệp (Windows CE/Embedded trên dòng RC/BS/BF và Linux trên dòng AMD NY3): quản lý công thức lưu bộ nhớ, sóng nền quang học, hiệu chuẩn cân bằng trắng/đen và bảo mật kết nối hỗ trợ từ xa VNC trong mạng LAN nhà máy.",
  },
  {
    id: "doc-xray-empty-belt",
    title: "Vận hành máy X-Ray thực phẩm: Hiệu chuẩn Empty Belt & nhận diện tạp chất",
    category: "tai-lieu-may",
    machineCodes: ["X4808-BS", "KIX640 Pro"],
    prompt:
      "Nghiên cứu tài liệu kỹ thuật máy kiểm tra dị vật tia X (X-Ray) trong chế biến hạt điều xuất khẩu: quy trình hiệu chuẩn nền băng tải trống (Empty Belt), phân ngưỡng mật độ phát hiện kim loại, đá, thủy tinh, nhựa cứng và an toàn bức xạ công nghiệp.",
  },
  {
    id: "doc-inovance-vfd-faults",
    title: "Chẩn đoán biến tần công nghiệp Inovance (Err02–Err14) trên dây chuyền điều",
    category: "tai-lieu-may",
    machineCodes: ["LZB-120-M3"],
    prompt:
      "Nghiên cứu sâu sổ tay kỹ thuật biến tần Inovance (dòng MD200/MD290/MD310): phân tích nguyên nhân gốc rễ, cách đo kiểm bằng đồng hồ VOM và biện pháp xử lý các lỗi quá dòng (Err02–Err04), quá áp (Err05–Err07), thiếu pha, quá tải động cơ (Err10–Err11) và quá nhiệt (Err14).",
  },

  // --- 2. Học thuật & Khoa học Kỹ thuật Chuyên sâu (7 chủ đề) ---
  {
    id: "acad-rgb-nir-ingaas",
    title: "Quang phổ phản xạ RGB & cận hồng ngoại NIR / InGaAs (400–1700 nm)",
    category: "hoc-thuat",
    prompt:
      "Nghiên cứu học thuật về quang phổ phản xạ vùng khả kiến RGB (400–700 nm) kết hợp cảm biến cận hồng ngoại NIR / InGaAs (900–1700 nm) trong phân loại hạt điều: cơ chế hấp thụ phổ nước/lipid/cellulose giúp tách chính xác dị vật cùng màu (nhựa trắng, vỏ cứng, đá vôi, hạt mốc ngầm).",
  },
  {
    id: "acad-hsv-svm-cnn",
    title: "Thị giác máy tính: Không gian màu HSV, SVM cổ điển và CNN Deep Learning",
    category: "hoc-thuat",
    prompt:
      "Phân tích học thuật so sánh không gian màu RGB vs HSV (Hue–Saturation–Value), thuật toán phân loại SVM (Support Vector Machine) và mạng nơ-ron tích chập CNN (Deep Learning) trong máy tách màu tốc độ cao: khi nào dùng ngưỡng HSV, khi nào cần học sâu phân biệt vết sâu nhỏ, nấm mốc và hình dạng hạt.",
  },
  {
    id: "acad-afi-cashew-standards",
    title: "Tiêu chuẩn quốc tế AFI phân hạng hạt điều xuất khẩu & kiểm soát độ ẩm",
    category: "hoc-thuat",
    prompt:
      "Tổng hợp chuẩn học thuật & thương mại quốc tế AFI (Association of Food Industries) cho nhân hạt điều xuất khẩu: định nghĩa các cấp W180, W210, W240, W320, W450, WS, LP, SP, BB; giới hạn phần trăm lỗi tối đa (sâu, đốm, vỏ lụa, vỡ), cỡ sàng phân loại và độ ẩm an toàn 3–5%.",
  },
  {
    id: "acad-xray-beer-lambert",
    title: "Vật lý tia X: Định luật Beer–Lambert và độ tương phản mật độ vật liệu",
    category: "hoc-thuat",
    prompt:
      "Trình bày học thuật định luật suy giảm tia X Beer–Lambert (I = I₀·e^(-μx)), hệ số suy giảm tuyến tính μ phụ thuộc số nguyên tử Z và mật độ ρ, giải thích giới hạn phát hiện dị vật (thép không gỉ, đá, thủy tinh, nhựa PVC vs nhựa PE) trong túi/khay hạt điều.",
  },
  {
    id: "acad-emc-grounding-4ohm",
    title: "Tương thích điện từ (EMC), sóng hài biến tần và tiếp địa độc lập < 4 Ω",
    category: "hoc-thuat",
    prompt:
      "Nghiên cứu học thuật về nhiễu điện từ (EMI/EMC) sinh ra từ biến tần PWM và bộ nguồn xung trong máy tách màu quang học: cơ chế nhiễu ảnh hưởng cảm biến CCD/CMOS và bo giao tiếp, nguyên tắc lọc nhiễu, tách máng cáp tín hiệu–động lực và thiết kế hệ thống tiếp địa điện trở < 4 Ω theo TCVN.",
  },
  {
    id: "acad-compressed-air-dewpoint",
    title: "Kỹ thuật khí nén sạch: Điểm sương, máy sấy khí lạnh & lọc tách dầu 0,01 µm",
    category: "hoc-thuat",
    prompt:
      "Phân tích kỹ thuật chuẩn ISO 8573-1 cho hệ thống khí nén cấp máy tách màu: tác hại của nước ngưng và sương dầu lên màng van điện từ tần số cao (đến 1000 Hz), nguyên lý điểm sương áp suất (PDP 2–10 °C) của máy sấy lạnh và chuỗi lọc thô–tinh–siêu tinh (1 µm → 0,01 µm → than hoạt tính).",
  },
  {
    id: "acad-predictive-maint-led",
    title: "Bảo trì dự đoán: Suy giảm quang thông LED & tuổi thọ van điện từ cao tần",
    category: "hoc-thuat",
    prompt:
      "Nghiên cứu học thuật về cơ chế lão hoá nguồn sáng LED công nghiệp (suy giảm quang thông L70 theo nhiệt độ tiếp giáp) và mỏi cơ học màng van điện từ bắn màu (tính theo chu kỳ đóng mở 10⁸–10⁹ lần): dấu hiệu nhận biết sớm trên biểu đồ sóng nền và lịch bảo trì dự đoán theo giờ chạy máy.",
  },

  // --- 3. Suy luận & Tính toán Kỹ thuật Định lượng (5 chủ đề) ---
  {
    id: "calc-kinematics-ejector-delay",
    title: "Tính toán động học rơi hạt & phương trình Độ trễ bắn súng (ms)",
    category: "suy-luan-tinh-toan",
    prompt:
      "Thiết lập mô hình tính toán định lượng thời gian bay của hạt điều từ vùng quét camera đến tâm tia khí súng hơi trên cả máng trượt nghiêng (góc θ ≈ 60°) và băng tải ngang (vận tốc v₀ ≈ 1,8–2,5 m/s): cách tính độ trễ lý thuyết (ms), độ rộng xung mở van (ms) theo kích thước hạt W240/W320 và phân tích sai số khi tốc độ cấp liệu thay đổi.",
  },
  {
    id: "calc-mass-balance-pareto",
    title: "Cân bằng khối lượng & tối ưu hoá Pareto (Độ sạch % vs Tỷ lệ thu hồi %)",
    category: "suy-luan-tinh-toan",
    prompt:
      "Xây dựng phương trình cân bằng khối lượng 2 tầng cho máy tách màu hạt điều (tính % Lỗi đầu vào, % Sạch thành phẩm, % Lẫn hạt tốt trong phế, % Tỷ lệ thu hồi và tỷ số loại bỏ Reject Ratio): phân tích đánh đổi kinh tế giữa tăng độ nhạy (giảm sót lỗi) và tổn thất hạt tốt sang phế, kèm ví dụ số với năng suất 1.000 kg/h.",
  },
  {
    id: "calc-3phase-electrical-sizing",
    title: "Tính toán điện 3 pha nhà xưởng: Dòng tải I, ổn áp kVA, Aptomat & tiết diện cáp",
    category: "suy-luan-tinh-toan",
    prompt:
      "Hướng dẫn tính toán chuẩn kỹ thuật điện công nghiệp 3 pha 380V cho dây chuyền máy tách màu: công thức I = P / (√3·U·cosφ), quy đổi kW↔HP, tính công suất ổn áp có hệ số dự phòng khởi động 30%, chọn bậc Aptomat (1,25×I) và kiểm tra sụt áp đường dây < 3% kèm ví dụ tính cụ thể cho cụm 15 kW.",
  },
  {
    id: "calc-vibrator-monolayer",
    title: "Cơ học rung cấp liệu: Tối ưu lớp hạt đơn lớp (monolayer) giảm bắn nhầm",
    category: "suy-luan-tinh-toan",
    prompt:
      "Phân tích định lượng động lực học máng rung điện từ (biên độ, tần số 50/60 Hz, góc ném vật liệu) để tạo dòng hạt điều đơn lớp (monolayer) đều trên bề rộng máng/băng tải: tính mật độ phủ bề mặt tối đa (%) để tránh hiện tượng 2 hạt chồng nhau gây bắn nhầm hạt tốt.",
  },
  {
    id: "calc-air-consumption-compressor",
    title: "Tính lưu lượng khí nén tiêu thụ (L/phút) & chọn máy nén trục vít theo số súng",
    category: "suy-luan-tinh-toan",
    prompt:
      "Xây dựng công thức ước lượng lưu lượng khí nén tiêu thụ thực tế (m³/phút và L/phút ở 0,7 MPa) dựa trên số lượng van điện từ (64–256 súng), tỷ lệ phế đầu vào (%), độ rộng xung mở van (ms) và dung tích bình tích áp đệm để chống tụt áp dưới 0,6 MPa khi gặp mẻ hàng xấu.",
  },
];

function todayLocalKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function loadResearchConfig(db: TechOpsDB): Promise<ContinuousResearchConfig> {
  const saved = await getSetting<Partial<ContinuousResearchConfig> | null>(db, SETTING_KEYS.aiResearchConfig, null);
  const autoMem = await getSetting<boolean>(db, SETTING_KEYS.aiAutoMemorize, true);
  const merged: ContinuousResearchConfig = {
    ...DEFAULT_RESEARCH_CONFIG,
    ...(saved ?? {}),
    autoMemorize: autoMem !== false,
  };
  const today = todayLocalKey();
  if (merged.dailyCountDate !== today) {
    merged.dailyCountDate = today;
    merged.dailyCountUsed = 0;
  }
  return merged;
}

export async function saveResearchConfig(
  db: TechOpsDB,
  patch: Partial<ContinuousResearchConfig>,
): Promise<ContinuousResearchConfig> {
  const current = await loadResearchConfig(db);
  const next: ContinuousResearchConfig = { ...current, ...patch };
  await setSetting(db, SETTING_KEYS.aiResearchConfig, next);
  if (typeof patch.autoMemorize === "boolean") {
    await setSetting(db, SETTING_KEYS.aiAutoMemorize, patch.autoMemorize);
  }
  return next;
}

export async function loadCustomResearchTopics(db: TechOpsDB): Promise<ResearchTopic[]> {
  const saved = await getSetting<ResearchTopic[]>(db, SETTING_KEYS.aiResearchCustomTopics, []);
  return Array.isArray(saved) ? saved : [];
}

export async function saveCustomResearchTopics(db: TechOpsDB, topics: ResearchTopic[]): Promise<void> {
  await setSetting(db, SETTING_KEYS.aiResearchCustomTopics, topics);
}

export async function loadResearchLogs(db: TechOpsDB): Promise<ResearchRunLog[]> {
  const saved = await getSetting<ResearchRunLog[]>(db, SETTING_KEYS.aiResearchLogs, []);
  return Array.isArray(saved) ? saved : [];
}

async function appendResearchLog(db: TechOpsDB, entry: ResearchRunLog): Promise<ResearchRunLog[]> {
  const existing = await loadResearchLogs(db);
  const next = [entry, ...existing].slice(0, 30);
  await setSetting(db, SETTING_KEYS.aiResearchLogs, next);
  return next;
}

export function getEnabledTopics(
  customTopics: ResearchTopic[],
  config: Pick<ContinuousResearchConfig, "includeDocs" | "includeAcademic" | "includeCalcReasoning">,
): ResearchTopic[] {
  const allowCat = (cat: ResearchCategory) =>
    (cat === "tai-lieu-may" && config.includeDocs) ||
    (cat === "hoc-thuat" && config.includeAcademic) ||
    (cat === "suy-luan-tinh-toan" && config.includeCalcReasoning);

  const customEnabled = customTopics.filter((t) => allowCat(t.category));
  const builtInEnabled = BUILT_IN_RESEARCH_CURRICULUM.filter((t) => allowCat(t.category));
  return [...customEnabled, ...builtInEnabled];
}

/**
 * Chọn chủ đề kế tiếp để nghiên cứu:
 *  1. Ưu tiên chủ đề tuỳ chỉnh của kỹ sư chưa nghiên cứu
 *  2. Tiếp theo là chủ đề giáo trình chuẩn chưa nghiên cứu
 *  3. Khi đã học hết một vòng → chọn chủ đề cũ nhất để cập nhật mới liên tục
 */
export async function pickNextResearchTopic(
  db: TechOpsDB,
  config: ContinuousResearchConfig,
  customTopics: ResearchTopic[],
  explicitTopicId?: string,
): Promise<ResearchTopic | null> {
  const allTopics = [...customTopics, ...BUILT_IN_RESEARCH_CURRICULUM];
  if (explicitTopicId) {
    return allTopics.find((t) => t.id === explicitTopicId) ?? null;
  }

  const eligible = getEnabledTopics(customTopics, config);
  if (eligible.length === 0) return null;

  const chunks = await db.knowledgeChunks.toArray();
  const updatedByTopic = new Map<string, string>();
  for (const ch of chunks) {
    if (!ch.id.startsWith("ai-research:")) continue;
    const parts = ch.id.split(":");
    const tid = parts[1];
    if (!tid) continue;
    const prev = updatedByTopic.get(tid);
    if (!prev || ch.updatedAt > prev) updatedByTopic.set(tid, ch.updatedAt);
  }

  // First unresearched topic (custom topics appear first in `eligible`)
  const unseen = eligible.find((t) => !updatedByTopic.has(t.id));
  if (unseen) return unseen;

  // Otherwise pick the stalest topic (avoid repeating immediately lastTopicId when >1 topic exists)
  const sorted = [...eligible].sort((a, b) => {
    const ta = updatedByTopic.get(a.id) ?? "";
    const tb = updatedByTopic.get(b.id) ?? "";
    return ta.localeCompare(tb);
  });
  if (sorted.length > 1 && sorted[0]!.id === config.lastTopicId) {
    return sorted[1]!;
  }
  return sorted[0] ?? null;
}

export interface ResearchCycleOutcome {
  ran: boolean;
  skippedReason?: string;
  log?: ResearchRunLog;
  config: ContinuousResearchConfig;
}

/**
 * Thực thi 1 chu kỳ nghiên cứu & ghi nhớ tri thức (dùng được cả chạy nền tự động lẫn bấm "Nghiên cứu ngay").
 */
export async function executeContinuousResearchCycle(
  db: TechOpsDB,
  opts: { forceManual?: boolean; topicId?: string; signal?: AbortSignal } = {},
): Promise<ResearchCycleOutcome> {
  const cfg = await loadResearchConfig(db);
  const now = new Date();
  const today = todayLocalKey(now);

  if (!opts.forceManual) {
    if (!cfg.enabled) {
      return { ran: false, skippedReason: "Chế độ tự nghiên cứu liên tục đang tắt.", config: cfg };
    }
    if (cfg.rateLimitedUntil && new Date(cfg.rateLimitedUntil).getTime() > now.getTime()) {
      return { ran: false, skippedReason: "Đang tạm giãn nhịp sau giới hạn API (HTTP 429).", config: cfg };
    }
    const usedToday = cfg.dailyCountDate === today ? cfg.dailyCountUsed : 0;
    if (usedToday >= cfg.dailyLimit) {
      return {
        ran: false,
        skippedReason: `Đã đạt hạn mức ${cfg.dailyLimit} phiên nghiên cứu/ngày để tiết kiệm API Key.`,
        config: cfg,
      };
    }
  }

  const customTopics = await loadCustomResearchTopics(db);
  const topic = await pickNextResearchTopic(db, cfg, customTopics, opts.topicId);
  if (!topic) {
    return { ran: false, skippedReason: "Không có chủ đề nào được bật trong hàng đợi nghiên cứu.", config: cfg };
  }

  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const hasCloudKey = typeof window !== "undefined" && hasActiveUserAiConfig(loadUserAiConfig());

  // 1) Đồng bộ tài liệu máy (nếu chủ đề gắn với model cụ thể)
  let catalogChunksAdded = 0;
  if (topic.machineCodes?.[0]) {
    try {
      const disc = await discoverMachineDocs(topic.machineCodes[0]);
      catalogChunksAdded = disc.inserted + disc.updated;
    } catch {
      // Non-blocking
    }
  }

  // 2) Nếu có mạng + gắn API Key AI → khai thác Cloud AI API (Web Search + Deep Reasoning)
  if (isOnline() && hasCloudKey) {
    const res = await runAiResearch(topic.prompt, {
      webSearch: cfg.webSearch,
      deep: cfg.deepReasoning,
      api: { signal: opts.signal },
    });

    const latencyMs = Math.max(1, Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0));

    if (isApiError(res)) {
      const is429 = res.error === "RATE_LIMITED";
      const nextCfg = await saveResearchConfig(db, {
        lastRunAt: nowIso(),
        rateLimitedUntil: is429 ? new Date(now.getTime() + 30 * 60_000).toISOString() : cfg.rateLimitedUntil,
      });
      const log: ResearchRunLog = {
        id: `log-${Date.now()}`,
        at: nowIso(),
        topicId: topic.id,
        topicTitle: topic.title,
        category: topic.category,
        mode: "cloud-ai",
        ok: false,
        model: "cloud-api",
        chunksSaved: catalogChunksAdded,
        sourcesCount: 0,
        latencyMs,
        summary: res.message,
        sources: [],
      };
      await appendResearchLog(db, log);
      return { ran: true, log, config: nextCfg };
    }

    const mem = await memorizeResearchTopic(db, {
      topicId: topic.id,
      title: topic.title,
      category: topic.category,
      machineCodes: topic.machineCodes,
      content: res.text,
      sources: res.sources,
      model: res.model,
    });

    const usedToday = cfg.dailyCountDate === today ? cfg.dailyCountUsed : 0;
    const nextCfg = await saveResearchConfig(db, {
      dailyCountDate: today,
      dailyCountUsed: usedToday + 1,
      lastRunAt: nowIso(),
      lastTopicId: topic.id,
      rateLimitedUntil: null,
    });

    const log: ResearchRunLog = {
      id: `log-${Date.now()}`,
      at: nowIso(),
      topicId: topic.id,
      topicTitle: topic.title,
      category: topic.category,
      mode: "cloud-ai",
      ok: true,
      model: res.model,
      chunksSaved: mem.chunksSaved + catalogChunksAdded,
      sourcesCount: res.sources.length,
      latencyMs,
      summary: res.text.slice(0, 220).replace(/\s+/g, " ") + (res.text.length > 220 ? "…" : ""),
      sources: res.sources.slice(0, 5),
    };
    await appendResearchLog(db, log);
    return { ran: true, log, config: nextCfg };
  }

  // 3) Dự phòng khi chưa gắn API Key hoặc đang ngoại tuyến: học nội bộ từ dữ liệu xưởng & danh mục máy
  const fieldReport = await indexFieldLearning(db);
  const latencyMs = Math.max(1, Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0));
  const nextCfg = await saveResearchConfig(db, {
    lastRunAt: nowIso(),
    lastTopicId: topic.id,
  });
  const totalLocal = fieldReport.chunks + catalogChunksAdded;
  const log: ResearchRunLog = {
    id: `log-${Date.now()}`,
    at: nowIso(),
    topicId: topic.id,
    topicTitle: topic.title,
    category: topic.category,
    mode: "offline-fallback",
    ok: true,
    model: "hopphat-local-indexer",
    chunksSaved: totalLocal,
    sourcesCount: 0,
    latencyMs,
    summary: hasCloudKey
      ? `Đang ngoại tuyến — đã lập chỉ mục ${totalLocal} đoạn dữ liệu nội bộ (${fieldReport.cases} ca xưởng, ${fieldReport.calibrations} công thức).`
      : `Chưa gắn API Key Cloud — đã lập chỉ mục ${totalLocal} đoạn nội bộ. Gắn API Key (Gemini/OpenAI/Claude/Ollama…) để AI tự nghiên cứu web & học thuật liên tục.`,
    sources: [],
  };
  await appendResearchLog(db, log);
  return { ran: true, log, config: nextCfg };
}
