/**
 * CẨM NANG HIỆU CHỈNH 2 BƯỚC — quy tắc & câu chữ hướng dẫn HMI.
 *
 * Nguồn: tài liệu "Chuyển đổi Code Hopphat-TechOps-Pro" do chủ dự án cung cấp (11/2026),
 * viết lại từ Tài liệu Đào tạo Kỹ sư 09/2021 + Cẩm nang vận hành Hợp Phát.
 * Các mốc số (Kích cỡ 16, Giới hạn độ sáng dưới 10–20, Lần Đnhạy 4–6, Tỷ lệ màu 100,
 * Ngưỡng màu 20, áp 0,6–0,8 / 0,25–0,4 MPa, năng suất kg/h/máng) trùng với
 * `calibration-handbook.ts` đang có. Mọi trị số chỉ là MỐC KHỞI ĐIỂM để dò tại xưởng.
 *
 * Tên nút / menu HMI giữ NGUYÊN VĂN như trên màn hình máy (Cđ nền, Cđ c. liệu, Cđ bộ nhớ,
 * Mở mới, Giữ mới, Độ trễ mới, C.kim, Ghạn Đnhạy, Lần Đnhạy…).
 */

export const HANDBOOK_TWO_STEP_SOURCE =
  "Tài liệu chuyển đổi Cẩm nang Hợp Phát (11/2026) · Tài liệu Đào tạo Kỹ sư 09/2021";

/** Gợi ý nhanh — thành phẩm cần giữ. */
export const HANDBOOK_GOOD_PRESETS = ["W240", "W320", "W450", "WS", "LP", "SP", "BB", "Nhân sống"] as const;

/** Gợi ý nhanh — lỗi / phế cần loại. */
export const HANDBOOK_DEFECT_PRESETS = [
  "Lụa kim",
  "Lụa lưng",
  "Lụa bụng",
  "Sâu",
  "Nám",
  "Teo",
  "Đen",
  "Vỏ / 50-50 / Sọ khỉ",
  "Dầu",
] as const;

/** Bố cục 3 hàng chip lỗi trên giao diện (Bản 1 — Tinh gọn Nguyên bản). */
export const HANDBOOK_DEFECT_ROWS: readonly (readonly (typeof HANDBOOK_DEFECT_PRESETS)[number][])[] = [
  ["Lụa kim", "Lụa lưng", "Lụa bụng"],
  ["Sâu", "Nám", "Teo", "Đen"],
  ["Vỏ / 50-50 / Sọ khỉ", "Dầu"],
];

/**
 * Nhận biết yêu cầu phân size trong phần "lỗi cần loại" (chữ thường, GIỮ dấu để phân biệt
 * "vỡ" (hạt bể) với "vỏ" (vỏ lụa)). Mã cấp hạt chỉ ở phần thành phẩm (vd. "W320") KHÔNG
 * tự bật phân size — chỉ bật khi cần loại theo cỡ.
 */
export const SIZE_TOKENS = ["size", "cỡ", "vỡ", "bể", "w180", "w210", "w240", "w320", "w450", "ws", "sws", "lp", "sp", "bb"] as const;
export const SIZE_PHRASES = ["hạt nhỏ", "hạt lớn", "hạt dài", "hạt ngắn", "phân cỡ", "phân size"] as const;

/** Lỗi phức tạp nên bật Thông minh – AI (Phân tích thông minh / Svm Ana). Chữ thường, giữ dấu. */
export const AI_DEFECT_PHRASES = ["lụa lưng", "lụa bụng", "sâu", "nám", "50-50", "sọ khỉ"] as const;

export const BACKGROUND_REASONS = {
  sizeRule: "Quy tắc bắt buộc: chức năng phân size chỉ dùng trên bảng nền Xanh lam (mã A).",
  blueContrast: "Bảng nền Xanh lam (mã A) tăng tương phản giữa nhân điều trắng và lỗi lụa / sâu / nám.",
  white: "Bảng nền Trắng (mã B) phù hợp tách tạp chất màu tối / đen rõ nét.",
} as const;

export const CONFIRMATION_QUESTIONS = [
  "Tỉ lệ lỗi đầu vào nhiều hay ít, và nguyên liệu đã qua nước bắn nào trước đó chưa?",
  "Nhà máy ưu tiên thành phẩm sạch tối đa hay ưu tiên giữ năng suất / ít hao phế?",
  "Đồng ý phương án trên để xuất hướng dẫn cài đặt HMI chi tiết, hay cần bổ sung lỗi khác?",
] as const;

export const PRIORITY_NOTES = {
  twoDeck: "Máy 2 tầng: tầng 1 tách thành phẩm sạch, tầng 2 bắn lại phế để tăng thu hồi.",
  oneDeck: "Máy 1 tầng: cân bằng tốc độ cấp liệu và độ nhạy để giảm lẫn hạt trắng trong phế.",
  cleanest: "Ưu tiên thành phẩm sạch tối đa (chấp nhận phế lẫn hạt tốt cao hơn một chút để bắn tái).",
  throughput: "Ưu tiên giữ năng suất và hạn chế lẫn nhân trắng trong phế.",
} as const;

