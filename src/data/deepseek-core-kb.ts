/**
 * Bộ tri thức lõi cho DeepSeek Agent — chạy 100% offline trong RAG nội bộ (`@/lib/local-rag`).
 * Nguồn: tệp đặc tả do chủ dự án cung cấp ngày 29/11/2026 (nhãn nguồn ghi ở `sourceLabel`).
 * Đã đối chiếu với dữ liệu sẵn có (xem docs/DATA_REGISTER.md §9):
 *  - Áp khí 0,6–0,8 / 0,25–0,4 MPa, ngưỡng 0,4 MPa: trùng `calibration-handbook.ts`.
 *  - Công suất máy nén RC1–RC12: trùng `lib/infrastructure-calc.ts`.
 *  - Sóng nền 64–192, DIP #8 = ON bo TDB64-02A, mã lỗi Err02–Err14: trùng `hmi-profiles.ts` / `diagnostics.ts`.
 *  - Chưa có trong dữ liệu chuẩn ⇒ gắn VERIFY_TAG: sơ đồ nguồn PS01–PS07 / relay K1–K2, máy nén ~22 kW cho LQ4 / LM4.
 *  - Canh biên BF 512 / 513: ý nghĩa vị trí với BF vẫn là PENDING (giữ nguyên như `hmi-profiles.ts`).
 */
import type { LocalKbDocument } from "@/types/contracts";
import { PENDING, VERIFY_TAG } from "./status";

export const CORE_HOPPHAT_KB: readonly LocalKbDocument[] = [
  {
    id: "kb-optical-red-wave",
    title: "Chuẩn sóng đỏ & điều chỉnh đèn chiếu liệu (RC / BS / BF / NY3)",
    modelCode: "NY3, RC, BS, BF",
    subsystem: "optical",
    sourceLabel: "Tài liệu đào tạo Hợp Phát",
    content:
      "Giá trị sóng đỏ tiêu chuẩn phải nằm trong khoảng 64 đến 192. " +
      "Camera số lẻ là buồng quang học mặt trước -> chỉnh Đèn chiếu liệu 1 & 2 Mặt trước. " +
      "Camera số chẵn là buồng quang học mặt sau -> chỉnh Đèn chiếu liệu 1 & 2 Mặt sau. " +
      "Bảng nền phía trước làm tham chiếu cho camera phía sau và ngược lại.",
  },
  {
    id: "kb-optical-border-cal",
    title: "Canh biên phần mềm trên dòng RC, BS và BF",
    modelCode: "RC, BS, BF",
    subsystem: "optical",
    sourceLabel: "Tài liệu đào tạo Hợp Phát",
    content:
      "Dòng RC: lắp 2 móc dụng cụ canh biên vào miệng phun đầu và cuối trên thanh phun hơi, phần inox nằm dọc máng. " +
      "Trên phần mềm dòng RC & BS: chỉnh Điểm đầu và Điểm cuối để 2 đường biên trùng với 2 đỉnh nhọn dạng sóng. " +
      "Dòng BF: giá trị Điểm cuối L cố định 512 và Điểm đầu R cố định 513; bắt buộc đường biên giữa trùng dạng sóng ở giữa. " +
      `${VERIFY_TAG} Ý nghĩa vị trí 512 / 513 với BF: ${PENDING}.`,
  },
  {
    id: "kb-power-map",
    title: "Sơ đồ nguồn DC & cầu chì/relay máy tách màu AMD - Hợp Phát",
    modelCode: "RC, BS, BF, NY3",
    subsystem: "electrical",
    sourceLabel: "Sơ đồ điện Hợp Phát",
    content:
      "CB tổng: dòng băng tải dùng 1 CB tổng 20A hoặc 32A; dòng máng dùng 1 CB tổng 32A + 1 CB gia nhiệt máng 20A. " +
      "Hệ nguồn DC: PS01-15VDC cấp Camera, Lens, LED hiển thị; PS02-24VDC cấp mạch điều khiển/súng; " +
      "PS03-12VDC cấp PC, Hub LAN, Hub USB; PS06-48VDC cấp mạch LED trước; PS07-48VDC cấp mạch LED sau. " +
      "Relay K1 điều khiển bộ rung (KM3, Fuse 4); Relay K2 điều khiển súng hơi (KM2, Fuse 2 bảo vệ súng hơi). " +
      `${VERIFY_TAG} Đối chiếu sơ đồ điện đúng model trên máy trước khi đo / thay thế.`,
  },
  {
    id: "kb-rear-camera-dip",
    title: "Cấu hình DIP Switch camera sau TDB64-02A",
    modelCode: "TDB64-02A",
    subsystem: "optical",
    sourceLabel: "Ghi chú kỹ thuật hiện trường",
    content:
      "Bo camera sau mã TDB64-02A yêu cầu gạt DIP Switch #8 = ON để nhận đúng địa chỉ kênh camera sau. " +
      `Trạng thái DIP #8 cho camera mặt trước: ${PENDING}.`,
  },
  {
    id: "kb-air-compressor-spec",
    title: "Tiêu chuẩn khí nén & hạ tầng lắp đặt máy tách màu điều",
    modelCode: "LQ4, LMS4, LM4, RC1-RC12",
    subsystem: "pneumatic",
    sourceLabel: "Cẩm nang lắp đặt Hợp Phát",
    content:
      "Áp suất nguồn khí nén: 0,6–0,8 MPa (không dầu, không nước, xả nước lọc định kỳ). " +
      "Áp suất đầu vào tối thiểu 0,4 MPa; áp suất làm việc 0,25–0,4 MPa. " +
      "Công suất máy nén tối thiểu: RC1 10 HP, RC2 15 HP, RC3 20 HP, RC5 30 HP, RC7 40 HP, RC10 50 HP, RC12 60 HP. " +
      `LQ4 và LM4 (4 máng, 256 súng) yêu cầu máy nén ~22 kW (30 HP) — ${VERIFY_TAG} chưa có trong danh mục máy của app.`,
  },
  {
    id: "kb-inovance-vfd",
    title: "Tra cứu nhanh mã lỗi biến tần Inovance (Err02 - Err14)",
    modelCode: "Inovance VFD",
    subsystem: "vfd",
    sourceLabel: "Sổ tay kỹ thuật Hợp Phát (tham chiếu manual Inovance dòng MD)",
    content:
      "Err02: Quá dòng khi tăng tốc (kiểm tra kẹt cơ khí băng tải, tăng thời gian tăng tốc, đo cách điện motor). " +
      "Err03: Quá dòng khi giảm tốc. Err04: Quá dòng khi chạy ổn định. " +
      "Err05/06/07: Quá áp DC bus khi tăng/giảm/ổn định (kiểm tra điện áp lưới và điện trở xả). " +
      "Err09: Thấp áp DC bus (kiểm tra mất pha đầu vào, CB, ổn áp). " +
      "Err10: Quá tải biến tần. Err11: Quá tải motor. Err12: Mất pha đầu vào. Err13: Mất pha đầu ra. Err14: Quá nhiệt IGBT (kiểm tra quạt làm mát và bụi điều). " +
      `Err08 không thống nhất giữa các dòng MD: ${PENDING}.`,
  },
];
