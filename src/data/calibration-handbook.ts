/**
 * CẨM NANG VẬN HÀNH & HIỆU CHỈNH MÁY TÁCH MÀU HỢP PHÁT
 * Nguồn chính thức từ tài liệu kỹ thuật thực chiến Hợp Phát Technologies (không chứa số SOS).
 */

export interface CoreBenchmark {
  label: string;
  value: string;
  note: string;
}

export interface ColorModeRow {
  fn: string;
  hmi: string;
  desc: string;
}

export interface PassFlowItem {
  num: string;
  title: string;
  tag: string;
  pp: string;
  tp: string;
}

export interface DeepLearningLabel {
  code: string;
  rawTag: string;
  desc: string;
  defaultSens: string;
}

export interface FieldTroubleItem {
  id: string;
  title: string;
  badge: string;
  causes: string[];
  fixes: string[];
}

export const CORE_OPERATING_BENCHMARKS: readonly CoreBenchmark[] = [
  {
    label: "Áp nguồn / Vận hành",
    value: "0,6–0,8 / 0,25–0,4 MPa",
    note: "Ngắt lỗi rung nếu áp nguồn < 0,4 MPa",
  },
  {
    label: "Nguồn điện chuẩn",
    value: "220 V / 50 Hz",
    note: "Qua ổn áp riêng + tiếp địa độc lập < 4 Ω",
  },
  {
    label: "Kích cỡ / Lọc bụi",
    value: "Size 16 · ĐS 10–20",
    note: "Hạt điều chuẩn (Phân size: Lần Đnhạy 4–6, Ghạn ~10)",
  },
  {
    label: "Bảng nền Phân Size",
    value: "Xanh lam (A)",
    note: "Bắt buộc chuyển nền A khi bắn phân cỡ",
  },
];

export const DAILY_4_STEPS = [
  {
    step: 1,
    title: "Khởi động tuần tự khí nén & làm nóng hệ thống",
    detail:
      "Bật máy sấy khí → máy nén khí đạt 0,6–0,8 MPa → xả nước 3 bộ lọc khí → mở máy tách màu làm ấm 5–10 phút → kiểm tra màn hình không còn cảnh báo thiếu hơi.",
  },
  {
    step: 2,
    title: "Nạp chương trình (Bộ nhớ / Cấu hình)",
    detail:
      "Vào Bộ nhớ đang sử dụng (hoặc Cấu hình / Mode) → chọn đúng tên chương trình đã cài theo mã hạt → bấm Ứng dụng. Mẹo: Copy sang ô nhớ trống mới trước khi chỉnh sửa để giữ nguyên bản gốc.",
  },
  {
    step: 3,
    title: "Chỉnh lưu lượng cấp liệu & kiểm tra dòng hạt",
    detail:
      "Vào Cài đặt cấp liệu (Cđ c. liệu) chỉnh rung từ 0–100 (thường 70–85 tùy liệu), tick bật/tắt từng bộ rung 1, 2... Quan sát dòng liệu đi qua giữa vòng canh, không chồng hạt, không va đập miệng súng.",
  },
  {
    step: 4,
    title: "Tinh chỉnh Độ nhạy & giám sát LED súng hơi",
    detail:
      "Bật Lưu lượng + Súng hơi → bấm Vận hành (Run). Nguyên tắc tỉ lệ thuận: Tăng số = bắn nhiều hơn. Nhìn dãy đèn LED mặt máy (64 đèn/ô) để cân bằng cam trước – cam sau và giữa các máng.",
  },
] as const;

