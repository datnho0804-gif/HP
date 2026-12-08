"use client";

/**
 * Bộ mẫu PDF offline chuẩn Hợp Phát cho phân hệ /base-docs:
 * - PL04: Giấy đề nghị tạm ứng công tác phí (ĐNTU-CTP)
 * - PL05: Giấy đề nghị thanh toán tạm ứng công tác phí (ĐNTTTU-CTP)
 * - PL07: Giấy đi đường (đóng dấu xác nhận tại nhà máy khách hàng)
 *
 * LƯU Ý HIỆU NĂNG: File này CHỈ được import động (lazy `await import(...)`) khi kỹ sư bấm nút Xuất PDF
 * để không kéo @react-pdf/renderer (~2 MB) vào gói tải ban đầu của /base-docs.
 */
import { Document, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import { HOPPHAT_COMPANY_HEADER, getFinanceRank, type FinanceRankId } from "@/data/base-policies";
import { docSoTienTiengViet } from "@/lib/hpt-hrm-hstt";
import { ensureHptVietnameseFont } from "@/lib/pdf-hrm-hstt";
import {
  formatVnDate,
  formatVndCurrency,
  type BaseEmployeeProfile,
  type BusinessTripBudgetResult,
} from "@/lib/base-integration";
import { exportPdfFile, type PdfExportResult } from "@/lib/native-pdf-export";

export type BaseHsttPdfKind = "PL04" | "PL05" | "PL07";

export interface BaseHsttPdfPayload {
  kind: BaseHsttPdfKind;
  documentCode: string;
  date: string;
  profile: BaseEmployeeProfile;
  destination: string;
  purpose: string;
  fromDate: string;
  toDate: string;
  days: number;
  nights: number;
  hasLodgingInvoice: boolean;
  budget: BusinessTripBudgetResult;
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "DejaVuVN",
    fontSize: 9.2,
    paddingTop: 24,
    paddingBottom: 24,
    paddingHorizontal: 32,
    color: "#111827",
    lineHeight: 1.38,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1.2,
    borderBottomColor: "#0056b3",
    paddingBottom: 8,
    marginBottom: 12,
  },
  companyCol: {
    width: "66%",
  },
  companyName: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#0056b3",
  },
  companySub: {
    fontSize: 8,
    color: "#374151",
    marginTop: 2,
  },
  metaCol: {
    width: "32%",
    alignItems: "flex-end",
  },
  metaBadge: {
    fontSize: 8.2,
    fontWeight: "bold",
    color: "#111827",
  },
  metaSmall: {
    fontSize: 7.8,
    color: "#4b5563",
    marginTop: 2,
  },
  titleBlock: {
    alignItems: "center",
    marginBottom: 12,
  },
  docTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#0f172a",
    textAlign: "center",
  },
  docSubtitle: {
    fontSize: 8.5,
    color: "#475569",
    marginTop: 3,
  },
  infoBox: {
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#f8fafc",
  },
  infoRow: {
    flexDirection: "row",
    marginBottom: 3,
  },
  infoLabel: {
    width: "34%",
    fontWeight: "bold",
    color: "#334155",
  },
  infoValue: {
    width: "66%",
    color: "#0f172a",
  },
  table: {
    borderWidth: 0.8,
    borderColor: "#94a3b8",
    marginBottom: 10,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#e2e8f0",
    borderBottomWidth: 0.8,
    borderBottomColor: "#94a3b8",
    fontWeight: "bold",
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#cbd5e1",
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  tableRowLast: {
    flexDirection: "row",
    paddingVertical: 6,
    paddingHorizontal: 6,
    backgroundColor: "#eff6ff",
    fontWeight: "bold",
  },
  colStt: { width: "8%" },
  colDesc: { width: "48%" },
  colNote: { width: "22%" },
  colAmt: { width: "22%", textAlign: "right" },
  warnBox: {
    borderWidth: 0.8,
    borderColor: "#d97706",
    backgroundColor: "#fffbeb",
    borderRadius: 4,
    padding: 7,
    marginBottom: 10,
    fontSize: 8.2,
    color: "#92400e",
  },
  amountWords: {
    fontSize: 8.8,
    fontStyle: "italic",
    marginBottom: 10,
  },
  sigGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 18,
  },
  sigCol: {
    width: "31%",
    alignItems: "center",
  },
  sigTitle: {
    fontWeight: "bold",
    fontSize: 8.8,
    textAlign: "center",
  },
  sigSub: {
    fontSize: 7.5,
    color: "#64748b",
    marginTop: 2,
    textAlign: "center",
  },
  sigSpace: {
    height: 48,
  },
  sigName: {
    fontWeight: "bold",
    fontSize: 8.5,
    textAlign: "center",
  },
});

