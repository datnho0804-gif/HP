/**
 * BỘ MÁY TÍNH TOÁN KỸ THUẬT & SUY LUẬN ĐỊNH LƯỢNG (Deterministic Engineering Calculator & Reasoning).
 *
 * Chạy 100% thuần phía client/server (không eval, không phụ thuộc mạng) nhằm:
 *  1. Trả lời bài toán kỹ thuật chính xác 100% cho Hopphat AI Agent nội bộ (< 5 ms).
 *  2. Cung cấp khối `<ket_qua_tinh_toan_chuan>` cho Cloud AI API (Gemini/Vertex/OpenAI/Claude/DeepSeek...)
 *     để AI đám mây suy luận chuyên sâu dựa trên con số đã tính chuẩn, tuyệt đối không cộng trừ nhầm.
 */
import machinesSeed from "@/data/machines.json";
import { calculateInfrastructure, compressorPlan } from "@/lib/infrastructure-calc";
import { normalizeVi } from "@/lib/text";

export interface EngineeringCalcItem {
  id: string;
  title: string;
  formula: string;
  steps: string[];
  result: string;
  note?: string;
}

export interface EngineeringCalcBundle {
  items: EngineeringCalcItem[];
  markdown: string;
  groundingBlock: string;
}

// ---------------------------------------------------------------------------
// 1. Safe recursive-descent math expression evaluator (NO eval / NO Function)
// ---------------------------------------------------------------------------

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