export const DELAY_TUNING_4_STEPS = [
  {
    code: "B1",
    title: "Kích hoạt dòng mẫu & tín hiệu bắn",
    detail:
      "Chế độ mặc định: Chế độ bắn = 1 van hơi (không tick ô Cđộ súng). Chọn 1 bộ rung chạy tốc độ vừa phải; tăng độ nhạy màu cần bắn đến khi camera nhận tín hiệu và nghe tiếng van hơi bắt đầu bắn.",
  },
  {
    code: "B2",
    title: "Dò Độ trễ mới (bắn màu) / Chọn form (bắn size)",
    detail:
      "Cố định Mở mới & Giữ mới, tăng dần Độ trễ từ mức khởi điểm, so sánh mẫu Thành phẩm & Phế phẩm để tìm điểm Thành phẩm sạch nhất & Phế ít lẫn hạt tốt nhất.",
  },
  {
    code: "B3",
    title: "Dò Giữ mới (Lực bắn / độ rộng xung)",
    detail:
      "Cố định Độ trễ & Mở mới, tăng/giảm Giữ mới sao cho thổi văng dứt khoát hạt lỗi qua vách chia mà không kéo theo hạt trắng bên cạnh.",
  },
  {
    code: "B4",
    title: "Dò Mở mới & cân bằng điều áp vận hành",
    detail:
      "Cố định Độ trễ & Giữ mới, tinh chỉnh Mở mới tương tự → đồng bộ chỉnh van điều áp khí nén (0,25–0,4 MPa) theo trọng lượng hạt → nhấn Đồng ý và Lưu lại.",
  },
] as const;

export const CKIM_SIM_SAMPLES = [
  { id: "dust", name: "Hạt bụi li ti", defectSize: 6, brightness: 12, color: "#94a3b8", dotR: 2, desc: "Bụi lụa bay trong buồng" },
  { id: "silk", name: "Lụa kim nhỏ", defectSize: 28, brightness: 60, color: "#b45309", dotR: 4, desc: "Điểm lụa mảnh trên bụng" },
  { id: "spot", name: "Vết nám / Sâu vừa", defectSize: 58, brightness: 80, color: "#78350f", dotR: 7, desc: "Lỗi trung bình trên lưng" },
  { id: "black", name: "Hạt sâu đen lớn", defectSize: 105, brightness: 95, color: "#1e293b", dotR: 11, desc: "Đen nặng / Lụa lớn" },
] as const;

export const COLOR_MODES_14: readonly ColorModeRow[] = [
  { fn: "Màu sắc", hmi: "Màu / hue", desc: "Bắn các màu theo cánh quạt vùng màu HSV được chọn (vùng bị mất trống trắng là vùng máy bắn)." },
  { fn: "Bão hòa Cao", hmi: "bhoà C / sat-h", desc: "Bắn hạt có màu vàng (hạt vàng, nám vàng, dầu đậm)." },
  { fn: "Bão hòa Thấp", hmi: "bhoà T / sat-l", desc: "Bắn hạt có màu trắng (dùng khi bắn ngược lấy hạt trắng từ phế)." },
  { fn: "Giá trị Cao", hmi: "gtrị C / val-h", desc: "Bắn hạt màu tối (sâu đen, vỏ cứng, lụa đậm)." },
  { fn: "Giá trị Thấp", hmi: "gtrị T / val-l", desc: "Bắn hạt màu sáng (dùng trong bắn ngược / tách sáng)." },
  { fn: "Đỏ Cao", hmi: "đỏ đậm / red-h", desc: "Bắn hạt màu sáng & tông đỏ; giữ lại các hạt màu tối, màu đen." },
  { fn: "Đỏ Thấp", hmi: "đỏ nhạt / red-l", desc: "Bắn hạt đen, đậm, tối màu nhưng ưu tiên giữ hạt tông đỏ." },
  { fn: "Xanh lá Cao", hmi: "Xlá đậm / green-h", desc: "Bắn hạt màu sáng, tông vàng – xanh lá; giữ hạt màu tối, đen." },
  { fn: "Xanh lá Thấp", hmi: "Xlá nhạt / green-l", desc: "Bắn hạt đen, đậm, tối màu; giữ hạt tông vàng, xanh lá." },
  { fn: "Xanh dương Cao", hmi: "Xdương đậm / blue-h", desc: "Bắn các hạt có màu sáng." },
  { fn: "Xanh dương Thấp", hmi: "Xdương nhạt / blue-l", desc: "Bắn hạt đen, đậm, tối màu, sắc màu đậm (rất hay dùng tách đen/sâu/lụa trên điều trắng)." },
  { fn: "Đỏ / Xanh lá Cao", hmi: "đỏ Xlá đậm / rg-h", desc: "Bắn hạt tông đỏ trong nguyên liệu có tông đỏ và xanh lá (tách lụa nâu đỏ)." },
  { fn: "Đỏ / Xanh lá Thấp", hmi: "đỏ Xlá nhạt / rg-l", desc: "Bắn hạt tông xanh lá trong nguyên liệu có tông đỏ và xanh lá." },
  { fn: "Xanh lá / Xanh dương Cao", hmi: "Xlá Xdương đậm / gb-h", desc: "Bắn hạt tông xanh lá trong nguyên liệu có tông xanh lá và xanh dương." },
];

