import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import baseWorkflows from "@/data/base-workflows.json";
import type { FieldReport, GuidedPhotoRecord } from "@/types/contracts";
import { DEFAULT_TECHNICIAN_NAME } from "@/lib/db";

let registeredFontBase: string | null = null;

/**
 * Đăng ký font DejaVuSans tiếng Việt cho @react-pdf/renderer.
 * Mặc định lấy từ origin trình duyệt; có thể truyền `fontBaseDir` (vd. đường dẫn thư mục local trong unit test Node).
 */
export function ensureFieldReportVietnameseFont(fontBaseDir?: string): void {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const resolvedBase = (fontBaseDir ?? `${origin}${basePath}/fonts`).replace(/\/+$/, "");
  if (registeredFontBase === resolvedBase) return;
  Font.register({
    family: "DejaVuVN",
    fonts: [
      { src: `${resolvedBase}/DejaVuSans.ttf`, fontWeight: "normal" },
      { src: `${resolvedBase}/DejaVuSans-Bold.ttf`, fontWeight: "bold" },
    ],
  });
  registeredFontBase = resolvedBase;
}

function getDefaultLogoSrc(): string | null {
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

const styles = StyleSheet.create({
  page: {
    fontFamily: "DejaVuVN",
    fontSize: 10,
    paddingTop: 28,
    paddingBottom: 42,
    paddingHorizontal: 30,
    color: "#0f172a",
    lineHeight: 1.45,
  },
  headerBox: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "#0056b3",
    paddingBottom: 10,
    marginBottom: 14,
  },
  logoImg: {
    width: 72,
    height: 36,
    objectFit: "contain",
    marginRight: 10,
  },
  headerText: {
    flex: 1,
  },
  companyTitle: {
    fontSize: 12.5,
    fontWeight: "bold",
    color: "#0056b3",
  },
  companyMeta: {
    fontSize: 8.5,
    color: "#334155",
    marginTop: 2,
  },
  reportTitle: {
    fontSize: 14,
    fontWeight: "bold",
    textAlign: "center",
    marginVertical: 10,
    color: "#0f172a",
  },
  metaGrid: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 8,
    marginBottom: 12,
    backgroundColor: "#f8fafc",
  },
  metaRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  metaLabel: {
    width: "32%",
    fontWeight: "bold",
    color: "#334155",
  },
  metaValue: {
    width: "68%",
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "bold",
    marginTop: 4,
    marginBottom: 6,
    color: "#0056b3",
  },
  fieldRow: {
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 5,
  },
  fieldLabel: {
    fontWeight: "bold",
    fontSize: 9.5,
    color: "#1e293b",
  },
  fieldVal: {
    fontSize: 10,
    marginTop: 2,
  },
  photoSection: {
    marginTop: 14,
  },
  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  photoCard: {
    width: "48.5%",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 6,
    marginBottom: 10,
    backgroundColor: "#f8fafc",
  },
  photoImg: {
    width: "100%",
    height: 120,
    objectFit: "contain",
    backgroundColor: "#ffffff",
  },
  photoLabel: {
    marginTop: 4,
    fontWeight: "bold",
    fontSize: 8.5,
    color: "#0f172a",
  },
  photoFileName: {
    marginTop: 1,
    fontSize: 7.5,
    color: "#475569",
  },
  sigContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
    paddingTop: 10,
  },
  sigBox: {
    width: "46%",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 8,
    alignItems: "center",
  },
  sigTitle: {
    fontWeight: "bold",
    fontSize: 10,
    marginBottom: 6,
  },
  sigImg: {
    width: 150,
    height: 56,
    objectFit: "contain",
  },
  sigPlaceholder: {
    height: 56,
    justifyContent: "center",
    color: "#94a3b8",
    fontSize: 8.5,
  },
  sigName: {
    marginTop: 6,
    fontWeight: "bold",
    fontSize: 9.5,
  },
  footer: {
    position: "absolute",
    bottom: 16,
    left: 30,
    right: 30,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#cbd5e1",
    paddingTop: 5,
    fontSize: 7.8,
    color: "#64748b",
  },
});

export interface FieldReportPdfOptions {
  /** Ảnh hiện trường chụp theo hạng mục dự án (đính kèm tự động cuối biên bản). */
  photos?: GuidedPhotoRecord[];
  /** Ghi đè đường dẫn logo (null = bỏ logo, undefined = tự lấy logo công ty trên trình duyệt). */
  logoSrc?: string | null;
  /** Ghi đè thư mục font DejaVuSans (dùng cho test Node/SSR). */
  fontBaseDir?: string;
}