function tokenizeMath(input: string): Token[] | null {
  const s = input
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/(\d),(\d)/g, "$1.$2");

  const tokens: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let end = i;
      let dots = 0;
      while (end < s.length && /[0-9.]/.test(s[end]!)) {
        if (s[end] === ".") dots++;
        if (dots > 1) return null;
        end++;
      }
      const num = Number(s.slice(i, end));
      if (!Number.isFinite(num)) return null;
      tokens.push({ type: "num", value: num });
      i = end;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let end = i;
      while (end < s.length && /[a-zA-Z0-9_]/.test(s[end]!)) end++;
      tokens.push({ type: "id", value: s.slice(i, end).toLowerCase() });
      i = end;
      continue;
    }
    if ("+-*/^%".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

export function evaluateSafeMathExpression(expr: string): number | null {
  const tokens = tokenizeMath(expr.trim());
  if (!tokens || tokens.length === 0 || tokens.length > 80) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if (op === "/" && right === 0) throw new Error("DIV0");
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === "op" && (peek() as { value: string }).value === "^") {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === "op" && (peek() as { value: string }).value === "-") {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === "op" && (peek() as { value: string }).value === "+") {
      consume();
      return parseUnary();
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === "op" && (peek() as { value: string }).value === "%") {
      consume();
      val /= 100;
    }
    return val;
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) throw new Error("EOF");
    if (t.type === "num") {
      consume();
      return t.value;
    }
    if (t.type === "id") {
      consume();
      if (t.value === "pi") return Math.PI;
      if (t.value === "e") return Math.E;
      if (peek()?.type === "lparen") {
        consume();
        const arg = parseExpression();
        if (peek()?.type !== "rparen") throw new Error("PAREN");
        consume();
        if (t.value === "sqrt") {
          if (arg < 0) throw new Error("NEG_SQRT");
          return Math.sqrt(arg);
        }
        if (t.value === "abs") return Math.abs(arg);
        if (t.value === "round") return Math.round(arg);
        if (t.value === "sin") return Math.sin((arg * Math.PI) / 180);
        if (t.value === "cos") return Math.cos((arg * Math.PI) / 180);
        if (t.value === "log10") {
          if (arg <= 0) throw new Error("LOG");
          return Math.log10(arg);
        }
      }
      throw new Error("UNKNOWN_ID");
    }
    if (t.type === "lparen") {
      consume();
      const val = parseExpression();
      if (peek()?.type !== "rparen") throw new Error("PAREN");
      consume();
      return val;
    }
    throw new Error("UNEXPECTED");
  }

  try {
    const result = parseExpression();
    if (pos !== tokens.length) return null;
    return Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

function fmtNum(n: number, maxDecimals = 2): string {
  return Number(n.toFixed(maxDecimals)).toLocaleString("vi-VN", {
    maximumFractionDigits: maxDecimals,
  });
}

function parseViNumber(raw: string): number {
  return Number(raw.replace(/\s+/g, "").replace(",", "."));
}

// ---------------------------------------------------------------------------
// 2. Domain Engineering Solvers
// ---------------------------------------------------------------------------

function extractMachinePowerList(question: string): Array<{ code: string; qty: number; powerKw: number }> {
  const norm = normalizeVi(question);
  const found: Array<{ code: string; qty: number; powerKw: number }> = [];

  for (const m of machinesSeed.cashewCatalog) {
    const tokens = [m.code, ...(m.aliases ?? [])];
    for (const tok of tokens) {
      const escaped = tok.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const qtyBefore = new RegExp(`(\\d+)\\s*(?:may|bo|chiec|con)?\\s*${escaped}(?![a-z0-9])`, "i");
      const plainRe = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
      if (plainRe.test(question) || plainRe.test(norm)) {
        const kwMatch = m.power.match(/(\d+(?:[.,]\d+)?)\s*kW/i);
        const powerKw = kwMatch ? parseViNumber(kwMatch[1]!) : 0;
        const qm = question.match(qtyBefore) ?? norm.match(qtyBefore);
        const qty = qm ? Math.max(1, Math.min(20, Number(qm[1]))) : 1;
        if (powerKw > 0 && !found.some((f) => f.code === m.code)) {
          found.push({ code: m.code, qty, powerKw });
        }
        break;
      }
    }
  }
  return found;
}

function nextStandardBreakerA(amps: number): number {
  const tiers = [10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400];
  return tiers.find((t) => t >= amps) ?? Math.ceil(amps / 50) * 50;
}

function extractExplicitMathCandidate(question: string): string | null {
  // Match expressions containing at least one arithmetic operator and two numbers (e.g. "(1250 - 38) / 1250 * 100" or "3,5 * 2 + 6,4")
  const match = question.match(
    /(?:sqrt|abs|round|sin|cos|log10)?\s*\(?\s*\d+(?:[.,]\d+)?%?(?:\s*[+\-*/×÷^]\s*(?:(?:sqrt|abs|round|sin|cos|log10)\s*)?\(?\s*\d+(?:[.,]\d+)?%?\)?)+(?:\s*\))*/,
  );
  if (!match) return null;
  const candidate = match[0].trim();
  // Avoid dates like 28/11/2026 or model codes like 64-02 or ratios like 1/2 if there is no calculation intent
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(candidate)) return null;
  if (/^\d{1,2}-\d{1,2}$/.test(candidate)) return null;
  const hasOperator = /[+*/×÷^]/.test(candidate) || /\d+\s+-\s+\d+/.test(candidate);
  if (!hasOperator) return null;
  return candidate;
}

/**
 * Tự động phát hiện và giải các bài toán kỹ thuật & toán học trong câu hỏi của kỹ sư.
 */