export const SIZE_MODES = [
  { name: "Bắn lớn", code: "big", active: true, desc: "Bắn các hạt kích thước lớn nằm trong nguyên liệu hạt nhỏ." },
  { name: "Bắn nhỏ", code: "small", active: true, desc: "Bắn hạt nhỏ (W450, LP, SP, WS) ra khỏi hàng nguyên W240/W320." },
  { name: "Bắn dài / Bắn ngắn", code: "close / short", active: true, desc: "Phân loại hạt dài trong hạt ngắn hoặc hạt ngắn trong hạt dài." },
  { name: "Bắn tròn / Khác tròn", code: "circle / non-circle", active: true, desc: "Tách hạt có biên dạng tròn hoặc không tròn khỏi nguyên liệu." },
  {
    name: "Bắn dày / mỏng / sọc / khác màu",
    code: "Outline / Line / Diff",
    active: false,
    desc: "Trạng thái: Chưa sử dụng được trên phiên bản phần mềm tiêu chuẩn — không kích hoạt.",
  },
] as const;

export const AI_SVM_6_STEPS = [
  {
    code: "B1",
    title: "Đặt thông số gốc",
    detail: "Vào Chi tiết của độ nhạy Thông minh → đặt Kích cỡ & C.kim theo thực tế (VD khởi điểm tách sâu–lụa điều: Kích cỡ 16, C.kim 100).",
  },
  {
    code: "B2",
    title: "Vào chụp mẫu (Svm Ana)",
    detail: "Nhấn Phân tích thông minh (Svm Ana) hoặc tab Image → Get (đặt Trigger Value phù hợp). Bấm Đóng cấp liệu / Open Feeder cho liệu chảy đều qua khung camera.",
  },
  {
    code: "B3",
    title: "Chụp hình (Cap)",
    detail: "Khi hạt trải đều 1 lớp trên màn hình → nhấn Chụp hình → dừng bộ rung để giữ ảnh nét. Phóng to 1.0X–3.0X, đảm bảo tay khô khi chạm cảm ứng.",
  },
  {
    code: "B4",
    title: "Đánh dấu mẫu (BẮT BUỘC đúng thứ tự)",
    detail: "Chọn Tốt (Good) tô vùng hạt thành phẩm TRƯỚC → sau đó chọn Xấu (Bad) tô vùng lỗi cần bắn (3–5 lần, không tô lem sang nền xanh). Trên bản phần mềm mới bắt buộc bấm Thêm mẫu (Add Sample) sau mỗi ảnh!",
  },
  {
    code: "B5",
    title: "Phân tích & Mô phỏng",
    detail: "Nhấn Chỉnh (AI Identify) / AI-Calc đến khi báo Success (chọn áp dụng cho các cặp cam FM/RM & kênh AI-A/B/C) → nhấn Mô phỏng (Sim) để xem trước điểm máy sẽ bắn.",
  },
  {
    code: "B6",
    title: "Tinh chỉnh & Chạy thử",
    detail: "Nhấn Đánh dấu (Mark) dùng + / - để mở rộng hoặc thu hẹp vùng phân loại (độ nhạy AI) → bấm Thoát, chạy thử thực tế và tinh chỉnh thêm Size/Puri/C.kim.",
  },
] as const;