export function buildFieldReportPdfDocument(
  report: FieldReport,
  fieldLabels: { id: string; label: string }[],
  opts: FieldReportPdfOptions = {},
) {
  ensureFieldReportVietnameseFont(opts.fontBaseDir);
  const logoSrc = opts.logoSrc === undefined ? getDefaultLogoSrc() : opts.logoSrc;
  const validPhotos = (opts.photos ?? []).filter((p) => isRenderableImageSrc(p.dataUrl));

  return (
    <Document title={`${report.title} - ${report.projectCode || "HP"}`} author={baseWorkflows.company.legalName}>
      <Page size="A4" style={styles.page}>
        {/* Hopphat Corporate Header */}
        <View style={styles.headerBox}>
          {isRenderableImageSrc(logoSrc) ? <Image src={logoSrc} style={styles.logoImg} /> : null}
          <View style={styles.headerText}>
            <Text style={styles.companyTitle}>{baseWorkflows.company.legalName.toUpperCase()}</Text>
            <Text style={styles.companyMeta}>Địa chỉ: {baseWorkflows.company.address}</Text>
            <Text style={styles.companyMeta}>
              MST: {baseWorkflows.company.taxCode} · Website: {baseWorkflows.company.website} · Email:{" "}
              {baseWorkflows.company.email}
            </Text>
          </View>
        </View>

        <Text style={styles.reportTitle}>{report.title.toUpperCase()}</Text>

        {/* Project & Machine Metadata */}
        <View style={styles.metaGrid}>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Mã dự án / Ngày lập:</Text>
            <Text style={styles.metaValue}>
              {report.projectCode || "—"} — Ngày {report.date || "—"}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Khách hàng:</Text>
            <Text style={styles.metaValue}>{report.customerName || "—"}</Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Địa chỉ lắp đặt:</Text>
            <Text style={styles.metaValue}>{report.customerAddress || "—"}</Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Model máy / Số Serial:</Text>
            <Text style={styles.metaValue}>
              {report.modelCode || "—"} {report.serial ? `— S/N: ${report.serial}` : ""}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Họ và tên Kỹ sư Hợp Phát:</Text>
            <Text style={styles.metaValue}>{report.technicianName || DEFAULT_TECHNICIAN_NAME}</Text>
          </View>
        </View>

        {/* Report Content Fields */}
        <Text style={styles.sectionTitle}>NỘI DUNG GHI NHẬN HIỆN TRƯỜNG</Text>
        <View>
          {fieldLabels.map((f) => {
            const raw = report.values[f.id];
            const text =
              raw === null || raw === undefined || raw === ""
                ? "—"
                : typeof raw === "boolean"
                  ? raw
                    ? "Đạt / Có"
                    : "Không"
                  : String(raw);
            return (
              <View key={f.id} style={styles.fieldRow} wrap={false}>
                <Text style={styles.fieldLabel}>{f.label}:</Text>
                <Text style={styles.fieldVal}>{text}</Text>
              </View>
            );
          })}
        </View>

        {/* Optional Guided Field Photos Grid */}
        {validPhotos.length > 0 ? (
          <View style={styles.photoSection}>
            <Text style={styles.sectionTitle}>
              HÌNH ẢNH HIỆN TRƯỜNG ĐÍNH KÈM ({validPhotos.length} ảnh)
            </Text>
            <View style={styles.photoGrid}>
              {validPhotos.map((photo) => (
                <View key={photo.id} style={styles.photoCard} wrap={false}>
                  <Image src={photo.dataUrl} style={styles.photoImg} />
                  <Text style={styles.photoLabel}>{photo.slotLabel}</Text>
                  <Text style={styles.photoFileName}>{photo.fileName}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* 2-Party Signatures (keep unsplit across page breaks) */}
        <View style={styles.sigContainer} wrap={false}>
          <View style={styles.sigBox}>
            <Text style={styles.sigTitle}>KỸ SƯ DỊCH VỤ HỢP PHÁT</Text>
            {isRenderableImageSrc(report.engineerSignatureDataUrl) ? (
              <Image src={report.engineerSignatureDataUrl} style={styles.sigImg} />
            ) : (
              <View style={styles.sigPlaceholder}>
                <Text>(Chưa ký)</Text>
              </View>
            )}
            <Text style={styles.sigName}>{report.technicianName || DEFAULT_TECHNICIAN_NAME}</Text>
          </View>

          <View style={styles.sigBox}>
            <Text style={styles.sigTitle}>ĐẠI DIỆN KHÁCH HÀNG</Text>
            {isRenderableImageSrc(report.customerSignatureDataUrl) ? (
              <Image src={report.customerSignatureDataUrl} style={styles.sigImg} />
            ) : (
              <View style={styles.sigPlaceholder}>
                <Text>(Chưa ký)</Text>
              </View>
            )}
            <Text style={styles.sigName}>{report.customerRepName || "Đại diện nghiệm thu"}</Text>
          </View>
        </View>

        {/* Fixed Page Footer */}
        <View style={styles.footer} fixed>
          <Text>Hopphat TechOps Pro · {report.projectCode || "Biên bản hiện trường"}</Text>
          <Text render={({ pageNumber, totalPages }) => `Trang ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function generateFieldReportPdfBlob(
  report: FieldReport,
  fieldLabels: { id: string; label: string }[],
  opts: FieldReportPdfOptions = {},
): Promise<Blob> {
  const doc = buildFieldReportPdfDocument(report, fieldLabels, opts);
  return pdf(doc).toBlob();
}
