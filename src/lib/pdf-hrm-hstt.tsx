import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import officialForms from "@/data/hpt-official-forms.json";
import {
  docSoTienTiengViet,
  evaluateHsttForm,
  formatDateVn,
  formatVnd,
} from "@/lib/hpt-hrm-hstt";
import type { HptHsttFormId, HptOfficialFormRecord } from "@/types/contracts";

let registeredHrmFontBase: string | null = null;

export function ensureHptVietnameseFont(fontBaseDir?: string): void {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const resolvedBase = (fontBaseDir ?? `${origin}${basePath}/fonts`).replace(/\/+$/, "");
  if (registeredHrmFontBase === resolvedBase) return;
  Font.register({
    family: "DejaVuVN",
    fonts: [
      { src: `${resolvedBase}/DejaVuSans.ttf`, fontWeight: "normal" },
      { src: `${resolvedBase}/DejaVuSans-Bold.ttf`, fontWeight: "bold" },
    ],
  });
  registeredHrmFontBase = resolvedBase;
}

function getLogoSrc(): string | null {
  if (typeof window === "undefined") return null;
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${basePath}/images/hopphat-logo.png`;
}

function isRenderableImageSrc(src: string | null | undefined): src is string {
  if (!src) return false;
  const trimmed = src.trim();
  return (
    trimmed.startsWith("data:image/") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("/")
  );
}

function splitVnDateParts(dateStr: string): { day: string; month: string; year: string } {
  const vn = formatDateVn(dateStr);
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(vn);
  if (m) return { day: m[1]!, month: m[2]!, year: m[3]! };
  const now = new Date();
  return {
    day: String(now.getDate()).padStart(2, "0"),
    month: String(now.getMonth() + 1).padStart(2, "0"),
    year: String(now.getFullYear()),
  };
}

const s = StyleSheet.create({
  page: {
    fontFamily: "DejaVuVN",
    fontSize: 8.2,
    paddingTop: 16,
    paddingBottom: 14,
    paddingHorizontal: 24,
    color: "#111827",
    lineHeight: 1.25,
  },
  // Header 3-column for Phụ lục 01-05
  corpHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 5,
  },
  corpLeft: {
    flexDirection: "row",
    alignItems: "flex-start",
    width: "67%",
  },
  logoImg: {
    width: 68,
    height: 34,
    objectFit: "contain",
    marginRight: 8,
  },
  corpInfo: {
    flex: 1,
  },
  corpName: {
    fontSize: 9.2,
    fontWeight: "bold",
    color: "#0f172a",
  },
  corpMeta: {
    fontSize: 7.3,
    color: "#334155",
    marginTop: 1,
  },
  voucherBoxWrap: {
    width: "31%",
    alignItems: "flex-end",
  },
  voucherLabel: {
    fontSize: 7.3,
    color: "#334155",
    marginBottom: 2,
    alignSelf: "flex-start",
  },
  voucherBox: {
    width: "100%",
    borderWidth: 1,
    borderColor: "#334155",
    paddingVertical: 3.5,
    paddingHorizontal: 5,
    textAlign: "center",
    fontSize: 7.8,
    fontWeight: "bold",
  },
  docTitle: {
    fontSize: 12,
    fontWeight: "bold",
    textAlign: "center",
    marginTop: 2,
    marginBottom: 3,
    color: "#0f172a",
  },
  docSubTitle: {
    fontSize: 8.8,
    textAlign: "center",
    marginBottom: 6,
    color: "#334155",
  },
  dateRightRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    marginBottom: 4,
  },
  dateLabel: {
    fontSize: 7.6,
    marginRight: 6,
    color: "#334155",
  },
  dateBox: {
    borderWidth: 0.7,
    borderColor: "#64748b",
    paddingVertical: 1.5,
    paddingHorizontal: 8,
    minWidth: 92,
    textAlign: "center",
    fontSize: 7.8,
  },
  // Metadata rows (boxed inputs like official HPT form)
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 2.5,
  },
  metaLbl: {
    fontSize: 7.6,
    fontWeight: "bold",
    color: "#1e293b",
    width: 92,
  },
  metaLblSm: {
    fontSize: 7.6,
    fontWeight: "bold",
    color: "#1e293b",
    width: 62,
    marginLeft: 7,
  },
  metaValBox: {
    borderWidth: 0.7,
    borderColor: "#94a3b8",
    paddingVertical: 1.5,
    paddingHorizontal: 4.5,
    minHeight: 13.5,
    fontSize: 7.8,
    flex: 1,
  },
  metaValBoxFixed: {
    borderWidth: 0.7,
    borderColor: "#94a3b8",
    paddingVertical: 1.5,
    paddingHorizontal: 4.5,
    minHeight: 13.5,
    fontSize: 7.8,
    width: 80,
  },
  // Checkboxes (filled inner marker for 100% crisp visibility in @react-pdf)
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 12,
  },
  checkSq: {
    width: 10,
    height: 10,
    borderWidth: 0.9,
    borderColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4,
  },
  checkSqChecked: {
    width: 10,
    height: 10,
    borderWidth: 0.9,
    borderColor: "#0b4ea2",
    backgroundColor: "#0b4ea2",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4,
  },
  checkMark: {
    fontSize: 7,
    lineHeight: 1,
    fontWeight: "bold",
    color: "#ffffff",
  },
  sectionHeading: {
    fontSize: 8,
    fontWeight: "bold",
    marginTop: 3.5,
    marginBottom: 2.5,
    textDecoration: "underline",
    color: "#0f172a",
  },
  // Tables
  table: {
    borderWidth: 0.9,
    borderColor: "#1e293b",
    marginTop: 1.5,
  },
  trHead: {
    flexDirection: "row",
    backgroundColor: "#e2e8f0",
    borderBottomWidth: 0.9,
    borderBottomColor: "#1e293b",
  },
  trCat: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderBottomWidth: 0.6,
    borderBottomColor: "#64748b",
  },
  tr: {
    flexDirection: "row",
    borderBottomWidth: 0.6,
    borderBottomColor: "#94a3b8",
    minHeight: 13,
  },
  trTotal: {
    flexDirection: "row",
    backgroundColor: "#e2e8f0",
    minHeight: 16,
  },
  td: {
    paddingVertical: 1.8,
    paddingHorizontal: 3,
    borderRightWidth: 0.6,
    borderRightColor: "#64748b",
    fontSize: 7.4,
  },
  tdLast: {
    paddingVertical: 1.8,
    paddingHorizontal: 3,
    fontSize: 7.4,
  },
  tdHead: {
    fontWeight: "bold",
    textAlign: "center",
    fontSize: 7.4,
  },
  right: {
    textAlign: "right",
  },
  center: {
    textAlign: "center",
  },
  bold: {
    fontWeight: "bold",
  },
  amountWordsRow: {
    flexDirection: "row",
    marginTop: 3,
    marginBottom: 3,
    borderBottomWidth: 0.5,
    borderBottomColor: "#cbd5e1",
    paddingBottom: 1.5,
  },
  attachGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 1.5,
    marginBottom: 4,
  },
  attachItem: {
    width: "50%",
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 2,
    fontSize: 7.4,
  },
  // 4-column Approval Signatures
  sigRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 5,
    marginBottom: 6,
  },
  sigCol4: {
    width: "24%",
    alignItems: "center",
  },
  sigCol3: {
    width: "32%",
    alignItems: "center",
  },
  sigRole: {
    fontSize: 7.8,
    fontWeight: "bold",
    textAlign: "center",
  },
  sigHint: {
    fontSize: 6.8,
    color: "#475569",
    textAlign: "center",
    marginBottom: 2,
  },
  sigImg: {
    width: 84,
    height: 30,
    objectFit: "contain",
  },
  sigBlank: {
    height: 28,
  },
  sigName: {
    fontSize: 7.6,
    fontWeight: "bold",
    marginTop: 1.5,
    textAlign: "center",
  },
  // Cash payout footer ("Phần chi tiền mặt")
  cashHeader: {
    backgroundColor: "#cbd5e1",
    paddingVertical: 2.5,
    paddingHorizontal: 6,
    fontSize: 8,
    fontWeight: "bold",
    marginTop: 3,
    marginBottom: 3,
  },
  cashLine: {
    flexDirection: "row",
    marginBottom: 2.5,
    fontSize: 7.6,
  },
  dottedFill: {
    flex: 1,
    borderBottomWidth: 0.5,
    borderBottomColor: "#94a3b8",
    marginLeft: 4,
    paddingBottom: 1,
  },
  // State / Corporate 2-column header (Phụ lục 06 & 07)
  twoColHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerLeftBox: {
    width: "46%",
    alignItems: "center",
  },
  headerRightBox: {
    width: "52%",
    alignItems: "center",
  },
  headerRule: {
    width: 110,
    borderBottomWidth: 0.9,
    borderBottomColor: "#0f172a",
    marginTop: 3,
    marginBottom: 5,
  },
  articleHeading: {
    fontSize: 9.2,
    fontWeight: "bold",
    marginTop: 8,
    marginBottom: 3,
  },
  bodyPara: {
    fontSize: 9,
    marginBottom: 3.5,
    lineHeight: 1.45,
  },
  hrmTitleBanner: {
    borderWidth: 1,
    borderColor: "#0b4ea2",
    backgroundColor: "#eff6ff",
    padding: 7,
    marginBottom: 10,
    borderRadius: 3,
  },
});

function CheckBoxPdf({ checked, label }: { checked: boolean; label: string }) {
  return (
    <View style={s.checkRow}>
      <View style={checked ? s.checkSqChecked : s.checkSq}>
        {checked ? <Text style={s.checkMark}>X</Text> : null}
      </View>
      <Text style={{ fontSize: 7.5 }}>{label}</Text>
    </View>
  );
}

/**
 * TEMPLATE A: Phụ lục 01–05 theo đúng mẫu HPT-TCKT-QTTT001
 * - Phụ lục 01: ĐỀ NGHỊ THANH TOÁN (ĐNTT)
 * - Phụ lục 02: ĐỀ NGHỊ TẠM ỨNG - CHI PHÍ VĂN PHÒNG, VẬN HÀNH (ĐNTU-OH)
 * - Phụ lục 03: ĐỀ NGHỊ THANH TOÁN TẠM ỨNG - CHI PHÍ VĂN PHÒNG, VẬN HÀNH (ĐNTTTU-OH)
 * - Phụ lục 04: ĐỀ NGHỊ TẠM ỨNG - CÔNG TÁC PHÍ (ĐNTU-CTP)
 * - Phụ lục 05: ĐỀ NGHỊ THANH TOÁN TẠM ỨNG - CÔNG TÁC PHÍ (ĐNTTTU-CTP)
 */
function HsttPaymentFormPage({ record, logoSrc }: { record: HptOfficialFormRecord; logoSrc: string | null }) {
  const formId = record.formId as HptHsttFormId;
  const formMeta = officialForms.hsttForms.find((f) => f.id === formId) ?? officialForms.hsttForms[0]!;
  const isCtp = formId === "dntu-ctp" || formId === "dntttu-ctp";
  const isSettlement = formId === "dntttu-oh" || formId === "dntttu-ctp" || formId === "dntu-ctp";
  const evalSummary = evaluateHsttForm({
    formId,
    lines: record.expenseLines,
    advanceAmountVnd: record.advanceAmountVnd,
    jobLevelId: record.jobLevelId,
    businessDaysCount: record.businessDaysCount,
    paymentMethod: record.paymentMethod,
  });

  const nonZeroLines = record.expenseLines.filter(
    (l) => l.description.trim() !== "" || l.amountVnd > 0 || l.invoiceNo.trim() !== "",
  );
  const displayGeneralLines = nonZeroLines.length > 0 ? nonZeroLines : record.expenseLines.slice(0, 3);
  const isCash = record.paymentMethod === "tien-mat";

  return (
    <Page size="A4" style={s.page}>
      {/* Corporate 3-part Header */}
      <View style={s.corpHeaderRow}>
        <View style={s.corpLeft}>
          {logoSrc ? <Image src={logoSrc} style={s.logoImg} /> : null}
          <View style={s.corpInfo}>
            <Text style={s.corpName}>{officialForms.company.legalName}</Text>
            <Text style={s.corpMeta}>Địa chỉ: {officialForms.company.address}</Text>
            <Text style={s.corpMeta}>MST: {officialForms.company.taxCode}</Text>
          </View>
        </View>
        <View style={s.voucherBoxWrap}>
          <Text style={s.voucherLabel}>Số chứng từ ({formMeta.appendixCode}):</Text>
          <Text style={s.voucherBox}>{record.documentCode}</Text>
        </View>
      </View>

      {/* Title & Date */}
      <Text style={s.docTitle}>{formMeta.officialTitle}</Text>
      <View style={s.dateRightRow}>
        <Text style={s.dateLabel}>Ngày/tháng/năm:</Text>
        <Text style={s.dateBox}>{formatDateVn(record.createdDate)}</Text>
      </View>

      {/* Metadata Grid */}
      <View style={s.metaRow}>
        <Text style={s.metaLbl}>Tên người đề nghị:</Text>
        <Text style={s.metaValBox}>{record.employeeName || " "}</Text>
        <Text style={s.metaLblSm}>Bộ phận:</Text>
        <Text style={s.metaValBoxFixed}>{record.department || " "}</Text>
        <Text style={[s.metaLblSm, { width: 42 }]}>Mã NV:</Text>
        <Text style={[s.metaValBoxFixed, { width: 64 }]}>{record.employeeCode || " "}</Text>
      </View>

      {isCtp ? (
        <>
          <View style={s.metaRow}>
            <Text style={s.metaLbl}>Chức vụ:</Text>
            <Text style={s.metaValBox}>{record.positionTitle || " "}</Text>
            <Text style={s.metaLblSm}>Từ ngày:</Text>
            <Text style={s.metaValBoxFixed}>{formatDateVn(record.fromDate)}</Text>
            <Text style={[s.metaLblSm, { width: 46 }]}>Đến ngày:</Text>
            <Text style={[s.metaValBoxFixed, { width: 60 }]}>{formatDateVn(record.toDate)}</Text>
          </View>
          <View style={s.metaRow}>
            <Text style={s.metaLbl}>Thời gian công tác:</Text>
            <Text style={s.metaValBox}>{record.businessDaysCount} ngày ({record.destinationOrg || "Theo QĐ công tác"})</Text>
            <Text style={s.metaLblSm}>Số tiền ứng:</Text>
            <Text style={[s.metaValBoxFixed, s.right]}>{formatVnd(record.advanceAmountVnd)}</Text>
            <Text style={[s.metaLblSm, { width: 46 }]}>Số tiền chi:</Text>
            <Text style={[s.metaValBoxFixed, s.right, { width: 60 }]}>{formatVnd(evalSummary.totalAmountVnd)}</Text>
          </View>
          <View style={s.metaRow}>
            <Text style={s.metaLbl}>Số chứng từ tạm ứng:</Text>
            <Text style={s.metaValBox}>{record.advanceVoucherNo || "—"}</Text>
            <Text style={[s.metaLblSm, { width: 138, marginRight: 4 }]}>Chi phí trả NV (-)/Thu hồi (+):</Text>
            <Text style={[s.metaValBoxFixed, s.right, s.bold, { width: 88 }]}>
              {evalSummary.balanceDiffVnd > 0 ? `+${formatVnd(evalSummary.balanceDiffVnd)}` : formatVnd(evalSummary.balanceDiffVnd)}
            </Text>
          </View>
        </>
      ) : (
        <>
          <View style={s.metaRow}>
            <Text style={s.metaLbl}>Chức vụ:</Text>
            <Text style={s.metaValBox}>{record.positionTitle || " "}</Text>
            <Text style={s.metaLblSm}>Tên dự án:</Text>
            <Text style={s.metaValBoxFixed}>{record.projectName || " "}</Text>
            <Text style={[s.metaLblSm, { width: 46 }]}>Mã dự án:</Text>
            <Text style={[s.metaValBoxFixed, { width: 60 }]}>{record.projectCode || " "}</Text>
          </View>
          {formId === "dntttu-oh" ? (
            <>
              <View style={s.metaRow}>
                <Text style={s.metaLbl}>Số chứng từ tạm ứng:</Text>
                <Text style={s.metaValBox}>{record.advanceVoucherNo || "—"}</Text>
                <Text style={s.metaLblSm}>Số tiền ứng:</Text>
                <Text style={[s.metaValBoxFixed, s.right]}>{formatVnd(record.advanceAmountVnd)}</Text>
                <Text style={[s.metaLblSm, { width: 46 }]}>Số tiền chi:</Text>
                <Text style={[s.metaValBoxFixed, s.right, { width: 60 }]}>{formatVnd(evalSummary.totalAmountVnd)}</Text>
              </View>
              <View style={s.metaRow}>
                <Text style={s.metaLbl}>Chênh lệch (-/+):</Text>
                <Text style={[s.metaValBox, s.bold]}>{evalSummary.balanceLabel}</Text>
              </View>
            </>
          ) : (
            <View style={s.metaRow}>
              <Text style={s.metaLbl}>
                {formId === "dntu-oh" ? "Thời gian dự kiến chi:" : "Hạn thanh toán:"}
              </Text>
              <Text style={s.metaValBox}>{formatDateVn(record.paymentDueDate || record.createdDate)}</Text>
            </View>
          )}
        </>
      )}

      <View style={s.metaRow}>
        <Text style={s.metaLbl}>Hình thức nhận tiền:</Text>
        <View style={{ flexDirection: "row", flex: 1, alignItems: "center" }}>
          <CheckBoxPdf checked={!isCash} label="Chuyển khoản" />
          <CheckBoxPdf checked={isCash} label="Tiền mặt" />
        </View>
        <Text style={s.metaLblSm}>CP Phòng ban:</Text>
        <Text style={[s.metaValBoxFixed, { width: 100 }]}>{record.deptCostCenter || record.department}</Text>
        <Text style={[s.metaLblSm, { width: 58 }]}>Mã ngân sách:</Text>
        <Text style={[s.metaValBoxFixed, { width: 54 }]}>{record.budgetCode || "—"}</Text>
      </View>

      {/* Bank Account Info */}
      <Text style={[s.sectionHeading, { textDecoration: "none" }]}>
        {formId === "dntt"
          ? "Thông tin ngân hàng bên nhận thanh toán:"
          : "Thông tin tài khoản ngân hàng người nhận tiền:"}
      </Text>
      <View style={s.metaRow}>
        <Text style={s.metaLbl}>Tên tài khoản:</Text>
        <Text style={s.metaValBox}>{record.bankAccountName || record.employeeName || " "}</Text>
      </View>
      <View style={s.metaRow}>
        <Text style={s.metaLbl}>Số tài khoản:</Text>
        <Text style={s.metaValBox}>{record.bankAccountNumber || " "}</Text>
        <Text style={[s.metaLblSm, { width: 68 }]}>Tên ngân hàng:</Text>
        <Text style={[s.metaValBox, { flex: 1.2 }]}>{record.bankName || " "}</Text>
      </View>

      {/* Main Expense Table */}
      <Text style={s.sectionHeading}>{formMeta.tableTitle}</Text>

      {isCtp ? (
        <View style={s.table}>
          <View style={s.trHead}>
            <Text style={[s.td, s.tdHead, { width: "6%" }]}>STT</Text>
            <Text style={[s.td, s.tdHead, { width: "31%" }]}>Diễn giải</Text>
            <Text style={[s.td, s.tdHead, { width: "16%" }]}>Tổng tiền thanh toán</Text>
            <Text style={[s.td, s.tdHead, { width: "11%" }]}>Ngày chi</Text>
            <Text style={[s.td, s.tdHead, { width: "12%" }]}>Số HĐGTGT</Text>
            <Text style={[s.td, s.tdHead, { width: "10%" }]}>Nhóm chi phí</Text>
            <Text style={[s.tdLast, s.tdHead, { width: "14%" }]}>Công trình/ Dự án</Text>
          </View>

          {officialForms.ctpCostCategories.map((cat) => {
            const catLines = record.expenseLines.filter((l) => l.categoryKey === cat.key);
            const catTotal = catLines.reduce((acc, l) => acc + (l.amountVnd || 0), 0);
            const populated = catLines.filter(
              (l) => l.description.trim() !== "" || l.amountVnd > 0 || l.invoiceNo.trim() !== "",
            );
            return (
              <View key={cat.key}>
                <View style={s.trCat}>
                  <Text style={[s.td, s.center, s.bold, { width: "6%" }]}>{cat.stt}</Text>
                  <Text style={[s.td, s.bold, { width: "31%" }]}>{cat.label}</Text>
                  <Text style={[s.td, s.right, s.bold, { width: "16%" }]}>
                    {catTotal > 0 ? formatVnd(catTotal) : ""}
                  </Text>
                  <Text style={[s.td, { width: "11%" }]}> </Text>
                  <Text style={[s.td, { width: "12%" }]}> </Text>
                  <Text style={[s.td, { width: "10%" }]}> </Text>
                  <Text style={[s.tdLast, { width: "14%" }]}> </Text>
                </View>
                {populated.length > 0 ? (
                  populated.map((line) => (
                    <View key={line.id} style={s.tr}>
                      <Text style={[s.td, s.center, { width: "6%" }]}>-</Text>
                      <Text style={[s.td, { width: "31%" }]}>{line.description || "—"}</Text>
                      <Text style={[s.td, s.right, { width: "16%" }]}>
                        {line.amountVnd > 0 ? formatVnd(line.amountVnd) : "0"}
                      </Text>
                      <Text style={[s.td, s.center, { width: "11%" }]}>{line.expenseDate || ""}</Text>
                      <Text style={[s.td, s.center, { width: "12%" }]}>{line.invoiceNo || ""}</Text>
                      <Text style={[s.td, s.center, { width: "10%" }]}>{line.costGroup || ""}</Text>
                      <Text style={[s.tdLast, { width: "14%" }]}>{line.projectOrNote || ""}</Text>
                    </View>
                  ))
                ) : (
                  <View style={s.tr}>
                    <Text style={[s.td, { width: "6%" }]}> </Text>
                    <Text style={[s.td, { width: "31%" }]}> </Text>
                    <Text style={[s.td, { width: "16%" }]}> </Text>
                    <Text style={[s.td, { width: "11%" }]}> </Text>
                    <Text style={[s.td, { width: "12%" }]}> </Text>
                    <Text style={[s.td, { width: "10%" }]}> </Text>
                    <Text style={[s.tdLast, { width: "14%" }]}> </Text>
                  </View>
                )}
              </View>
            );
          })}

          <View style={s.trTotal}>
            <Text style={[s.td, s.bold, { width: "37%" }]}>Tổng Cộng VNĐ</Text>
            <Text style={[s.td, s.right, s.bold, { width: "16%" }]}>{formatVnd(evalSummary.totalAmountVnd)}</Text>
            <Text style={[s.tdLast, { width: "47%" }]}> </Text>
          </View>
        </View>
      ) : formId === "dntu-oh" ? (
        <View style={s.table}>
          <View style={s.trHead}>
            <Text style={[s.td, s.tdHead, { width: "7%" }]}>Stt</Text>
            <Text style={[s.td, s.tdHead, { width: "47%" }]}>Diễn giải</Text>
            <Text style={[s.td, s.tdHead, { width: "20%" }]}>Tổng tiền thanh toán</Text>
            <Text style={[s.tdLast, s.tdHead, { width: "26%" }]}>Ghi chú</Text>
          </View>
          {displayGeneralLines.map((line, i) => (
            <View key={line.id} style={s.tr}>
              <Text style={[s.td, s.center, { width: "7%" }]}>{i + 1}</Text>
              <Text style={[s.td, { width: "47%" }]}>{line.description || " "}</Text>
              <Text style={[s.td, s.right, { width: "20%" }]}>
                {line.amountVnd > 0 ? formatVnd(line.amountVnd) : ""}
              </Text>
              <Text style={[s.tdLast, { width: "26%" }]}>{line.projectOrNote || ""}</Text>
            </View>
          ))}
          <View style={s.trTotal}>
            <Text style={[s.td, s.bold, { width: "54%" }]}>Tổng Cộng VNĐ</Text>
            <Text style={[s.td, s.right, s.bold, { width: "20%" }]}>{formatVnd(evalSummary.totalAmountVnd)}</Text>
            <Text style={[s.tdLast, { width: "26%" }]}> </Text>
          </View>
        </View>
      ) : formId === "dntttu-oh" ? (
        <View style={s.table}>
          <View style={s.trHead}>
            <Text style={[s.td, s.tdHead, { width: "6%" }]}>Stt</Text>
            <Text style={[s.td, s.tdHead, { width: "36%" }]}>Diễn giải</Text>
            <Text style={[s.td, s.tdHead, { width: "18%" }]}>Tổng tiền thanh toán</Text>
            <Text style={[s.td, s.tdHead, { width: "12%" }]}>Ngày chi</Text>
            <Text style={[s.td, s.tdHead, { width: "14%" }]}>Số HĐGTGT</Text>
            <Text style={[s.tdLast, s.tdHead, { width: "14%" }]}>Nhóm CP</Text>
          </View>
          {displayGeneralLines.map((line, i) => (
            <View key={line.id} style={s.tr}>
              <Text style={[s.td, s.center, { width: "6%" }]}>{i + 1}</Text>
              <Text style={[s.td, { width: "36%" }]}>{line.description || " "}</Text>
              <Text style={[s.td, s.right, { width: "18%" }]}>
                {line.amountVnd > 0 ? formatVnd(line.amountVnd) : ""}
              </Text>
              <Text style={[s.td, s.center, { width: "12%" }]}>{line.expenseDate || ""}</Text>
              <Text style={[s.td, s.center, { width: "14%" }]}>{line.invoiceNo || ""}</Text>
              <Text style={[s.tdLast, s.center, { width: "14%" }]}>{line.costGroup || ""}</Text>
            </View>
          ))}
          <View style={s.trTotal}>
            <Text style={[s.td, s.bold, { width: "42%" }]}>Tổng Cộng VNĐ</Text>
            <Text style={[s.td, s.right, s.bold, { width: "18%" }]}>{formatVnd(evalSummary.totalAmountVnd)}</Text>
            <Text style={[s.tdLast, { width: "40%" }]}> </Text>
          </View>
        </View>
      ) : (
        /* Phụ lục 01: ĐNTT */
        <View style={s.table}>
          <View style={s.trHead}>
            <Text style={[s.td, s.tdHead, { width: "7%" }]}>Stt</Text>
            <Text style={[s.td, s.tdHead, { width: "39%" }]}>Diễn giải</Text>
            <Text style={[s.td, s.tdHead, { width: "18%" }]}>Tổng tiền thanh toán</Text>
            <Text style={[s.td, s.tdHead, { width: "14%" }]}>Số HĐGTGT</Text>
            <Text style={[s.tdLast, s.tdHead, { width: "22%" }]}>Ghi chú</Text>
          </View>
          {displayGeneralLines.map((line, i) => (
            <View key={line.id} style={s.tr}>
              <Text style={[s.td, s.center, { width: "7%" }]}>{i + 1}</Text>
              <Text style={[s.td, { width: "39%" }]}>{line.description || " "}</Text>
              <Text style={[s.td, s.right, { width: "18%" }]}>
                {line.amountVnd > 0 ? formatVnd(line.amountVnd) : ""}
              </Text>
              <Text style={[s.td, s.center, { width: "14%" }]}>{line.invoiceNo || ""}</Text>
              <Text style={[s.tdLast, { width: "22%" }]}>{line.projectOrNote || ""}</Text>
            </View>
          ))}
          <View style={s.trTotal}>
            <Text style={[s.td, s.bold, { width: "46%" }]}>Tổng Cộng VNĐ</Text>
            <Text style={[s.td, s.right, s.bold, { width: "18%" }]}>{formatVnd(evalSummary.totalAmountVnd)}</Text>
            <Text style={[s.tdLast, { width: "36%" }]}> </Text>
          </View>
        </View>
      )}

      {/* Amount in Vietnamese words */}
      <View style={s.amountWordsRow}>
        <Text style={[s.bold, { fontSize: 8, marginRight: 6 }]}>Số tiền (bằng chữ):</Text>
        <Text style={{ fontSize: 8, flex: 1 }}>{evalSummary.amountInWords}</Text>
      </View>

      {/* Official Attachments Checklist */}
      <Text style={[s.bold, { fontSize: 8, marginBottom: 2 }]}>Kèm theo chứng từ gốc:</Text>
      <View style={s.attachGrid}>
        {formMeta.attachments.map((att) => {
          const isOther = att.startsWith("Khác");
          const label =
            isOther && record.otherAttachmentNote.trim()
              ? `${att}: ${record.otherAttachmentNote.trim()}`
              : att;
          return (
            <View key={att} style={s.attachItem}>
              <CheckBoxPdf checked={record.attachments.includes(att)} label={label} />
            </View>
          );
        })}
      </View>

      {/* 4-Column Corporate Approval Signatures */}
      <View style={s.sigRow} wrap={false}>
        <View style={s.sigCol4}>
          <Text style={s.sigRole}>Người đề nghị</Text>
          <Text style={s.sigHint}>(Ký/ghi rõ họ tên)</Text>
          {isRenderableImageSrc(record.requesterSignatureDataUrl) ? (
            <Image src={record.requesterSignatureDataUrl} style={s.sigImg} />
          ) : (
            <View style={s.sigBlank} />
          )}
          <Text style={s.sigName}>{record.employeeName || ""}</Text>
        </View>
        <View style={s.sigCol4}>
          <Text style={s.sigRole}>Trưởng bộ phận</Text>
          <Text style={s.sigHint}>(Ký/ghi rõ họ tên)</Text>
          <View style={s.sigBlank} />
          <Text style={s.sigName}>{record.hrmDirectManager || ""}</Text>
        </View>
        <View style={s.sigCol4}>
          <Text style={s.sigRole}>Bộ phận kế toán</Text>
          <Text style={s.sigHint}>(Ký/ghi rõ họ tên)</Text>
          <View style={s.sigBlank} />
        </View>
        <View style={s.sigCol4}>
          <Text style={s.sigRole}>Giám đốc</Text>
          <Text style={s.sigHint}>(Ký/ghi rõ họ tên)</Text>
          <View style={s.sigBlank} />
        </View>
      </View>

      {/* Official Bottom Cash Section ("Phần chi tiền mặt") */}
      <View wrap={false}>
        <Text style={s.cashHeader}>Phần chi tiền mặt</Text>
        <View style={s.cashLine}>
          <Text style={s.bold}>Người nhận tiền:</Text>
          <Text style={s.dottedFill}>{isCash ? record.employeeName : " "}</Text>
          <Text style={[s.bold, { marginLeft: 10 }]}>Số tiền:</Text>
          <Text style={[s.dottedFill, { flex: 0.6 }]}>
            {isCash && evalSummary.totalAmountVnd > 0 ? `${formatVnd(evalSummary.totalAmountVnd)} VNĐ` : " "}
          </Text>
        </View>
        <View style={s.cashLine}>
          <Text style={s.bold}>Đã nhận đủ số tiền (bằng chữ):</Text>
          <Text style={s.dottedFill}>{isCash && evalSummary.totalAmountVnd > 0 ? evalSummary.amountInWords : " "}</Text>
        </View>
        <View style={s.cashLine}>
          <Text style={s.bold}>Lý do chi:</Text>
          <Text style={s.dottedFill}>
            {isCash ? record.purposeOrContent || formMeta.officialTitle : isSettlement ? " " : " "}
          </Text>
        </View>
        <View style={[s.sigRow, { marginTop: 6, marginBottom: 0 }]}>
          <View style={s.sigCol3}>
            <Text style={s.sigRole}>Kế toán thanh toán</Text>
          </View>
          <View style={s.sigCol3}>
            <Text style={s.sigRole}>Người nhận tiền</Text>
          </View>
          <View style={s.sigCol3}>
            <Text style={s.sigRole}>Thủ quỹ</Text>
          </View>
        </View>
      </View>
    </Page>
  );
}

/**
 * TEMPLATE B: Phụ lục 06 — QUYẾT ĐỊNH (V/v: Cử nhân viên đi công tác)
 * Bám sát từng điều khoản trang 29 của HPT-TCKT-QTTT001.
 */
function DecisionBusinessTripPage({ record }: { record: HptOfficialFormRecord }) {
  const dt = splitVnDateParts(record.createdDate);
  const fromVn = formatDateVn(record.fromDate);
  const toVn = formatDateVn(record.toDate);

  return (
    <Page size="A4" style={[s.page, { paddingHorizontal: 40, paddingTop: 32, fontSize: 9.5 }]}>
      <View style={s.twoColHeader}>
        <View style={s.headerLeftBox}>
          <Text style={[s.bold, { fontSize: 9, textAlign: "center" }]}>
            CÔNG TY TNHH THIẾT BỊ CÔNG NGHỆ HỢP PHÁT
          </Text>
          <View style={s.headerRule} />
          <Text style={{ fontSize: 9 }}>Số: {record.documentCode}</Text>
        </View>
        <View style={s.headerRightBox}>
          <Text style={[s.bold, { fontSize: 9, textAlign: "center" }]}>
            CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
          </Text>
          <Text style={[s.bold, { fontSize: 8.8, textAlign: "center" }]}>
            Độc lập - Tự do - Hạnh phúc
          </Text>
          <View style={s.headerRule} />
          <Text style={{ fontSize: 8.8 }}>
            TP. Hồ Chí Minh, ngày {dt.day} tháng {dt.month} năm {dt.year}
          </Text>
        </View>
      </View>

      <Text style={[s.docTitle, { fontSize: 15, marginTop: 10, marginBottom: 8 }]}>QUYẾT ĐỊNH</Text>
      <Text style={[s.docSubTitle, s.bold, { fontSize: 10, marginBottom: 14 }]}>
        (V/v: Cử nhân viên đi công tác)
      </Text>

      <Text style={[s.bodyPara, { marginLeft: 18 }]}>
        - Căn cứ nhu cầu hoạt động và công tác của Công ty;
      </Text>
      <Text style={[s.bodyPara, { marginLeft: 18, marginBottom: 10 }]}>
        - Căn cứ chức năng, nhiệm vụ của các bộ phận liên quan;
      </Text>

      <Text style={[s.docTitle, { fontSize: 12, marginBottom: 8 }]}>QUYẾT ĐỊNH</Text>

      <Text style={s.articleHeading}>Điều 1. Cử các nhân viên đi công tác</Text>
      <Text style={s.bodyPara}>
        Cử Ông/Bà: {record.employeeName || "........................................"}
        {record.employeeCode ? ` (Mã NV: ${record.employeeCode})` : ""}
      </Text>
      <Text style={s.bodyPara}>Chức vụ: {record.positionTitle || "........................................"}</Text>
      <Text style={s.bodyPara}>Phòng ban: {record.department || "........................................"}</Text>

      <Text style={s.articleHeading}>Điều 2. Thông tin nơi công tác</Text>
      <Text style={s.bodyPara}>Đơn vị đến công tác: {record.destinationOrg || "........................................"}</Text>
      <Text style={s.bodyPara}>Địa điểm đến công tác: {record.destinationAddress || "........................................"}</Text>
      <Text style={s.bodyPara}>
        Thời gian đi công tác: Từ ngày {fromVn} đến ngày {toVn} ({record.businessDaysCount} ngày)
      </Text>
      <Text style={s.bodyPara}>Phương tiện công tác: {record.vehicleType || "........................................"}</Text>
      <Text style={s.bodyPara}>Nội dung công tác: {record.purposeOrContent || "........................................"}</Text>

      <Text style={s.articleHeading}>Điều 3. Chi phí công tác</Text>
      <Text style={s.bodyPara}>
        Các Ông, Bà có tên nêu tại Điều 1 được hưởng đầy đủ chính sách công tác phí theo quy chế tài chính của Công ty.
      </Text>

      <Text style={s.articleHeading}>Điều 4. Tổ chức thực hiện</Text>
      <Text style={s.bodyPara}>
        Quyết định này có hiệu lực thi hành kể từ ngày ký. Các Ông/Bà có liên quan chịu trách nhiệm thi hành Quyết định này.
      </Text>

      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 28 }} wrap={false}>
        <View style={{ width: "45%" }}>
          <Text style={[s.bold, { fontSize: 9, marginBottom: 3 }]}>Nơi nhận:</Text>
          <Text style={{ fontSize: 8.5 }}>- Như trên;</Text>
          <Text style={{ fontSize: 8.5 }}>- Lưu P.TCKT.</Text>
        </View>
        <View style={{ width: "45%", alignItems: "center" }}>
          <Text style={[s.bold, { fontSize: 10 }]}>TUQ. GIÁM ĐỐC</Text>
          <Text style={{ fontSize: 8, color: "#475569", marginTop: 2 }}>(Ký tên, đóng dấu)</Text>
        </View>
      </View>
    </Page>
  );
}

/**
 * TEMPLATE C: Phụ lục 07 — GIẤY ĐI ĐƯỜNG
 * Bám sát chính xác bảng 7 cột có ô đóng dấu xác nhận của Nhà máy khách hàng / Khách sạn (trang 28 HPT-TCKT-QTTT001).
 */
function TravelOrderPage({ record }: { record: HptOfficialFormRecord }) {
  const dt = splitVnDateParts(record.createdDate);
  const qdDt = splitVnDateParts(record.decisionDate || record.createdDate);
  const fromDt = splitVnDateParts(record.fromDate);
  const toDt = splitVnDateParts(record.toDate);
  const legs =
    record.travelLegs.length > 0
      ? record.travelLegs
      : [
          {
            id: "leg-1",
            fromPlace: "TP. Hồ Chí Minh",
            toPlace: record.destinationAddress || record.destinationOrg || "",
            departDate: formatDateVn(record.fromDate),
            arriveDate: formatDateVn(record.toDate),
            vehicle: record.vehicleType || "",
            distanceKm: "",
            businessDays: String(record.businessDaysCount || 1),
            lodgingReason: record.purposeOrContent || "",
          },
        ];

  return (
    <Page size="A4" style={[s.page, { paddingHorizontal: 28, paddingTop: 26, fontSize: 9 }]}>
      <View style={s.twoColHeader}>
        <View style={{ width: "48%" }}>
          <Text style={[s.bold, { fontSize: 8.8 }]}>{officialForms.company.shortLegalName}</Text>
          <Text style={{ fontSize: 7.8, color: "#334155" }}>
            Số 163 Nguyễn Thị Thập, Khu đô thị mới Him Lam, P. Tân Hưng, TPHCM.
          </Text>
        </View>
        <View style={s.headerRightBox}>
          <Text style={[s.bold, { fontSize: 8.8 }]}>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</Text>
          <Text style={[s.bold, { fontSize: 8.4 }]}>Độc lập – Tự do – Hạnh phúc</Text>
          <View style={s.headerRule} />
        </View>
      </View>

      <Text style={[s.docTitle, { fontSize: 14, marginBottom: 10 }]}>GIẤY ĐI ĐƯỜNG</Text>

      <Text style={s.bodyPara}>
        Cấp cho: {record.employeeName || "........................................"}
        {record.employeeCode ? `   (Mã NV: ${record.employeeCode})` : ""}
      </Text>
      <Text style={s.bodyPara}>
        Chức vụ: {record.positionTitle || "........................................"} — {record.department}
      </Text>
      <Text style={s.bodyPara}>
        Được cử đi công tác: {record.destinationOrg || "........................................"}
        {record.purposeOrContent ? ` (${record.purposeOrContent})` : ""}
      </Text>
      <Text style={s.bodyPara}>
        Theo quyết định cử đi công tác số: {record.decisionNumber || "......"} ngày {qdDt.day} tháng {qdDt.month} năm {qdDt.year}
      </Text>
      <Text style={s.bodyPara}>
        Từ ngày {fromDt.day} tháng {fromDt.month} năm {fromDt.year} đến ngày {toDt.day} tháng {toDt.month} năm {toDt.year}
      </Text>

      <View style={{ alignItems: "flex-end", marginTop: 4, marginBottom: 18, paddingRight: 20 }}>
        <Text style={{ fontSize: 8.5 }}>
          Ngày {dt.day} tháng {dt.month} năm {dt.year}
        </Text>
        <Text style={[s.bold, { fontSize: 9.5, marginTop: 2 }]}>Giám đốc</Text>
      </View>

      {/* Official 7-Column Stamp Table */}
      <View style={s.table}>
        <View style={s.trHead}>
          <Text style={[s.td, s.tdHead, { width: "21%" }]}>Nơi đi và nơi đến</Text>
          <Text style={[s.td, s.tdHead, { width: "13%" }]}>Ngày</Text>
          <Text style={[s.td, s.tdHead, { width: "12%" }]}>Phương tiện sử dụng</Text>
          <Text style={[s.td, s.tdHead, { width: "9%" }]}>Độ dài chặng đường (km)</Text>
          <Text style={[s.td, s.tdHead, { width: "8%" }]}>Số ngày công tác</Text>
          <Text style={[s.td, s.tdHead, { width: "15%" }]}>Lý do lưu trú</Text>
          <Text style={[s.tdLast, s.tdHead, { width: "22%" }]}>Chứng nhận của cơ quan (Ký tên, đóng dấu)</Text>
        </View>
        {/* Row numbers 1..7 exactly like official form */}
        <View style={[s.tr, { minHeight: 13, backgroundColor: "#f8fafc" }]}>
          <Text style={[s.td, s.center, { width: "21%" }]}>1</Text>
          <Text style={[s.td, s.center, { width: "13%" }]}>2</Text>
          <Text style={[s.td, s.center, { width: "12%" }]}>3</Text>
          <Text style={[s.td, s.center, { width: "9%" }]}>4</Text>
          <Text style={[s.td, s.center, { width: "8%" }]}>5</Text>
          <Text style={[s.td, s.center, { width: "15%" }]}>6</Text>
          <Text style={[s.tdLast, s.center, { width: "22%" }]}>7</Text>
        </View>
        {legs.map((leg) => (
          <View key={leg.id} style={[s.tr, { minHeight: 82 }]}>
            <View style={[s.td, { width: "21%" }]}>
              <Text style={s.bold}>Nơi đi:</Text>
              <Text style={{ marginBottom: 6 }}>{leg.fromPlace || "................"}</Text>
              <Text style={s.bold}>Nơi đến:</Text>
              <Text>{leg.toPlace || "................"}</Text>
            </View>
            <View style={[s.td, { width: "13%" }]}>
              <Text style={s.bold}>Ngày đi:</Text>
              <Text style={{ marginBottom: 6 }}>{leg.departDate ? formatDateVn(leg.departDate) : "........"}</Text>
              <Text style={s.bold}>Ngày đến:</Text>
              <Text>{leg.arriveDate ? formatDateVn(leg.arriveDate) : "........"}</Text>
            </View>
            <Text style={[s.td, s.center, { width: "12%" }]}>{leg.vehicle || ""}</Text>
            <Text style={[s.td, s.center, { width: "9%" }]}>{leg.distanceKm || ""}</Text>
            <Text style={[s.td, s.center, { width: "8%" }]}>{leg.businessDays || ""}</Text>
            <Text style={[s.td, { width: "15%" }]}>{leg.lodgingReason || ""}</Text>
            <View style={[s.tdLast, { width: "22%", justifyContent: "flex-end", alignItems: "center" }]}>
              <Text style={{ fontSize: 6.8, color: "#94a3b8", textAlign: "center" }}>
                (Nhà máy khách hàng / Khách sạn ký, đóng dấu)
              </Text>
            </View>
          </View>
        ))}
      </View>

      {/* PHẦN THANH TOÁN */}
      <View wrap={false}>
        <Text style={[s.docTitle, { fontSize: 10.5, marginTop: 14, marginBottom: 6 }]}>PHẦN THANH TOÁN</Text>
        <View style={s.cashLine}>
          <Text style={s.bold}>Duyệt số tiền được thanh toán:</Text>
          <Text style={s.dottedFill}>{record.approvedAmountNote || " "}</Text>
        </View>

        <View style={[s.sigRow, { marginTop: 14 }]}>
          <View style={s.sigCol3}>
            <Text style={s.sigRole}>Người đi công tác</Text>
            {isRenderableImageSrc(record.requesterSignatureDataUrl) ? (
              <Image src={record.requesterSignatureDataUrl} style={s.sigImg} />
            ) : (
              <View style={s.sigBlank} />
            )}
            <Text style={s.sigName}>{record.employeeName || ""}</Text>
          </View>
          <View style={s.sigCol3}>
            <Text style={s.sigRole}>Phụ trách kế toán</Text>
            <View style={s.sigBlank} />
          </View>
          <View style={s.sigCol3}>
            <Text style={s.sigRole}>Giám đốc</Text>
            <View style={s.sigBlank} />
          </View>
        </View>
      </View>
    </Page>
  );
}

/**
 * TEMPLATE D: Biểu mẫu Đơn từ chuẩn Base HRM 2026 (Tài liệu 4. HPT_Quy dinh cham cong)
 */
function BaseHrmRequestPage({ record, logoSrc }: { record: HptOfficialFormRecord; logoSrc: string | null }) {
  const hrmMeta = officialForms.hrmForms.find((f) => f.id === record.formId) ?? officialForms.hrmForms[0]!;
  const shiftLabelMap: Record<HptOfficialFormRecord["hrmShiftMode"], string> = {
    "ca-ngay": "Nghỉ cả ca cho cả 02 ca (08:00–12:00 & 13:00–17:00)",
    "ca-sang": "Ca sáng (08:00–12:00) · Ca chiều: Không nghỉ",
    "ca-chieu": "Ca chiều (13:00–17:00) · Ca sáng: Không nghỉ",
    "theo-gio": `Nghỉ theo giờ (${record.hrmStartTime || "08:00"} – ${record.hrmEndTime || "10:00"})`,
    "den-muon": `Đến muộn (${record.hrmLateEarlyMinutes || 0} phút)`,
    "ve-som": `Về sớm (${record.hrmLateEarlyMinutes || 0} phút)`,
  };

  return (
    <Page size="A4" style={[s.page, { paddingHorizontal: 32, paddingTop: 26, fontSize: 9 }]}>
      <View style={s.corpHeaderRow}>
        <View style={s.corpLeft}>
          {isRenderableImageSrc(logoSrc) ? <Image src={logoSrc} style={s.logoImg} /> : null}
          <View style={s.corpInfo}>
            <Text style={s.corpName}>{officialForms.company.legalName}</Text>
            <Text style={s.corpMeta}>Địa chỉ: {officialForms.company.address}</Text>
            <Text style={s.corpMeta}>MST: {officialForms.company.taxCode} · Quy định Chấm công & Base HRM 2026</Text>
          </View>
        </View>
        <View style={s.voucherBoxWrap}>
          <Text style={s.voucherLabel}>Nhóm đơn Base HRM:</Text>
          <Text style={s.voucherBox}>{hrmMeta.group}</Text>
        </View>
      </View>

      <Text style={[s.docTitle, { fontSize: 13.5, marginTop: 6 }]}>{hrmMeta.officialTitle}</Text>
      <Text style={s.docSubTitle}>Ngày lập đơn: {formatDateVn(record.createdDate)}</Text>

      {/* Official Base HRM Title Box */}
      <View style={s.hrmTitleBanner}>
        <Text style={[s.bold, { fontSize: 8, color: "#0056b3", marginBottom: 2 }]}>
          TIÊU ĐỀ CHUẨN DÁN LÊN BASE HRM (Quy cách: {hrmMeta.titleSyntax}):
        </Text>
        <Text style={[s.bold, { fontSize: 10.5, color: "#0f172a" }]}>{record.documentCode}</Text>
      </View>

      {/* Structured Detail Table */}
      <View style={s.table}>
        <View style={s.tr}>
          <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Họ và tên nhân viên</Text>
          <Text style={[s.tdLast, { width: "68%" }]}>{record.employeeName || "—"}</Text>
        </View>
        <View style={s.tr}>
          <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Mã nhân viên (Mã NV)</Text>
          <Text style={[s.tdLast, { width: "68%" }]}>{record.employeeCode || "—"}</Text>
        </View>
        <View style={s.tr}>
          <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Phòng ban / Chức vụ</Text>
          <Text style={[s.tdLast, { width: "68%" }]}>
            {record.department} — {record.positionTitle || "Kỹ sư kỹ thuật"}
          </Text>
        </View>
        <View style={s.tr}>
          <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Loại đơn đề xuất</Text>
          <Text style={[s.tdLast, s.bold, { width: "68%" }]}>{record.hrmSubType || hrmMeta.shortLabel}</Text>
        </View>
        {record.formId === "hrm-ot" ? (
          <>
            <View style={s.tr}>
              <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Lịch phân ca</Text>
              <Text style={[s.tdLast, { width: "68%" }]}>{record.hrmScheduleName || "Lịch kỹ thuật"}</Text>
            </View>
            <View style={s.tr}>
              <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Ngày & Khung giờ làm thêm</Text>
              <Text style={[s.tdLast, { width: "68%" }]}>
                Ngày {formatDateVn(record.fromDate)} · Từ {record.hrmStartTime || "17:30"} đến {record.hrmEndTime || "20:30"}
                {record.hrmOvernight ? " (Ca qua đêm 22:00–07:00)" : ""}
              </Text>
            </View>
          </>
        ) : (
          <>
            <View style={s.tr}>
              <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Thời gian áp dụng</Text>
              <Text style={[s.tdLast, { width: "68%" }]}>
                Từ {formatDateVn(record.fromDate)} đến {formatDateVn(record.toDate)} ({record.businessDaysCount} ngày)
              </Text>
            </View>
            <View style={s.tr}>
              <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Chế độ ca / Khung giờ</Text>
              <Text style={[s.tdLast, { width: "68%" }]}>{shiftLabelMap[record.hrmShiftMode]}</Text>
            </View>
          </>
        )}
        {record.destinationOrg || record.destinationAddress ? (
          <View style={s.tr}>
            <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Địa điểm / Nhà máy khách hàng</Text>
            <Text style={[s.tdLast, { width: "68%" }]}>
              {[record.destinationOrg, record.destinationAddress].filter(Boolean).join(" — ")}
            </Text>
          </View>
        ) : null}
        <View style={[s.tr, { minHeight: 42 }]}>
          <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Mô tả công việc / Lý do</Text>
          <Text style={[s.tdLast, { width: "68%" }]}>{record.purposeOrContent || "—"}</Text>
        </View>
        <View style={s.tr}>
          <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Quản lý trực tiếp duyệt</Text>
          <Text style={[s.tdLast, { width: "68%" }]}>{record.hrmDirectManager || "Trưởng phòng Kỹ thuật"}</Text>
        </View>
        <View style={[s.tr, { borderBottomWidth: 0 }]}>
          <Text style={[s.td, s.bold, { width: "32%", backgroundColor: "#f8fafc" }]}>Người xác nhận / Theo dõi HCNS</Text>
          <Text style={[s.tdLast, { width: "68%" }]}>{record.hrmHrFollower || "Phòng Hành chính Nhân sự (HCNS)"}</Text>
        </View>
      </View>

      {/* Policy Reminder Box */}
      <View style={{ marginTop: 10, padding: 8, backgroundColor: "#f8fafc", borderWidth: 0.7, borderColor: "#cbd5e1" }} wrap={false}>
        <Text style={[s.bold, { fontSize: 8, marginBottom: 2 }]}>Ghi chú quy định Base HRM 2026:</Text>
        <Text style={{ fontSize: 7.8, color: "#334155" }}>• Thao tác trên Base: {hrmMeta.basePath}</Text>
        <Text style={{ fontSize: 7.8, color: "#334155" }}>• Quy định áp dụng: {hrmMeta.ruleSummary}</Text>
      </View>

      {/* 3-Column Signatures */}
      <View style={[s.sigRow, { marginTop: 22 }]} wrap={false}>
        <View style={s.sigCol3}>
          <Text style={s.sigRole}>Người làm đơn</Text>
          <Text style={s.sigHint}>(Ký, ghi rõ họ tên)</Text>
          {isRenderableImageSrc(record.requesterSignatureDataUrl) ? (
            <Image src={record.requesterSignatureDataUrl} style={s.sigImg} />
          ) : (
            <View style={s.sigBlank} />
          )}
          <Text style={s.sigName}>{record.employeeName || ""}</Text>
        </View>
        <View style={s.sigCol3}>
          <Text style={s.sigRole}>Quản lý trực tiếp duyệt</Text>
          <Text style={s.sigHint}>(Ký, ghi rõ họ tên)</Text>
          <View style={s.sigBlank} />
          <Text style={s.sigName}>{record.hrmDirectManager || ""}</Text>
        </View>
        <View style={s.sigCol3}>
          <Text style={s.sigRole}>Phòng HCNS xác nhận</Text>
          <Text style={s.sigHint}>(Ký, ghi rõ họ tên)</Text>
          <View style={s.sigBlank} />
        </View>
      </View>
    </Page>
  );
}

export interface HptOfficialFormPdfOptions {
  /** Ghi đè thư mục font DejaVuSans (dùng cho test Node/SSR). */
  fontBaseDir?: string;
  /** Ghi đè đường dẫn logo (null = bỏ logo, undefined = tự lấy trên trình duyệt). */
  logoSrc?: string | null;
}

export function buildHptOfficialFormPdfDocument(
  record: HptOfficialFormRecord,
  opts: HptOfficialFormPdfOptions = {},
) {
  ensureHptVietnameseFont(opts.fontBaseDir);
  const resolvedLogo = opts.logoSrc === undefined ? getLogoSrc() : opts.logoSrc;
  const logoSrc = isRenderableImageSrc(resolvedLogo) ? resolvedLogo : null;

  const pageNode =
    record.formId === "qd-cong-tac" ? (
      <DecisionBusinessTripPage record={record} />
    ) : record.formId === "giay-di-duong" ? (
      <TravelOrderPage record={record} />
    ) : record.category === "hrm" ? (
      <BaseHrmRequestPage record={record} logoSrc={logoSrc} />
    ) : (
      <HsttPaymentFormPage record={record} logoSrc={logoSrc} />
    );

  return (
    <Document
      title={`${record.officialTitle} - ${record.documentCode}`}
      author={officialForms.company.legalName}
    >
      {pageNode}
    </Document>
  );
}

/** Kết xuất PDF chuẩn Công ty Hợp Phát (HPT-TCKT-QTTT001 Phụ lục 01–07 & Base HRM 2026) hoạt động 100% offline. */
export async function generateHptOfficialFormPdfBlob(
  record: HptOfficialFormRecord,
  opts: HptOfficialFormPdfOptions = {},
): Promise<Blob> {
  const doc = buildHptOfficialFormPdfDocument(record, opts);
  return pdf(doc).toBlob();
}

export { docSoTienTiengViet };