export const DEEP_LEARNING_LABELS: readonly DeepLearningLabel[] = [
  { code: "DEN", rawTag: "ahei_bigblack", desc: "Hạt đen lớn, sâu nặng", defaultSens: "~40–50" },
  { code: "LUA", rawTag: "pi_skin", desc: "Điều còn vỏ lụa lớn, lụa lưng (ưu tiên Tầng trên)", defaultSens: "~35–40" },
  { code: "LUA KIM", rawTag: "xopi_smallskin", desc: "Vỏ lụa nhỏ, lụa bụng (ưu tiên Tầng trên)", defaultSens: "~35–40" },
  { code: "WS LP", rawTag: "lan_LP", desc: "Hàng bể dọc, bể ngang, mảnh vỡ", defaultSens: "~10" },
  { code: "DAU / TEO", rawTag: "you_oil / zhou_atrophy", desc: "Hạt dầu, hạt teo, sâu ẩn (Tầng dưới)", defaultSens: "~35–40" },
  { code: "SK / Color", rawTag: "Sọ khỉ / Nám vàng", desc: "Sọ khỉ, nám vàng + Giới hạn dưới (~10–20)", defaultSens: "~35–40" },
];

export const OPTICS_5_STEPS = [
  "Vào Cài đặt thông số → Đồng ý → Sóng nền. Chỉnh đèn chiếu sáng sao cho sóng Đỏ (khi hệ số = 1) nằm trong khoảng 64–192 và trùng đường tham chiếu (64, 96, 128, 160 hoặc 192). Nếu chỉnh đèn không đổi → kiểm tra lens camera.",
  "Nhập Giá trị tham chiếu Đỏ / Xanh lá / Xanh dương tương ứng mức vừa chỉnh (VD: 128 / 128 / 128).",
  "Click bỏ chọn ô Sóng đầu → đặt Đỏ / Xanh lá / Xanh dương về 1 / 1 / 1.",
  "Lấy sóng cao nhất làm chuẩn (thường là Đỏ hoặc Xanh lá), tăng 2 sóng còn lại sao cho 3 sóng trùng nhau.",
  "Nhấn Đồng ý → Tick chọn lại Sóng đầu → Nhấn Sửa đổi → chọn OK → Bỏ chọn Sóng đầu. Làm lần lượt từng camera và chụp thử tấm kẻ sọc kiểm tra độ nét!",
] as const;

export const FLOW_1_LAYER_8_PASSES: readonly PassFlowItem[] = [
  { num: "(1)", title: "Bắn Trắng 1", tag: "Chính", pp: "Đen, Sâu, Vàng, Lụa (bắn hết lỗi, lẫn 20–30% trắng)", tp: "Hàng Trắng nước 1 (sót lụa kim, nám nhạt)" },
  { num: "(2)", title: "Bắn Size", tag: "Phân cỡ", pp: "Size 450, LP, SP, WS — Bắn Nhỏ hoặc Lớn (lẫn ~10%)", tp: "Size 320 / 240 chuẩn xuất khẩu" },
  { num: "(3)", title: "Bắn Phế", tag: "Từ PP (1)", pp: "Đen, Sâu, Vàng, Lụa đậm (< 10% trắng)", tp: "Vỏ, Phế, Vàng đậm (Bỏ)" },
  { num: "(4)", title: "Bắn Ngược", tag: "Thu hồi", pp: "Trắng, Sâu, Lụa → đem bắn lại Bắn Trắng 1", tp: "Phế đậm thải bỏ" },
  { num: "(5)", title: "Bắn Lụa", tag: "Giảm tái tay", pp: "Lụa (lẫn 3–5% sâu, trắng)", tp: "Lụa kim, Sâu, Trắng" },
  { num: "(6)", title: "Bắn Trắng 2", tag: "Làm sạch", pp: "Lụa kim, Sâu (~5% trắng)", tp: "Hàng Trắng nước 2 (10–15% lụa kim, 5% nám nhạt)" },
  { num: "(7)", title: "Bắn Lụa Kim", tag: "Tinh lọc", pp: "Lụa kim (~5% sâu, trắng)", tp: "Trắng, Sâu, Lụa kim → chuyển sang Bắn Sâu" },
  { num: "(8)", title: "Bắn Sâu", tag: "Tinh lọc", pp: "Sâu tái (10–12% lụa kim)", tp: "Hàng Trắng nước 3 (Tái, trộn vào Hàng nước 1)" },
];

