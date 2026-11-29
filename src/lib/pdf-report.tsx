import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import baseWorkflows from "@/data/base-workflows.json";
import type { FieldReport } from "@/types/contracts";
import { DEFAULT_TECHNICIAN_NAME } from "@/lib/db";

let fontRegistered = false;

function ensureVietnameseFont() {
  if (fontRegistered) return;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  Font.register({
    family: "DejaVuVN",
    fonts: [
      { src: `${origin}${basePath}/fonts/DejaVuSans.ttf`, fontWeight: "normal" },
      { src: `${origin}${basePath}/fonts/DejaVuSans-Bold.ttf`, fontWeight: "bold" },
    ],
  });
  fontRegistered = true;
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "DejaVuVN",
    fontSize: 10,
    padding: 30,
    color: "#0f172a",
    lineHeight: 1.45,
  },
  headerBox: {
    borderBottomWidth: 2,
    borderBottomColor: "#0b4ea2",
    paddingBottom: 10,
    marginBottom: 14,
  },
  companyTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#0b4ea2",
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
    marginBottom: 6,
    color: "#0b4ea2",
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
  sigContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 22,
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
});

export async function generateFieldReportPdfBlob(
  report: FieldReport,
  fieldLabels: { id: string; label: string }[],
): Promise<Blob> {
  ensureVietnameseFont();

  const doc = (
    <Document title={`${report.title} - ${report.projectCode}`} author={baseWorkflows.company.legalName}>
      <Page size="A4" style={styles.page}>
        {/* Hopphat Corporate Header */}
        <View style={styles.headerBox}>
          <Text style={styles.companyTitle}>{baseWorkflows.company.legalName.toUpperCase()}</Text>
          <Text style={styles.companyMeta}>
            Địa chỉ: {baseWorkflows.company.address}
          </Text>
          <Text style={styles.companyMeta}>
            MST: {baseWorkflows.company.taxCode} · Website: {baseWorkflows.company.website} · Email:{" "}
            {baseWorkflows.company.email}
          </Text>
        </View>

        <Text style={styles.reportTitle}>{report.title.toUpperCase()}</Text>

        {/* Project & Machine Metadata */}
        <View style={styles.metaGrid}>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Mã dự án / Ngày lập:</Text>
            <Text style={styles.metaValue}>
              {report.projectCode} — Ngày {report.date}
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
              {report.modelCode} {report.serial ? `— S/N: ${report.serial}` : ""}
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
              <View key={f.id} style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>{f.label}:</Text>
                <Text style={styles.fieldVal}>{text}</Text>
              </View>
            );
          })}
        </View>

        {/* 2-Party Signatures */}
        <View style={styles.sigContainer}>
          <View style={styles.sigBox}>
            <Text style={styles.sigTitle}>KỸ SƯ DỊCH VỤ HỢP PHÁT</Text>
            {report.engineerSignatureDataUrl ? (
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
            {report.customerSignatureDataUrl ? (
              <Image src={report.customerSignatureDataUrl} style={styles.sigImg} />
            ) : (
              <View style={styles.sigPlaceholder}>
                <Text>(Chưa ký)</Text>
              </View>
            )}
            <Text style={styles.sigName}>{report.customerRepName || "Đại diện nghiệm thu"}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );

  return pdf(doc).toBlob();
}
