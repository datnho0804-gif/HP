import type { HmiControl, HmiProfile, HmiSystem } from "@/types/contracts";
import { PENDING } from "./status";

/**
 * CÂY MENU 2 HỆ HMI — nhãn `label` giữ NGUYÊN VĂN trên màn hình máy.
 * Dải/giá trị chưa có nguồn ⇒ không có `range`/`default`, status "pending", note PENDING.
 */

// ---------------------------------------------------------------------------
// WINDOWS — RC / BS / BF đời cũ
// ---------------------------------------------------------------------------

const WINDOWS_CONTROLS: HmiControl[] = [
  {
    id: "cai-dat-thong-so",
    label: "Cài đặt thông số",
    kind: "menu",
    status: "verified",
    children: [
      {
        id: "che-do-ban",
        label: "Chế độ bắn",
        kind: "enum",
        options: [],
        status: "pending",
        note: `Danh sách chế độ bắn: ${PENDING}`,
      },
      {
        id: "kich-co",
        label: "Kích cỡ",
        kind: "number",
        default: 16,
        integer: true,
        status: "verified",
        note: "Giá trị chuẩn: Kích cỡ: 16",
      },
      {
        id: "c-kim",
        label: "C.kim",
        kind: "number",
        status: "pending",
        note: `Ý nghĩa & dải giá trị: ${PENDING}`,
      },
      {
        id: "do-tre-moi",
        label: "Độ trễ mới",
        kind: "number",
        status: "pending",
        note: `Dải & đơn vị: ${PENDING}`,
      },
      {
        id: "mo-moi",
        label: "Mở mới",
        kind: "number",
        status: "pending",
        note: `Dải & đơn vị: ${PENDING}`,
      },
      {
        id: "giu-moi",
        label: "Giữ mới",
        kind: "number",
        status: "pending",
        note: `Dải & đơn vị: ${PENDING}`,
      },
    ],
  },
  {
    id: "phan-tich-thong-minh",
    label: "Phân tích thông minh",
    kind: "action",
    status: "verified",
  },
  {
    id: "cd-bo-nho",
    label: "Cđ bộ nhớ",
    kind: "number",
    range: { min: 1, max: 40 },
    rangeLevel: "error",
    integer: true,
    status: "verified",
    note: "40 ô nhớ công thức (recipe).",
  },
  {
    id: "song-nen",
    label: "Sóng nền",
    kind: "number",
    range: { min: 64, max: 192 },
    rangeLevel: "warning",
    integer: true,
    status: "verified",
  },
  {
    id: "canh-bien",
    label: "Canh biên",
    kind: "menu",
    status: "verified",
    note: "RC/BS: 25–35 / 989–999. BF: 512/513 (ý nghĩa vị trí với BF: " + PENDING + ").",
    children: [
      {
        id: "canh-bien-dau",
        label: "Canh biên (đầu)",
        kind: "number",
        range: { min: 25, max: 35 },
        rangeLevel: "warning",
        integer: true,
        references: [{ value: 512, label: "BF" }],
        status: "verified",
      },
      {
        id: "canh-bien-cuoi",
        label: "Canh biên (cuối)",
        kind: "number",
        range: { min: 989, max: 999 },
        rangeLevel: "warning",
        integer: true,
        references: [{ value: 513, label: "BF" }],
        status: "verified",
      },
    ],
  },
  {
    id: "htro-tu-xa",
    label: "Htrợ từ xa",
    kind: "action",
    status: "verified",
    note: "VNC — đọc 4 số cuối mã hiển thị cho kỹ sư hỗ trợ.",
  },
];

// ---------------------------------------------------------------------------
// LINUX — AMD NY3 đời mới
// ---------------------------------------------------------------------------