export const FLOW_2_LAYER_8_PASSES: readonly PassFlowItem[] = [
  { num: "(1)", title: "Bắn Trắng 1", tag: "Nước chính", pp: "P1: Đen, Sâu, Vàng, Lụa đậm (~10% trắng) • P2: Lụa, Sâu, Vàng (20–30% trắng)", tp: "Trắng nước 1 (sót lụa kim, nám nhạt)" },
  { num: "(2)", title: "Bắn Trắng 2", tag: "Tách lụa", pp: "P1: Lụa (3–5% sâu, trắng) • P2: Lụa kim (< 10% sâu)", tp: "Trắng, Sâu (< 15% lụa kim)" },
  { num: "(3)", title: "Bắn Sâu Sâu", tag: "Tách sâu", pp: "P1: Sâu (~15% lụa) • P2: Sâu (~15% lụa)", tp: "Lụa kim (< 5% sâu)" },
  { num: "(4)", title: "Bắn Sâu Lụa", tag: "Thu hồi trắng", pp: "P1: Sâu (< 10% lụa) • P2: Lụa (~5% sâu)", tp: "Trắng (trộn vào hàng Trắng nước 1)" },
  { num: "(5)", title: "Bắn Size", tag: "Nền Xanh lam", pp: "P1: Size 450, LP, SP, WS (Bắn nhỏ, ~5% lớn) • P2: Size 320/240 lỡ", tp: "Size 240 / 320 chuẩn" },
  { num: "(6)", title: "Bắn Ngược", tag: "Xử lý phế", pp: "P1: Trắng, Sâu, Lụa (bắn màu sáng) • P2: Vàng, Dầu", tp: "Vỏ, Phế, Vàng đậm (Bỏ)" },
  { num: "(7)*", title: "Bắn Sâu Lụa *", tag: "Xử lý tồn", pp: "P1: Phế, Vàng (~5% trắng) • P2: Lụa, Sâu (~15% sâu)", tp: "Trắng, Sâu (tách sâu hoặc trộn Bắn Trắng 1)" },
  { num: "(8)*", title: "Bắn Sâu Sâu *", tag: "Xử lý tồn", pp: "P1: Sâu (~3% trắng) • P2: Sâu (~10% trắng)", tp: "Trắng (độ sạch gần bằng Trắng 1)" },
];

export const PASS_THROUGHPUT_BENCHMARKS = [
  { name: "Bắn Trắng 1", rate: "600–750 kg/h/máng", note: "~2–3 tấn/h (máy 4 máng)" },
  { name: "Bắn Trắng 2", rate: "600–750 kg/h/máng", note: "~2–3 tấn/h (máy 4 máng)" },
  { name: "Bắn Phân Size", rate: "600–750 kg/h/máng", note: "Lẫn tham chiếu ~10%" },
  { name: "Nước phụ (Sâu/Lụa/Phế)", rate: "500–650 kg/h/máng", note: "~2–2,5 tấn/h (máy 4 máng)" },
] as const;

export const AFI_BROKEN_SIEVE_SIZES = [
  { code: "B", label: "Bể đôi", mm: "9,0 mm" },
  { code: "WS", label: "Vỡ dọc", mm: "7,5 mm" },
  { code: "LP", label: "Mảnh lớn", mm: "6,0 mm" },
  { code: "SP", label: "Mảnh nhỏ", mm: "4,0 mm" },
  { code: "BB", label: "Tấm nhỏ", mm: "2,5 mm" },
] as const;