function CompanyHeader({ kind, documentCode, date }: { kind: BaseHsttPdfKind; documentCode: string; date: string }) {
  const appendixName =
    kind === "PL04"
      ? "Phụ lục 04 · HPT-TCKT-QTTT001"
      : kind === "PL05"
        ? "Phụ lục 05 · HPT-TCKT-QTTT001"
        : "Phụ lục 07 · HPT-TCKT-QTTT001";
  return (
    <View style={styles.headerRow}>
      <View style={styles.companyCol}>
        <Text style={styles.companyName}>{HOPPHAT_COMPANY_HEADER.legalName}</Text>
        <Text style={styles.companySub}>Địa chỉ: {HOPPHAT_COMPANY_HEADER.address}</Text>
        <Text style={styles.companySub}>
          MST: {HOPPHAT_COMPANY_HEADER.taxCode} · Hotline: {HOPPHAT_COMPANY_HEADER.hotline}
        </Text>
      </View>
      <View style={styles.metaCol}>
        <Text style={styles.metaBadge}>{appendixName}</Text>
        <Text style={styles.metaSmall}>Số CT: {documentCode}</Text>
        <Text style={styles.metaSmall}>Ngày lập: {formatVnDate(date)}</Text>
      </View>
    </View>
  );
}

function HsttOfficialDocument({ payload }: { payload: BaseHsttPdfPayload }) {
  const rank = getFinanceRank(payload.profile.rankId as FinanceRankId);
  const { budget } = payload;

  if (payload.kind === "PL07") {
    return (
      <Document>
        <Page size="A4" style={styles.page}>
          <CompanyHeader kind="PL07" documentCode={payload.documentCode} date={payload.date} />

          <View style={styles.titleBlock}>
            <Text style={styles.docTitle}>GIẤY ĐI ĐƯỜNG</Text>
            <Text style={styles.docSubtitle}>(Xác nhận lịch trình công tác thực tế tại nhà máy / khách hàng)</Text>
          </View>

          <View style={styles.infoBox}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Cấp cho Ông / Bà:</Text>
              <Text style={styles.infoValue}>{payload.profile.fullName}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Mã nhân viên / Cấp bậc:</Text>
              <Text style={styles.infoValue}>
                {payload.profile.employeeCode || "Chưa nhập mã NV"} · {rank.label}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Phòng ban:</Text>
              <Text style={styles.infoValue}>{payload.profile.department}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Nơi đến công tác:</Text>
              <Text style={styles.infoValue}>{payload.destination || "............................................"}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Nội dung công tác:</Text>
              <Text style={styles.infoValue}>{payload.purpose || "Hỗ trợ kỹ thuật máy tách màu tại nhà máy khách hàng"}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Thời gian dự kiến:</Text>
              <Text style={styles.infoValue}>
                Từ {formatVnDate(payload.fromDate)} đến {formatVnDate(payload.toDate)} ({payload.days} ngày / {payload.nights} đêm)
              </Text>
            </View>
          </View>

          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={{ width: "22%" }}>Nơi đi / Nơi đến</Text>
              <Text style={{ width: "16%" }}>Ngày đến</Text>
              <Text style={{ width: "16%" }}>Ngày đi</Text>
              <Text style={{ width: "46%" }}>Xác nhận của đơn vị đến công tác (Ký, ghi rõ họ tên &amp; đóng dấu)</Text>
            </View>
            {[
              { place: "VP Công ty Hợp Phát (Xuất phát)", d1: formatVnDate(payload.fromDate), d2: "" },
              { place: payload.destination || "Nhà máy khách hàng", d1: formatVnDate(payload.fromDate), d2: formatVnDate(payload.toDate) },
              { place: "Cơ sở lưu trú / Điểm đến bổ sung", d1: "", d2: "" },
              { place: "VP Công ty Hợp Phát (Về lại)", d1: "", d2: formatVnDate(payload.toDate) },
            ].map((row, idx) => (
              <View key={idx} style={[styles.tableRow, { minHeight: 54 }]}>
                <Text style={{ width: "22%" }}>{row.place}</Text>
                <Text style={{ width: "16%" }}>{row.d1}</Text>
                <Text style={{ width: "16%" }}>{row.d2}</Text>
                <Text style={{ width: "46%", color: "#94a3b8" }}>................................................................</Text>
              </View>
            ))}
          </View>

          <View style={styles.warnBox}>
            <Text>
              Lưu ý HPT-TCKT-QTTT001: Nộp kèm PL07 có đóng dấu xác nhận khi hoàn ứng trong vòng 15 ngày làm việc sau kết thúc chuyến đi (tối đa 30 ngày từ ngày nhận tạm ứng).
            </Text>
          </View>

          <View style={styles.sigGrid}>
            <View style={styles.sigCol}>
              <Text style={styles.sigTitle}>Người đi công tác</Text>
              <Text style={styles.sigSub}>(Ký, ghi rõ họ tên)</Text>
              <View style={styles.sigSpace} />
              <Text style={styles.sigName}>{payload.profile.fullName}</Text>
            </View>
            <View style={styles.sigCol}>
              <Text style={styles.sigTitle}>Trưởng bộ phận</Text>
              <Text style={styles.sigSub}>(Ký, ghi rõ họ tên)</Text>
              <View style={styles.sigSpace} />
            </View>
            <View style={styles.sigCol}>
              <Text style={styles.sigTitle}>Giám đốc / Người duyệt</Text>
              <Text style={styles.sigSub}>(Ký tên, đóng dấu)</Text>
              <View style={styles.sigSpace} />
            </View>
          </View>
        </Page>
      </Document>
    );
  }

  const isPl04 = payload.kind === "PL04";
  const titleText = isPl04
    ? "GIẤY ĐỀ NGHỊ TẠM ỨNG CÔNG TÁC PHÍ (ĐNTU-CTP)"
    : "GIẤY ĐỀ NGHỊ THANH TOÁN TẠM ỨNG CÔNG TÁC PHÍ (ĐNTTTU-CTP)";

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <CompanyHeader kind={payload.kind} documentCode={payload.documentCode} date={payload.date} />

        <View style={styles.titleBlock}>
          <Text style={styles.docTitle}>{titleText}</Text>
          <Text style={styles.docSubtitle}>
            Áp dụng Quy chế Tài chính 003/TCKT &amp; Quy định HSTT HPT-TCKT-QTTT001 (hiệu lực 01/07/2026)
          </Text>
        </View>

        <View style={styles.infoBox}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Người đề nghị:</Text>
            <Text style={styles.infoValue}>
              {payload.profile.fullName} ({payload.profile.employeeCode || "Chưa nhập mã NV"})
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Phòng ban / Cấp bậc:</Text>
            <Text style={styles.infoValue}>
              {payload.profile.department} · {rank.label}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Địa điểm công tác:</Text>
            <Text style={styles.infoValue}>{payload.destination || "............................................"}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Nội dung / Lý do:</Text>
            <Text style={styles.infoValue}>{payload.purpose || "Công tác kỹ thuật hiện trường Hợp Phát"}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Thời gian công tác:</Text>
            <Text style={styles.infoValue}>
              {formatVnDate(payload.fromDate)} → {formatVnDate(payload.toDate)} ({payload.days} ngày · {payload.nights} đêm)
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Thẩm quyền phê duyệt:</Text>
            <Text style={styles.infoValue}>
              {budget.approvalAuthority} ({budget.approvalRangeLabel})
            </Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.colStt}>STT</Text>
            <Text style={styles.colDesc}>Khoản mục chi phí</Text>
            <Text style={styles.colNote}>Định mức / Diễn giải</Text>
            <Text style={styles.colAmt}>Thành tiền</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={styles.colStt}>1</Text>
            <Text style={styles.colDesc}>Phụ cấp công tác phí ({payload.days} ngày)</Text>
            <Text style={styles.colNote}>
              {budget.overnightEligible ? budget.perDiemUnitLabel : "Không qua đêm (0đ)"}
            </Text>
            <Text style={styles.colAmt}>{formatVndCurrency(budget.perDiemTotalVnd)}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={styles.colStt}>2</Text>
            <Text style={styles.colDesc}>
              Chi phí lưu trú ({payload.nights} đêm · {payload.hasLodgingInvoice ? "có hóa đơn" : "không hóa đơn"})
            </Text>
            <Text style={styles.colNote}>Trần {formatVndCurrency(budget.lodgingCapPerNightVnd)}/đêm</Text>
            <Text style={styles.colAmt}>{formatVndCurrency(budget.lodgingTotalApprovedVnd)}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={styles.colStt}>3</Text>
            <Text style={styles.colDesc}>Chi phí di chuyển / xăng xe / vé</Text>
            <Text style={styles.colNote}>Theo chứng từ</Text>
            <Text style={styles.colAmt}>{formatVndCurrency(budget.transportVnd)}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={styles.colStt}>4</Text>
            <Text style={styles.colDesc}>Chi phí công tác khác (nếu có)</Text>
            <Text style={styles.colNote}>Kèm hóa đơn hợp lệ</Text>
            <Text style={styles.colAmt}>{formatVndCurrency(budget.otherExpenseVnd)}</Text>
          </View>
          <View style={styles.tableRowLast}>
            <Text style={styles.colStt} />
            <Text style={styles.colDesc}>TỔNG CỘNG {isPl04 ? "ĐỀ NGHỊ TẠM ỨNG" : "QUYẾT TOÁN THỰC CHI"}</Text>
            <Text style={styles.colNote} />
            <Text style={styles.colAmt}>{formatVndCurrency(budget.grandTotalVnd)}</Text>
          </View>
          {!isPl04 ? (
            <>
              <View style={styles.tableRow}>
                <Text style={styles.colStt} />
                <Text style={styles.colDesc}>Số tiền đã tạm ứng trước đó</Text>
                <Text style={styles.colNote} />
                <Text style={styles.colAmt}>{formatVndCurrency(budget.advancedAmountVnd)}</Text>
              </View>
              <View style={styles.tableRowLast}>
                <Text style={styles.colStt} />
                <Text style={styles.colDesc}>
                  {budget.settlementDeltaVnd >= 0 ? "CHÊNH LỆCH CÔNG TY CHI BỔ SUNG" : "CHÊNH LỆCH NHÂN VIÊN HOÀN TRẢ QUỸ"}
                </Text>
                <Text style={styles.colNote} />
                <Text style={styles.colAmt}>{formatVndCurrency(Math.abs(budget.settlementDeltaVnd))}</Text>
              </View>
            </>
          ) : null}
        </View>

        <Text style={styles.amountWords}>
          Bằng chữ: {docSoTienTiengViet(isPl04 ? budget.grandTotalVnd : Math.abs(budget.settlementDeltaVnd || budget.grandTotalVnd))}
        </Text>

        {budget.warnings.length > 0 ? (
          <View style={styles.warnBox}>
            {budget.warnings.map((w, i) => (
              <Text key={i}>• {w}</Text>
            ))}
          </View>
        ) : null}

        <View style={styles.warnBox}>
          <Text>
            Nhắc mốc HPT-TCKT-QTTT001: Chốt hồ sơ trước 12h00 Thứ 5 → Chi tiền Thứ 3 tuần sau · Hạn nộp 15 ngày LV · Hoàn ứng tối đa 30 ngày kẻo trừ lương.
          </Text>
        </View>

        <View style={styles.sigGrid}>
          <View style={styles.sigCol}>
            <Text style={styles.sigTitle}>Người đề nghị</Text>
            <Text style={styles.sigSub}>(Ký, ghi rõ họ tên)</Text>
            <View style={styles.sigSpace} />
            <Text style={styles.sigName}>{payload.profile.fullName}</Text>
          </View>
          <View style={styles.sigCol}>
            <Text style={styles.sigTitle}>Trưởng bộ phận</Text>
            <Text style={styles.sigSub}>(Kiểm tra &amp; duyệt)</Text>
            <View style={styles.sigSpace} />
          </View>
          <View style={styles.sigCol}>
            <Text style={styles.sigTitle}>{budget.approvalAuthority}</Text>
            <Text style={styles.sigSub}>(Phê duyệt chi)</Text>
            <View style={styles.sigSpace} />
          </View>
        </View>
      </Page>
    </Document>
  );
}

export async function exportBaseHsttPdf(
  payload: BaseHsttPdfPayload,
  onSaved?: (info: PdfExportResult) => void,
): Promise<PdfExportResult> {
  ensureHptVietnameseFont();
  const blob = await pdf(<HsttOfficialDocument payload={payload} />).toBlob();
  return exportPdfFile(blob, {
    modelCode: `${payload.kind}_${payload.profile.employeeCode || "HPT"}`,
    title: `${payload.kind} — ${payload.documentCode}`,
    subtitle: payload.destination || "Hồ sơ công tác phí Hợp Phát",
    onSaved,
  });
}