export function solveEngineeringCalculations(question: string): EngineeringCalcBundle {
  const qRaw = question.trim();
  const q = normalizeVi(qRaw);
  const items: EngineeringCalcItem[] = [];

  // A) Explicit arithmetic expression calculation
  const mathExpr = extractExplicitMathCandidate(qRaw);
  const hasCalcWord =
    q.includes("tinh") ||
    q.includes("bang bao nhieu") ||
    q.includes("ket qua") ||
    q.includes("=") ||
    /[*×÷^()]/.test(qRaw);
  if (mathExpr && hasCalcWord) {
    const val = evaluateSafeMathExpression(mathExpr);
    if (val !== null) {
      items.push({
        id: "arithmetic",
        title: "Tính toán biểu thức số học",
        formula: mathExpr,
        steps: [`Đánh giá chính xác biểu thức \`${mathExpr}\``],
        result: fmtNum(val, 4),
      });
    }
  }

  // B) Multi-machine / explicit electrical power (kW / HP), 3-phase current, energy (kWh), CB sizing
  const machinePowers = extractMachinePowerList(qRaw);
  const kwMatches = Array.from(qRaw.matchAll(/(\d+(?:[.,]\d+)?)\s*kW\b/gi)).map((m) => parseViNumber(m[1]!));
  const hpMatches = Array.from(qRaw.matchAll(/(\d+(?:[.,]\d+)?)\s*HP\b/gi)).map((m) => parseViNumber(m[1]!));
  const wantsElectricCalc =
    q.includes("dong dien") ||
    q.includes("ampe") ||
    q.includes("3 pha") ||
    q.includes("1 pha") ||
    q.includes("kwh") ||
    q.includes("tien dien") ||
    q.includes("dien nang") ||
    q.includes("aptomat") ||
    q.includes("cb ") ||
    q.includes("quy doi") ||
    (machinePowers.length >= 2 && (q.includes("tong cong suat") || q.includes("tinh") || q.includes("dien")));

  const explicitKwTotal = kwMatches.reduce((a, b) => a + b, 0) + hpMatches.reduce((a, b) => a + b * 0.7457, 0);
  const catalogKwTotal = machinePowers.reduce((a, m) => a + m.qty * m.powerKw, 0);
  const totalKw = explicitKwTotal > 0 ? explicitKwTotal : catalogKwTotal;

  if (totalKw > 0 && (wantsElectricCalc || (kwMatches.length > 0 && hpMatches.length === 0 && q.includes("hp")) || (hpMatches.length > 0 && q.includes("kw")))) {
    const is1Phase = q.includes("1 pha") || q.includes("220v") || q.includes("220 v");
    const voltageMatch = qRaw.match(/(\d{3})\s*V\b/i);
    const voltage = voltageMatch ? Number(voltageMatch[1]) : is1Phase ? 220 : 380;
    const cosPhiMatch = qRaw.match(/cos\s*(?:phi|φ)?\s*=?\s*(0[.,]\d+)/i);
    const cosPhi = cosPhiMatch ? parseViNumber(cosPhiMatch[1]!) : 0.85;

    const currentA = is1Phase
      ? (totalKw * 1000) / (voltage * cosPhi)
      : (totalKw * 1000) / (Math.sqrt(3) * voltage * cosPhi);
    const hpEq = totalKw / 0.7457;
    const recommendedCb = nextStandardBreakerA(currentA * 1.25);

    const hoursMatch = q.match(/(\d+(?:[.,]\d+)?)\s*(?:gio|h\/ngay|tieng|h\b)/i);
    const hours = hoursMatch ? parseViNumber(hoursMatch[1]!) : null;
    const priceMatch = q.match(/(\d+(?:[.,]\d+)?)\s*(?:d\/kwh|vnd\/kwh|dong\/kwh)/i);
    const unitPrice = priceMatch ? parseViNumber(priceMatch[1]!) : null;

    const steps: string[] = [];
    if (machinePowers.length > 0 && explicitKwTotal === 0) {
      steps.push(
        `Tổng công suất danh mục: ${machinePowers.map((m) => `${m.qty} × ${m.code} (${fmtNum(m.powerKw)} kW)`).join(" + ")} = ${fmtNum(totalKw)} kW`,
      );
    }
    steps.push(`Quy đổi cơ học: ${fmtNum(totalKw)} kW ≈ ${fmtNum(hpEq, 2)} HP (1 HP = 0,7457 kW)`);
    steps.push(
      is1Phase
        ? `Dòng điện 1 pha (${voltage} V, cosφ = ${cosPhi}): I = (${fmtNum(totalKw)} × 1000) / (${voltage} × ${cosPhi}) = ${fmtNum(currentA, 2)} A`
        : `Dòng điện 3 pha (${voltage} V, cosφ = ${cosPhi}): I = (${fmtNum(totalKw)} × 1000) / (√3 × ${voltage} × ${cosPhi}) = ${fmtNum(currentA, 2)} A`,
    );
    steps.push(`Aptomat (CB) tham chiếu (1,25 × I = ${fmtNum(currentA * 1.25, 1)} A): chọn từ ${recommendedCb} A trở lên`);
    if (hours !== null && hours > 0) {
      const kwh = totalKw * hours;
      steps.push(
        `Điện năng tiêu thụ tối đa trong ${fmtNum(hours)} giờ: ${fmtNum(totalKw)} × ${fmtNum(hours)} = ${fmtNum(kwh, 2)} kWh${
          unitPrice ? ` (ước tính ${fmtNum(kwh * unitPrice, 0)} đ với giá ${fmtNum(unitPrice, 0)} đ/kWh)` : ""
        }`,
      );
    }

    items.push({
      id: "electrical-power",
      title: `Tính điện công nghiệp (${is1Phase ? "1 pha" : "3 pha"} · ${fmtNum(totalKw)} kW)`,
      formula: is1Phase ? "I = P × 1000 / (U × cosφ)" : "I = P × 1000 / (√3 × U × cosφ)",
      steps,
      result: `${fmtNum(totalKw)} kW (≈ ${fmtNum(hpEq)} HP) · I = ${fmtNum(currentA, 2)} A · CB ≥ ${recommendedCb} A`,
      note: "Công thức kỹ thuật điện tổng quát (giả định cosφ = 0,85 khi không nêu rõ); chọn cáp & CB thực tế tuân thủ TCVN và dòng khởi động.",
    });

    if (machinePowers.length >= 2) {
      const infra = calculateInfrastructure({
        machines: machinePowers.map((m) => ({ modelCode: m.code, qty: m.qty })),
        stage: q.includes("nhan song") || q.includes("chua boc") ? "nhan-song" : "nhan-trang",
        platformHeightMm: 600,
        includeDustSuction: true,
      });
      items.push({
        id: "multi-machine-infra",
        title: "Hạ tầng cụm máy Hợp Phát (máy nén & ổn áp)",
        formula: "Tổng tải danh mục + dự phòng ổn áp 30%",
        steps: [
          `Máy nén khí tối thiểu: ${infra.minCompressorHp} HP → khuyến nghị ${compressorPlan(infra.minCompressorHp).label} (${infra.airPressureMpaRange})`,
          `Ổn áp 3 pha đề xuất: ≥ ${infra.stabilizerKva} kVA · Tiếp địa độc lập < 4 Ω`,
        ],
        result: `Máy nén ${compressorPlan(infra.minCompressorHp).label} · Ổn áp ≥ ${infra.stabilizerKva} kVA`,
      });
    }
  }

  // C) Pneumatic pressure & flow conversion (MPa <-> bar <-> psi, m³/min <-> L/min)
  const mpaMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*MPa\b/i);
  const barMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*bar\b/i);
  const psiMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*psi\b/i);
  const m3MinMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*(?:m3|m³)\s*\/\s*(?:phut|min|p)\b/i);
  const lMinMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*(?:l|lit)\s*\/\s*(?:phut|min|p)\b/i);

  if (mpaMatch || barMatch || psiMatch || m3MinMatch || lMinMatch) {
    const steps: string[] = [];
    let summaryParts: string[] = [];
    let pressureMpa: number | null = null;

    if (mpaMatch) {
      pressureMpa = parseViNumber(mpaMatch[1]!);
      steps.push(`${fmtNum(pressureMpa, 3)} MPa = ${fmtNum(pressureMpa * 10, 2)} bar = ${fmtNum(pressureMpa * 145.038, 1)} psi`);
      summaryParts.push(`${fmtNum(pressureMpa, 2)} MPa = ${fmtNum(pressureMpa * 10, 2)} bar = ${fmtNum(pressureMpa * 145.038, 1)} psi`);
    } else if (barMatch) {
      const bar = parseViNumber(barMatch[1]!);
      pressureMpa = bar / 10;
      steps.push(`${fmtNum(bar, 2)} bar = ${fmtNum(pressureMpa, 3)} MPa = ${fmtNum(bar * 14.5038, 1)} psi`);
      summaryParts.push(`${fmtNum(bar, 2)} bar = ${fmtNum(pressureMpa, 2)} MPa = ${fmtNum(bar * 14.5038, 1)} psi`);
    } else if (psiMatch) {
      const psi = parseViNumber(psiMatch[1]!);
      pressureMpa = psi / 145.038;
      steps.push(`${fmtNum(psi, 1)} psi = ${fmtNum(pressureMpa * 10, 2)} bar = ${fmtNum(pressureMpa, 3)} MPa`);
      summaryParts.push(`${fmtNum(psi, 1)} psi = ${fmtNum(pressureMpa, 3)} MPa`);
    }

    if (m3MinMatch) {
      const m3 = parseViNumber(m3MinMatch[1]!);
      steps.push(`Lưu lượng khí: ${fmtNum(m3, 2)} m³/phút = ${fmtNum(m3 * 1000, 0)} L/phút`);
      summaryParts.push(`${fmtNum(m3, 2)} m³/phút = ${fmtNum(m3 * 1000, 0)} L/phút`);
    } else if (lMinMatch) {
      const l = parseViNumber(lMinMatch[1]!);
      steps.push(`Lưu lượng khí: ${fmtNum(l, 0)} L/phút = ${fmtNum(l / 1000, 3)} m³/phút`);
      summaryParts.push(`${fmtNum(l, 0)} L/phút = ${fmtNum(l / 1000, 3)} m³/phút`);
    }

    let note = "Áp suất làm việc chuẩn cho súng hơi máy tách màu Hợp Phát: 0,6–0,8 MPa (6–8 bar).";
    if (pressureMpa !== null && pressureMpa < 0.6) {
      note = `CẢNH BÁO: Áp suất ${fmtNum(pressureMpa, 2)} MPa (${fmtNum(pressureMpa * 10, 1)} bar) THẤP hơn ngưỡng chuẩn 0,6 MPa (6 bar) — lực bắn yếu, dễ gây sót hạt nặng / hạt sâu!`;
    } else if (pressureMpa !== null && pressureMpa > 0.85) {
      note = `LƯU Ý: Áp suất ${fmtNum(pressureMpa, 2)} MPa (${fmtNum(pressureMpa * 10, 1)} bar) CAO hơn vùng chuẩn 0,6–0,8 MPa — dễ làm vỡ nhân điều và tăng hao mòn màng van điện từ.`;
    }

    items.push({
      id: "pneumatic",
      title: "Quy đổi & đánh giá áp suất / lưu lượng khí nén",
      formula: "1 MPa = 10 bar = 145,038 psi · 1 m³/phút = 1000 L/phút",
      steps,
      result: summaryParts.join(" · "),
      note,
    });
  }

  // D) Free-fall / chute kinematics for optical sorter ejector delay (h -> t in ms, v in m/s)
  const wantsKinematics =
    q.includes("roi tu do") ||
    q.includes("van toc roi") ||
    q.includes("do tre") ||
    q.includes("thoi gian roi") ||
    q.includes("camera den sung");
  const distMmMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*mm\b/i);
  const distCmMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*cm\b/i);
  if (wantsKinematics && (distMmMatch || distCmMatch)) {
    const hMeters = distMmMatch ? parseViNumber(distMmMatch[1]!) / 1000 : parseViNumber(distCmMatch![1]!) / 100;
    if (hMeters > 0.005 && hMeters <= 3) {
      const g = 9.81;
      const tFreeFallMs = Math.sqrt((2 * hMeters) / g) * 1000;
      const vFreeFall = Math.sqrt(2 * g * hMeters);
      // With initial slide exit velocity ~1.8 m/s (typical belt/chute exit speed), travel time over small gap s:
      const vTypical = 2.0;
      const tBeltGapMs = ((-vTypical + Math.sqrt(vTypical * vTypical + 2 * g * hMeters)) / g) * 1000;
      items.push({
        id: "kinematics-delay",
        title: "Động học hạt rơi & ước lượng Độ trễ bắn súng (Học thuật)",
        formula: "t = √(2h / g) · v = √(2gh) (g = 9,81 m/s²)",
        steps: [
          `Khoảng cách h = ${fmtNum(hMeters * 1000, 1)} mm (${fmtNum(hMeters, 3)} m)`,
          `Nếu rơi tự do từ vận tốc đầu v₀ = 0: t = ${fmtNum(tFreeFallMs, 2)} ms, vận tốc tại vùng súng v = ${fmtNum(vFreeFall, 2)} m/s`,
          `Nếu hạt có vận tốc ban đầu v₀ ≈ 2,0 m/s (ra khỏi máng/băng tải): thời gian bay qua quãng h ≈ ${fmtNum(tBeltGapMs, 2)} ms`,
        ],
        result: `Rơi tự do: ${fmtNum(tFreeFallMs, 1)} ms · Có v₀ ≈ 2 m/s: ${fmtNum(tBeltGapMs, 1)} ms`,
        note: "Kết quả học thuật cơ học để giải thích vì sao thay đổi tốc độ băng tải / độ dốc máng buộc phải dò lại Độ trễ mới trên HMI (dải thực tế trên máy phải dò theo quy trình 4 bước và chờ Kỹ sư trưởng xác nhận).",
      });
    }
  }

  // E) Production throughput & defect/yield mass balance
  const kgHMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*kg\s*\/\s*(?:h|gio)\b/i);
  const tonHMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*(?:tan|t)\s*\/\s*(?:h|gio)\b/i);
  const pctMatches = Array.from(qRaw.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)).map((m) => parseViNumber(m[1]!));

  if ((kgHMatch || tonHMatch) && (q.includes("san luong") || q.includes("ca") || q.includes("phe") || q.includes("thu hoi") || pctMatches.length > 0)) {
    const kgPerHour = kgHMatch ? parseViNumber(kgHMatch[1]!) : parseViNumber(tonHMatch![1]!) * 1000;
    const shiftHoursMatch = qRaw.match(/(\d+(?:[.,]\d+)?)\s*(?:gio|h)\b/i);
    const shiftHours = shiftHoursMatch ? parseViNumber(shiftHoursMatch[1]!) : 8;
    const tonPerShift = (kgPerHour * shiftHours) / 1000;
    const steps = [
      `Lưu lượng đầu vào: ${fmtNum(kgPerHour, 1)} kg/giờ (${fmtNum(kgPerHour / 1000, 3)} tấn/giờ)`,
      `Sản lượng trong ${fmtNum(shiftHours, 1)} giờ: ${fmtNum(kgPerHour * shiftHours, 0)} kg = ${fmtNum(tonPerShift, 2)} tấn`,
    ];
    let result = `${fmtNum(kgPerHour, 0)} kg/h · ${fmtNum(tonPerShift, 2)} tấn / ${fmtNum(shiftHours, 0)}h`;
    if (pctMatches.length > 0) {
      const p = pctMatches[0]!;
      const partKgH = (kgPerHour * p) / 100;
      const remainKgH = kgPerHour - partKgH;
      steps.push(
        `Với tỷ lệ ${fmtNum(p, 2)}%: phần tách ra = ${fmtNum(partKgH, 1)} kg/h (${fmtNum((partKgH * shiftHours) / 1000, 3)} tấn/ca) · phần còn lại = ${fmtNum(remainKgH, 1)} kg/h`,
      );
      result += ` · ${fmtNum(p, 2)}% = ${fmtNum(partKgH, 1)} kg/h`;
    }
    items.push({
      id: "throughput-balance",
      title: "Cân bằng khối lượng & sản lượng phân loại",
      formula: "Sản lượng (tấn) = (kg/h × giờ) / 1000 · Lượng phế = Đầu vào × (% / 100)",
      steps,
      result,
    });
  }

  if (items.length === 0) {
    return { items: [], markdown: "", groundingBlock: "" };
  }

  const mdLines = ["### Kết quả tính toán kỹ thuật chuẩn (Deterministic Engine)"];
  const groundLines = ["<ket_qua_tinh_toan_chuan>"];

  for (const item of items) {
    mdLines.push(`- **${item.title}** *(Công thức: \`${item.formula}\`)*`);
    for (const st of item.steps) mdLines.push(`  - ${st}`);
    mdLines.push(`  - **Kết quả chuẩn:** **${item.result}**`);
    if (item.note) mdLines.push(`  - *Ghi chú:* ${item.note}`);

    groundLines.push(
      `[CALC:${item.id}] ${item.title} | Công thức: ${item.formula} | Các bước: ${item.steps.join(" ; ")} | Kết quả: ${item.result}${item.note ? ` | Lưu ý: ${item.note}` : ""}`,
    );
  }
  groundLines.push("</ket_qua_tinh_toan_chuan>");

  return {
    items,
    markdown: mdLines.join("\n"),
    groundingBlock: groundLines.join("\n"),
  };
}