export const PRESTART_7_CHECKLIST = [
  {
    title: "Nguồn điện 220 V / 50 Hz qua Ổn áp & Tiếp địa",
    desc: "Đo điện áp đạt chuẩn (140–250 V), xác nhận dây tiếp địa độc lập (< 4 Ω) chắc chắn tránh giật điện và hư bo mạch.",
  },
  {
    title: "Khởi động Máy sấy khí → Máy nén khí (0,6–0,8 MPa)",
    desc: "Mở van hơi, xả sạch nước và dầu đọng tại 3 cốc lọc khí nén (nước/dầu là nguyên nhân chính gây cháy súng hơi).",
  },
  {
    title: "Áp suất vận hành tại van điều áp (0,25–0,4 MPa)",
    desc: "Đảm bảo áp nguồn vào máy > 0,4 MPa (thấp hơn cảm biến sẽ ngắt bộ rung và đèn tháp báo đỏ).",
  },
  {
    title: "Vệ sinh mặt trong & mặt ngoài kính buồng quang học",
    desc: "Lau sạch bụi lụa, dầu điều trên kính, tấm nền và bề mặt máng trượt (RC/NY) hoặc băng tải (LM/LQ/BS/BF).",
  },
  {
    title: "Kiểm tra độ hở le cấp liệu & vách chia TP/PP",
    desc: "Chỉnh 2 ốc đen le cấp liệu đủ để hạt trải thành 1 lớp mỏng không chồng; kiểm tra vị trí vách ngăn thành phẩm/phế.",
  },
  {
    title: "Mở máy làm nóng 5–10 phút & kiểm tra Lau kính / Van hơi",
    desc: "Vào Lau kính → Mở van kiểm tra hơi; chạy thử cần gạt lau kính không bị kẹt hành trình.",
  },
  {
    title: "Kiểm tra tốc độ băng tải / biến tần & đường rơi hạt",
    desc: "Dòng hạt phải đi đúng tâm điểm nhìn camera và KHÔNG va đập vào miệng thanh súng hơi.",
  },
] as const;