const LINUX_CONTROLS: HmiControl[] = [
  {
    id: "van-hanh",
    label: "Vận hành/Tắt",
    kind: "toggle",
    status: "verified",
  },
  {
    id: "do-nhay",
    label: "Độ nhạy",
    kind: "menu",
    status: "verified",
    children: [
      {
        id: "chinh-truoc-sau",
        label: "Chính trước/sau",
        kind: "enum",
        options: [
          { value: "truoc", label: "Chính trước" },
          { value: "sau", label: "Chính sau" },
        ],
        status: "verified",
        note: "Camera mặt sau (bo TDB64-02A): DIP Switch #8 = ON — xem chẩn đoán phần cứng.",
      },
      {
        id: "toi-sang",
        label: "Tối / Sáng",
        kind: "enum",
        options: [
          { value: "toi", label: "Tối" },
          { value: "sang", label: "Sáng", note: "Bắn ngược" },
        ],
        status: "verified",
      },
      {
        id: "kich-thuoc",
        label: "Kích thước",
        kind: "number",
        default: 16,
        integer: true,
        status: "verified",
        note: "Giá trị chuẩn: Kích thước: 16",
      },
      {
        id: "diem",
        label: "Điểm",
        kind: "number",
        integer: true,
        references: [
          { value: 100, label: "≈ hạt tiêu" },
          { value: 240, label: "≈ hạt điều" },
        ],
        status: "verified",
        note: `Mốc tham chiếu: 100 ≈ hạt tiêu, 240 ≈ hạt điều. Dải min/max: ${PENDING}`,
      },
      {
        id: "cat-canh",
        label: "Cắt cạnh",
        kind: "number",
        status: "pending",
        note: `Dải giá trị: ${PENDING}`,
      },
    ],
  },
  {
    id: "toc-do",
    label: "Tốc độ",
    kind: "enum",
    options: [
      { value: "theo-so-lan", label: "Theo số lần" },
      { value: "doc-lap", label: "Độc lập" },
    ],
    status: "verified",
  },
  {
    id: "thoi-bui",
    label: "Thổi bụi",
    kind: "menu",
    status: "verified",
    children: [
      {
        id: "chu-ky-thoi",
        label: "Chu kỳ thổi",
        kind: "number",
        default: 15,
        unit: "s",
        status: "verified",
        note: "Giá trị chuẩn: 15 s",
      },
      {
        id: "thoi-gian-cach",
        label: "Thời gian cách",
        kind: "number",
        default: 8,
        unit: "phút",
        status: "verified",
        note: "Giá trị chuẩn: 8 phút",
      },
      { id: "thoi-1-lan", label: "1 lần", kind: "action", status: "verified" },
      { id: "lau-eject-on", label: "Lau Eject On", kind: "toggle", status: "verified" },
      { id: "thoi-thu-cong", label: "Thổi thủ công", kind: "action", status: "verified" },
    ],
  },
  {
    id: "sung-hoi",
    label: "Súng hơi",
    kind: "menu",
    status: "verified",
    children: [
      {
        id: "kiem-tra-van-khi-don",
        label: "Kiểm tra van khí đơn",
        kind: "action",
        status: "verified",
        note: "Chọn số van 1…N (NY3: 192).",
      },
      {
        id: "kiem-tra-nhanh",
        label: "Kiểm tra nhanh",
        kind: "action",
        status: "verified",
        note: "Chạy lần lượt van 1 → 192 (NY3).",
      },
      {
        id: "thoi-gian-tre",
        label: "Thời gian trễ",
        kind: "number",
        status: "pending",
        note: `Dải & đơn vị: ${PENDING}`,
      },
      {
        id: "tg-thoi",
        label: "TG thổi",
        kind: "number",
        status: "pending",
        note: `Dải & đơn vị: ${PENDING}`,
      },
      {
        id: "nang",
        label: "Nặng",
        kind: "text",
        status: "pending",
        note: `Kiểu giá trị & ý nghĩa: ${PENDING}`,
      },
      {
        id: "lay-nhiem",
        label: "Lây nhiễm",
        kind: "number",
        range: { min: 0, max: 16 },
        rangeLevel: "error",
        integer: true,
        status: "verified",
      },
      {
        id: "mau-chon-hinh",
        label: "Màu / Chọn hình",
        kind: "enum",
        options: [
          { value: "mau", label: "Màu" },
          { value: "chon-hinh", label: "Chọn hình" },
        ],
        status: "verified",
      },
    ],
  },
  {
    id: "cau-hinh",
    label: "Cấu hình",
    kind: "list",
    status: "verified",
    note: 'Danh sách cấu hình đặt tên + nút "Add Model".',
  },
  {
    id: "info",
    label: "i",
    kind: "menu",
    status: "verified",
    children: [
      {
        id: "trang-thai",
        label: "Trạng thái",
        kind: "info",
        status: "verified",
        note: `Hiển thị Khí áp. Ngưỡng khí áp vận hành: ${PENDING}`,
      },
      {
        id: "tt-phien-ban",
        label: "TT phiên bản",
        kind: "info",
        status: "verified",
        note: "Dấu ✓ cho từng bo mạch — ghi vào Passport (boardVersions).",
      },
      { id: "cai-canh-bao", label: "Cài cảnh báo", kind: "menu", status: "pending", note: `Danh mục cảnh báo: ${PENDING}` },
      {
        id: "dk-tu-xa",
        label: "ĐK từ xa",
        kind: "info",
        status: "verified",
        note: "IP mặc định 192.168.1.100, mật khẩu 0000.",
      },
    ],
  },
];