export const DEFECT_LEVEL_NOTES = {
  thap: "Lỗi đầu vào thấp: giữ độ nhạy ở mốc khởi điểm, tăng dần từng nấc nhỏ khi còn sót.",
  trung_binh: "Lỗi đầu vào trung bình: dò độ nhạy theo từng chế độ, kiểm tra mẫu thành phẩm & phế sau mỗi lần chỉnh.",
  cao: "Lỗi đầu vào cao: giảm cấp liệu về cận dưới năng suất tham chiếu trước khi tăng độ nhạy, cân nhắc chia thêm nước bắn.",
} as const;

export const STEP2_TEXT = {
  preChecks: [
    "Kiểm tra áp suất nguồn đạt 0,6–0,8 MPa và áp vận hành tại máy ổn định 0,25–0,4 MPa (cảm biến áp ngắt khi áp đầu vào < 0,4 MPa).",
    "Vệ sinh 2 mặt kính buồng quang học, kiểm tra độ hở le cấp liệu và tốc độ băng tải (máy băng tải) để dòng liệu đi qua tâm vùng nhìn camera, không đập vào miệng súng hoặc le phân tách.",
  ],
  backgroundStep: (plate: string, code: string) =>
    `Vào mục Cđ nền: chọn bảng nền ${plate} (mã ${code}), giữ mặc định Tỷ lệ màu = 100, Ngưỡng màu = 20.`,
  modeEntry: "Phân loại màu sắc: Cài đặt thông số → Đồng ý → Chế độ bắn (nhấp 1 lần sáng nền = bật, nhấp lại = tắt).",
  sizeEntry:
    "Phân size: Cài đặt thông số → Đồng ý → Chế độ → bật Bắn nhỏ / Bắn lớn / Bắn dài / Bắn ngắn / Bắn tròn / Bắn khác tròn theo yêu cầu (không dùng Bắn dày/mỏng/sọc/khác màu — chưa sử dụng được).",
  sensitivityPrinciple: "Nguyên tắc: mọi độ nhạy đều tỉ lệ thuận — tăng trị số bắn nhiều hơn, giảm trị số bắn ít hơn.",
  sensitivityColor:
    "Độ nhạy → Chi tiết (bắn màu): Kích cỡ = 16 (hạt điều) làm mốc khởi điểm; lỗi nhỏ giảm C.kim, lỗi lớn tăng C.kim; Giới hạn độ sáng dưới = 10–20 để bỏ qua bụi.",
  sensitivitySize: "Chi tiết Phân size: chỉnh Ghạn Đnhạy (bỏ qua bụi), đặt Lần Đnhạy = 4 hoặc 6 (chuẩn hạt điều).",
  sensitivityAi:
    "Thông minh – AI: Chi tiết đặt Kích cỡ = 16 → Phân tích thông minh (Svm Ana) → Chụp hình (Cap) → đánh dấu Tốt (Good) trước, Xấu (Bad) sau (3–5 lần) → Chỉnh (AI Identify) → Mô phỏng (Sim) → Đánh dấu (Mark), dùng +/- chỉnh vùng → Thoát (Exit) chạy thử.",
  delay:
    "Dò độ trễ: Cài đặt thông số → Đồng ý → Độ trễ → cố định Mở mới và Giữ mới, dò Độ trễ mới từ thấp lên đến khi thành phẩm sạch nhất & phế ít lẫn hạt tốt nhất; tiếp theo cố định Độ trễ mới và Mở mới để dò Giữ mới (lực bắn), cuối cùng dò Mở mới.",
  feeder: (rates: string) =>
    `Chỉnh cấp liệu: Cđ c. liệu (0–100), tick bật/tắt từng bộ rung, bám năng suất tham chiếu ${rates}.`,
  glass: "Cài chu kỳ tự động lau kính (TG lkính, Khoảng TG) theo độ bụi nguyên liệu thực tế.",
  memory:
    "Lưu bộ nhớ (Cđ bộ nhớ — 40 ô): gọi chương trình đang chạy ổn định → chọn ô nhớ đích → Lưu lại → nhập 4 số cuối của mỗi dãy số → Xác nhận; sau đó gọi ô nhớ mới ra chỉnh để không làm hỏng chương trình gốc.",
  ledBalance: "Quan sát thanh LED mặt máy để cân bằng độ nhạy Cam trước – Cam sau và cân đều giữa các máng.",
  stillDirty:
    "Thành phẩm còn sót lỗi dù đã tăng độ nhạy: kiểm tra bụi bám kính quang học, xả nước lọc khí và chạy Ktr van để loại trừ nghẹt van hơi.",
  disclaimer:
    "Mọi trị số (Kích cỡ 16, C.kim, Giới hạn độ sáng dưới 10–20, Lần Đnhạy 4–6, Độ trễ mới / Mở mới / Giữ mới) là mốc khởi điểm để dò theo từng lô hạt tại xưởng — không phải thông số cố định của máy.",
} as const;