export const FIELD_6_TROUBLES: readonly FieldTroubleItem[] = [
  {
    id: "t1",
    title: "1. Lỗi Bộ rung (Không hoạt động hoặc rung yếu)",
    badge: "Cấp liệu",
    causes: [
      "Chưa tick chọn bật bộ rung trong mục Cài đặt cấp liệu (Cđ c. liệu) hoặc đặt tốc độ = 0.",
      "Cảm biến áp suất hơi đang ngắt do áp nguồn < 0,4 MPa.",
      "Đứt cầu chì mạch bộ rung, lỏng dây kết nối hoặc nứt lá nhíp / sai khe hở lõi từ cơ khí.",
    ],
    fixes: [
      "Kiểm tra màn hình không báo thiếu hơi, vào Cđ c. liệu tick chọn lại bộ rung 1, 2... và tăng mức 70–85.",
      "Kiểm tra cầu chì & bo rung trong tủ điện; tắt nguồn đo điện trở cuộn dây, kiểm tra khe hở lõi thép và ốc định vị dưới bộ rung (nhất là máy RC mới lắp).",
    ],
  },
  {
    id: "t2",
    title: "2. Lỗi Hệ thống Lau kính (Không chạy / Không hết chu kỳ)",
    badge: "Quang học",
    causes: [
      "Thanh cao su gạt bị rít dầu điều hoặc kẹt cơ khí thanh dẫn hướng.",
      "Lỗi van solenoid điều khiển khí nén gạt bụi hoặc xi-lanh khí bị xì hơi.",
      "Lệch nam châm cảm biến hành trình hoặc hỏng relay K4 trong tủ điện.",
    ],
    fixes: [
      "Vào mục Lau kính → bấm đặt thủ công kiểm tra hành trình; vệ sinh ray trượt và thay lưỡi cao su nếu mòn.",
      "Kiểm tra van điện từ lau kính, vị trí cảm biến từ ở 2 đầu xi-lanh và kiểm tra tiếp điểm relay K4.",
    ],
  },
  {
    id: "t3",
    title: "3. Lỗi Băng tải (Lệch băng, rách băng, bể bạc đạn)",
    badge: "Cơ khí (LM/LQ/BS/BF)",
    causes: [
      "Lệch trục tăng đơ hai bên gây cạ mép rách băng tải PU.",
      "Bụi điều kẹt lâu ngày gây bể bạc đạn con lăn hoặc hư dây curoa truyền động.",
      "Biến tần báo lỗi quá tải / sai tần số dẫn tới dòng hạt va vào miệng súng.",
    ],
    fixes: [
      "Dừng máy kiểm tra bạc đạn, mối nối băng và dây curoa; cân chỉnh ốc tăng đơ 2 bên đều nhau khi chạy không tải.",
      "Quan sát dòng liệu tại cửa sổ kiểm tra: nếu hạt va vào miệng súng, tăng nhẹ tần số biến tần để quỹ đạo rơi ra đúng tâm nhìn camera.",
    ],
  },
  {
    id: "t4",
    title: "4. Lỗi Đỏ đèn (Đèn LED báo đỏ liên tục / Bắn loạn)",
    badge: "Cảnh báo LED",
    causes: [
      "Kính buồng quang học hoặc bảng nền bám dày bụi lụa/dầu điều.",
      "Hỏng thanh đèn LED chiếu liệu, đèn nền hoặc mất nguồn 24 VDC cấp cho đèn.",
      "Chọn sai màu bảng nền trong Cđ nền (VD: nền thực tế Xanh lam nhưng phần mềm chọn Trắng) hoặc sai Tỷ lệ màu / Sóng nền.",
    ],
    fixes: [
      "Lau sạch kính trong/ngoài và bảng nền; kiểm tra quạt hút bụi có hoạt động không.",
      "Kiểm tra Cđ nền chọn đúng A (Xanh lam) hoặc B (Trắng), xem lại Sóng nền xem sóng Đỏ có nằm ngoài vùng 64–192 hay bị sọc bất thường không.",
    ],
  },
  {
    id: "t5",
    title: "5. Lỗi Súng hơi (Mất cả dàn hoặc chết 1 vài lỗ súng)",
    badge: "Khí nén / Mạch súng",
    causes: [
      "Mất toàn bộ súng: thiếu áp suất khí nén (< 0,4 MPa), mất nguồn cấp +24V/+48V, cháy cầu chì bảo vệ súng hoặc lỏng cáp tín hiệu.",
      "Chết 1 hoặc vài lỗ súng: nghẹt bụi/dầu điều trong miệng phun, kẹt lõi van, cháy cuộn dây súng (chuẩn ~13 Ω hoặc 18 Ω) hoặc chết MOSFET trên mạch súng (JZDCF64QDB-01A).",
    ],
    fixes: [
      "Dùng chức năng Test van trên HMI + quan sát thanh 64 đèn LED mặt máy để khoanh vùng đúng số thứ tự lỗ súng lỗi.",
      "Xả nước cốc lọc khí, thổi sạch đầu phun, đo điện trở cuộn dây van (~13 Ω / 18 Ω); nếu chết theo cụm nhiều lỗ liên tiếp, hoán đổi cáp kênh để kiểm tra mạch súng.",
    ],
  },
  {
    id: "t6",
    title: "6. Lỗi Bắn không đạt (Sót lỗi nhiều hoặc Phế lẫn nhiều trắng)",
    badge: "Hiệu chỉnh",
    causes: [
      "Cấp liệu quá dày khiến hạt chồng lên nhau che khuất mặt lỗi.",
      "Độ trễ mới / Giữ mới lệch nhịp (bắn hụt hạt lỗi hoặc thổi trúng hạt trắng đi sau).",
      "Chỉnh Độ nhạy quá cao hoặc C.kim quá nhỏ khiến máy bắn cả hạt trắng có vết nhẹ; hoặc kính dơ làm suy giảm độ tương phản.",
    ],
    fixes: [
      "Giảm tốc độ cấp liệu + chỉnh độ hở le cho hạt chảy thành 1 lớp mỏng đều.",
      "Dò lại Độ trễ mới và Giữ mới theo đúng 4 bước; nếu sót lụa kim → giảm C.kim & tăng nhẹ độ nhạy; nếu phế lẫn nhiều trắng → giảm độ nhạy, tăng C.kim hoặc giảm Giữ mới, cân bằng LED cam trước–cam sau.",
    ],
  },
];