export const HMI_PROFILES: Record<HmiSystem, HmiProfile> = {
  windows: {
    system: "windows",
    title: "HMI Windows (RC / BS / BF đời cũ)",
    appliesTo: "RC1–RC12, máy BS/BF (mã HMI BS300DY-FX … BF1200CJ-2FX)",
    controls: WINDOWS_CONTROLS,
    wizard: {
      status: "verified",
      note: 'Wizard 2 bước; lệnh "xuất luôn" bỏ qua Bước 1.',
      steps: [
        {
          index: 1,
          id: "cai-dat-thong-so",
          title: "Bước 1 — Cài đặt thông số",
          description: "Chế độ bắn, Kích cỡ: 16, C.kim, Độ trễ mới / Mở mới / Giữ mới.",
          controlIds: ["che-do-ban", "kich-co", "c-kim", "do-tre-moi", "mo-moi", "giu-moi"],
        },
        {
          index: 2,
          id: "phan-tich-xuat",
          title: "Bước 2 — Phân tích thông minh & xuất",
          description: "Phân tích thông minh, kiểm Sóng nền (64–192), Canh biên, lưu vào Cđ bộ nhớ (1–40).",
          controlIds: ["phan-tich-thong-minh", "song-nen", "canh-bien-dau", "canh-bien-cuoi", "cd-bo-nho"],
        },
      ],
      skipCommands: [
        {
          phrase: "xuất luôn",
          fromStep: 1,
          toStep: 2,
          note: "Bỏ qua Bước 1 — giữ nguyên thông số đang cài, vào thẳng Bước 2.",
        },
      ],
    },
    memory: { kind: "slots", label: "Cđ bộ nhớ", count: 40 },
    remote: {
      kind: "vnc",
      buttonLabel: "Htrợ từ xa",
      codeDigits: 4,
      note: "Bấm Htrợ từ xa (VNC), đọc 4 số cuối cho kỹ sư hỗ trợ.",
    },
  },
  linux: {
    system: "linux",
    title: "HMI Linux (AMD NY3 đời mới)",
    appliesTo: "NY3",
    controls: LINUX_CONTROLS,
    wizard: {
      status: "pending",
      note: `Luồng đề xuất theo thứ tự menu HMI. Quy trình chuẩn Linux: ${PENDING}`,
      steps: [
        {
          index: 1,
          id: "do-nhay",
          title: "Bước 1 — Độ nhạy",
          description: "Chính trước/sau, Tối / Sáng (Sáng = bắn ngược), Kích thước: 16, Điểm, Cắt cạnh.",
          controlIds: ["chinh-truoc-sau", "toi-sang", "kich-thuoc", "diem", "cat-canh"],
        },
        {
          index: 2,
          id: "toc-do-sung-hoi",
          title: "Bước 2 — Tốc độ & Súng hơi",
          description: "Tốc độ (Theo số lần / Độc lập), Thời gian trễ, TG thổi, Nặng, Lây nhiễm 0–16, Màu / Chọn hình.",
          controlIds: ["toc-do", "thoi-gian-tre", "tg-thoi", "nang", "lay-nhiem", "mau-chon-hinh"],
        },
        {
          index: 3,
          id: "thoi-bui",
          title: "Bước 3 — Thổi bụi",
          description: "Chu kỳ thổi 15 s, Thời gian cách 8 phút, Lau Eject On.",
          controlIds: ["chu-ky-thoi", "thoi-gian-cach", "lau-eject-on"],
        },
        {
          index: 4,
          id: "cau-hinh",
          title: "Bước 4 — Lưu Cấu hình",
          description: 'Đặt tên cấu hình trong danh sách "Cấu hình" (Add Model).',
          controlIds: ["cau-hinh"],
        },
      ],
      skipCommands: [],
    },
    memory: { kind: "named-list", label: "Cấu hình", addLabel: "Add Model" },
    remote: {
      kind: "lan",
      menuLabel: "ĐK từ xa",
      defaultIp: "192.168.1.100",
      defaultPassword: "0000",
      note: "Icon i → ĐK từ xa.",
    },
  },
};
