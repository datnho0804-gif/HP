"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import officialForms from "@/data/hpt-official-forms.json";
import baseWorkflows from "@/data/base-workflows.json";
import {
  buildBaseHrmTitle,
  buildHsttDocumentCode,
  countBusinessDaysInclusive,
  createDefaultCtpLines,
  createDefaultGeneralLines,
  evaluateHsttForm,
  formatDateVn,
  formatVnd,
  getJobLevelPolicy,
  toIsoDateInput,
} from "@/lib/hpt-hrm-hstt";
import {
  DEFAULT_BANK_ACCOUNT_NAME,
  SETTING_KEYS,
  getDb,
  getSetting,
  newId,
  nowIso,
  resolveTechnicianName,
  setSetting,
} from "@/lib/db";
import { exportPdfFile, type PdfExportResult } from "@/lib/native-pdf-export";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { SignaturePadCanvas } from "@/components/reports/SignaturePadCanvas";
import type {
  HptHrmFormId,
  HptHsttFormId,
  HptJobLevelId,
  HptOfficialFormId,
  HptOfficialFormRecord,
  HptPaymentMethod,
  HsttExpenseLine,
  TravelLegRow,
} from "@/types/contracts";

interface Props {
  defaultEmployeeName: string;
  defaultProjectCode: string;
  defaultCustomerName: string;
  defaultCustomerAddress: string;
  sharedEngineerSignature: string | null;
  onPdfExported: (result: PdfExportResult) => void;
}

export function HptHrmHsttWorkbench({
  defaultEmployeeName,
  defaultProjectCode,
  defaultCustomerName,
  defaultCustomerAddress,
  sharedEngineerSignature,
  onPdfExported,
}: Props) {
  const { confirmFileShare } = useBaseActionConfirm();
  const todayIso = useMemo(() => toIsoDateInput(new Date()), []);
  const todayVn = useMemo(() => formatDateVn(todayIso), [todayIso]);

  const [activeCategory, setActiveCategory] = useState<"hstt" | "hrm">("hstt");
  const [selectedFormId, setSelectedFormId] = useState<HptOfficialFormId>("dntttu-ctp");
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  // Employee persistent profile
  const [employeeName, setEmployeeName] = useState(resolveTechnicianName(defaultEmployeeName));
  const [employeeCode, setEmployeeCode] = useState("260116");
  const [department, setDepartment] = useState("Phòng Kỹ thuật");
  const [positionTitle, setPositionTitle] = useState("Kỹ sư Kỹ thuật Hiện trường");
  const [jobLevelId, setJobLevelId] = useState<HptJobLevelId>("nhan-vien");

  // Bank info (persistent)
  const [bankAccountName, setBankAccountName] = useState(
    defaultEmployeeName && defaultEmployeeName !== "KS. Trần Minh Hợp Phát"
      ? defaultEmployeeName.replace(/^ks\.?\s*/i, "").toUpperCase()
      : DEFAULT_BANK_ACCOUNT_NAME,
  );
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankName, setBankName] = useState("");

  // HSTT header & voucher fields
  const [createdDateIso, setCreatedDateIso] = useState(todayIso);
  const [projectName, setProjectName] = useState(defaultCustomerName || "Lắp đặt & Hiệu chỉnh máy tách màu");
  const [projectCode, setProjectCode] = useState(defaultProjectCode || "HP26-BP01");
  const [deptCostCenter, setDeptCostCenter] = useState("Phòng Kỹ thuật");
  const [budgetCode, setBudgetCode] = useState("KT-2026");
  const [paymentDueDateIso, setPaymentDueDateIso] = useState(todayIso);
  const [advanceVoucherNo, setAdvanceVoucherNo] = useState("");
  const [advanceAmountVnd, setAdvanceAmountVnd] = useState<number>(2000000);
  const [paymentMethod, setPaymentMethod] = useState<HptPaymentMethod>("chuyen-khoan");

  // Business trip & QĐ / Giấy đi đường fields
  const [decisionSeq, setDecisionSeq] = useState("01");
  const [decisionNumberRef, setDecisionNumberRef] = useState("01/26/HPT/QĐ");
  const [decisionDateIso, setDecisionDateIso] = useState(todayIso);
  const [fromDateIso, setFromDateIso] = useState(todayIso);
  const [toDateIso, setToDateIso] = useState(todayIso);
  const [destinationOrg, setDestinationOrg] = useState(defaultCustomerName || "Nhà máy Điều Bình Phước");
  const [destinationAddress, setDestinationAddress] = useState(defaultCustomerAddress || "KCN Bắc Đồng Phú, Bình Phước");
  const [vehicleType, setVehicleType] = useState("Xe Công ty / Xe khách");
  const [purposeOrContent, setPurposeOrContent] = useState(
    "Lắp đặt, chạy thử, hiệu chỉnh và nghiệm thu máy tách màu Hợp Phát tại nhà máy khách hàng",
  );
  const [approvedAmountNote, setApprovedAmountNote] = useState("");

  // Expense lines (separate buffers for CTP vs General so switching forms keeps user edits)
  const [ctpLines, setCtpLines] = useState<HsttExpenseLine[]>(() =>
    createDefaultCtpLines("nhan-vien", 1, defaultProjectCode || "HP26-BP01", todayVn),
  );
  const [generalLines, setGeneralLines] = useState<HsttExpenseLine[]>(() =>
    createDefaultGeneralLines(todayVn),
  );

  // Travel legs for Phụ lục 07 (Giấy đi đường)
  const [travelLegs, setTravelLegs] = useState<TravelLegRow[]>(() => [
    {
      id: "leg-1",
      fromPlace: "VP Him Lam, TP. HCM",
      toPlace: defaultCustomerAddress || "KCN Bắc Đồng Phú, Bình Phước",
      departDate: todayIso,
      arriveDate: todayIso,
      vehicle: "Xe Công ty",
      distanceKm: "125",
      businessDays: "1",
      lodgingReason: "Lắp đặt & chạy thử máy tách màu",
    },
  ]);

  // Official Attachments Checkboxes
  const [attachments, setAttachments] = useState<string[]>([
    "Hóa đơn",
    "Giấy đi đường",
    "Quyết định công tác",
    "Phiếu đề xuất công tác",
  ]);
  const [otherAttachmentNote, setOtherAttachmentNote] = useState("");

  // Base HRM 2026 fields
  const [hrmSubType, setHrmSubType] = useState("Làm thêm hưởng lương");
  const [hrmScheduleName, setHrmScheduleName] = useState("Lịch kỹ thuật");
  const [hrmShiftMode, setHrmShiftMode] = useState<HptOfficialFormRecord["hrmShiftMode"]>("ca-ngay");
  const [hrmStartTime, setHrmStartTime] = useState("17:30");
  const [hrmEndTime, setHrmEndTime] = useState("20:30");
  const [hrmOvernight, setHrmOvernight] = useState(false);
  const [hrmLateEarlyMinutes, setHrmLateEarlyMinutes] = useState(30);
  const [hrmDirectManager, setHrmDirectManager] = useState("Trưởng phòng Kỹ thuật");
  const [hrmHrFollower, setHrmHrFollower] = useState("Phòng Hành chính Nhân sự (HCNS)");

  // Signature, notice & checklist state
  const [requesterSig, setRequesterSig] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [checkedChecklist, setCheckedChecklist] = useState<Record<number, boolean>>({ 0: true, 1: true });

  // Load saved employee profile from Dexie settings once
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const db = getDb();
        const [savedName, savedCode, savedDept, savedPos, savedLvl, savedAccName, savedAccNum, savedBank] =
          await Promise.all([
            getSetting<string>(db, SETTING_KEYS.technicianName, ""),
            getSetting<string>(db, SETTING_KEYS.employeeCode, ""),
            getSetting<string>(db, SETTING_KEYS.employeeDepartment, ""),
            getSetting<string>(db, SETTING_KEYS.employeePosition, ""),
            getSetting<string>(db, SETTING_KEYS.employeeJobLevel, ""),
            getSetting<string>(db, SETTING_KEYS.employeeBankAccountName, ""),
            getSetting<string>(db, SETTING_KEYS.employeeBankAccountNumber, ""),
            getSetting<string>(db, SETTING_KEYS.employeeBankName, ""),
          ]);
        if (!active) return;
        setEmployeeName(resolveTechnicianName(savedName));
        if (savedCode) setEmployeeCode(savedCode);
        if (savedDept) {
          setDepartment(savedDept);
          setDeptCostCenter(savedDept);
        }
        if (savedPos) setPositionTitle(savedPos);
        if (savedLvl) setJobLevelId(savedLvl as HptJobLevelId);
        if (savedAccName && savedAccName.trim().toUpperCase() !== "TRẦN MINH HỢP PHÁT") {
          setBankAccountName(savedAccName);
        } else {
          setBankAccountName(DEFAULT_BANK_ACCOUNT_NAME);
        }
        if (savedAccNum) setBankAccountNumber(savedAccNum);
        if (savedBank) setBankName(savedBank);
      } catch {
        // Ignore in SSR
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Inherit shared engineer signature from section 1 if requester hasn't drawn separately
  const effectiveSignature = requesterSig ?? sharedEngineerSignature;

  // Saved official HRM/HSTT records from Dexie
  const savedRecords = useLiveQuery(async () => {
    try {
      return await getDb().hrmHsttRecords.orderBy("updatedAt").reverse().toArray();
    } catch {
      return [] as HptOfficialFormRecord[];
    }
  }, []);

  const businessDaysCount = useMemo(
    () => countBusinessDaysInclusive(fromDateIso, toDateIso),
    [fromDateIso, toDateIso],
  );

  const activePolicy = useMemo(() => getJobLevelPolicy(jobLevelId), [jobLevelId]);

  const activeHsttMeta = useMemo(
    () => officialForms.hsttForms.find((f) => f.id === selectedFormId) ?? officialForms.hsttForms[0]!,
    [selectedFormId],
  );
  const activeHrmMeta = useMemo(
    () => officialForms.hrmForms.find((f) => f.id === selectedFormId) ?? officialForms.hrmForms[0]!,
    [selectedFormId],
  );

  const isCtpForm = selectedFormId === "dntu-ctp" || selectedFormId === "dntttu-ctp";
  const isPaymentTableForm =
    selectedFormId === "dntt" ||
    selectedFormId === "dntu-oh" ||
    selectedFormId === "dntttu-oh" ||
    isCtpForm;

  const currentExpenseLines = isCtpForm ? ctpLines : generalLines;

  // Live official code (HSTT) or official title (Base HRM)
  const officialDocumentCode = useMemo(() => {
    if (activeCategory === "hrm") {
      return buildBaseHrmTitle({
        formId: selectedFormId as HptHrmFormId,
        employeeName,
        department,
        subType: hrmSubType,
        date: fromDateIso || createdDateIso,
      });
    }
    return buildHsttDocumentCode(
      selectedFormId as HptHsttFormId,
      employeeCode,
      createdDateIso,
      decisionSeq,
    );
  }, [
    activeCategory,
    selectedFormId,
    employeeName,
    department,
    hrmSubType,
    fromDateIso,
    createdDateIso,
    employeeCode,
    decisionSeq,
  ]);

  const hsttEvaluation = useMemo(() => {
    if (!isPaymentTableForm) return null;
    return evaluateHsttForm({
      formId: selectedFormId as HptHsttFormId,
      lines: currentExpenseLines,
      advanceAmountVnd,
      jobLevelId,
      businessDaysCount,
      paymentMethod,
    });
  }, [
    isPaymentTableForm,
    selectedFormId,
    currentExpenseLines,
    advanceAmountVnd,
    jobLevelId,
    businessDaysCount,
    paymentMethod,
  ]);

  function handleSelectCategory(cat: "hstt" | "hrm") {
    setActiveCategory(cat);
    setEditingRecordId(null);
    setStatusNotice(null);
    if (cat === "hstt") {
      setSelectedFormId("dntttu-ctp");
    } else {
      setSelectedFormId("hrm-ot");
      setHrmSubType(officialForms.hrmForms[0]!.subTypes[0]!);
    }
  }

  function handleSelectForm(formId: HptOfficialFormId) {
    setSelectedFormId(formId);
    setEditingRecordId(null);
    setStatusNotice(null);
    if (activeCategory === "hrm") {
      const meta = officialForms.hrmForms.find((f) => f.id === formId);
      if (meta && meta.subTypes.length > 0) {
        setHrmSubType(meta.subTypes[0]!);
      }
      if (formId === "hrm-vang-mat") {
        setHrmShiftMode("theo-gio");
      } else {
        setHrmShiftMode("ca-ngay");
      }
    } else {
      const meta = officialForms.hsttForms.find((f) => f.id === formId);
      if (meta) {
        // Default relevant attachments per Phụ lục
        if (formId === "dntt") setAttachments(["Hóa đơn GTGT", "Biên bản nghiệm thu, giao nhận"]);
        else if (formId === "dntu-oh") setAttachments(["Phiếu đề xuất"]);
        else if (formId === "dntttu-oh") setAttachments(["Hóa đơn GTGT", "Phiếu thu/chứng từ thanh toán"]);
        else if (formId === "dntu-ctp") setAttachments(["Quyết định công tác", "Phiếu đề xuất công tác"]);
        else if (formId === "dntttu-ctp")
          setAttachments(["Hóa đơn", "Giấy đi đường", "Quyết định công tác", "Phiếu đề xuất công tác"]);
      }
    }
  }

  function handleAutoFillPerDiem() {
    const amount = activePolicy.domesticPerDiemVnd * businessDaysCount;
    setCtpLines((prev) =>
      prev.map((line) =>
        line.categoryKey === "phu-cap-ctp" && line.id === "ctp-1"
          ? {
              ...line,
              description: `Phụ cấp công tác phí (${businessDaysCount} ngày × ${formatVnd(activePolicy.domesticPerDiemVnd)} VNĐ — ${activePolicy.label})`,
              amountVnd: amount,
              expenseDate: formatDateVn(toDateIso),
              costGroup: "CTP",
              projectOrNote: projectCode,
            }
          : line,
      ),
    );
    setStatusNotice(
      `✓ Đã tự tính phụ cấp ${businessDaysCount} ngày × ${formatVnd(activePolicy.domesticPerDiemVnd)} VNĐ = ${formatVnd(amount)} VNĐ theo Quy chế tài chính HPT.`,
    );
  }

  function updateExpenseLine(id: string, patch: Partial<HsttExpenseLine>) {
    const updater = (prev: HsttExpenseLine[]) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row));
    if (isCtpForm) setCtpLines(updater);
    else setGeneralLines(updater);
  }

  function addCtpSubLine(categoryKey: string, categoryLabel: string) {
    setCtpLines((prev) => [
      ...prev,
      {
        id: `ctp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        categoryKey,
        categoryLabel,
        description: "",
        amountVnd: 0,
        expenseDate: formatDateVn(createdDateIso),
        invoiceNo: "",
        costGroup: "CTP",
        projectOrNote: projectCode,
      },
    ]);
  }

  function addGeneralLine() {
    setGeneralLines((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        description: "",
        amountVnd: 0,
        expenseDate: formatDateVn(createdDateIso),
        invoiceNo: "",
        costGroup: "",
        projectOrNote: "",
      },
    ]);
  }

  function removeExpenseLine(id: string) {
    if (isCtpForm) {
      setCtpLines((prev) => {
        const target = prev.find((l) => l.id === id);
        if (!target) return prev;
        const siblings = prev.filter((l) => l.categoryKey === target.categoryKey);
        if (siblings.length <= 1) {
          // Reset row instead of deleting the last row of a standard category
          return prev.map((l) =>
            l.id === id ? { ...l, description: "", amountVnd: 0, invoiceNo: "", expenseDate: "" } : l,
          );
        }
        return prev.filter((l) => l.id !== id);
      });
    } else {
      setGeneralLines((prev) => (prev.length <= 1 ? prev : prev.filter((l) => l.id !== id)));
    }
  }

  function updateTravelLeg(id: string, patch: Partial<TravelLegRow>) {
    setTravelLegs((prev) => prev.map((leg) => (leg.id === id ? { ...leg, ...patch } : leg)));
  }

  function addTravelLeg() {
    setTravelLegs((prev) => [
      ...prev,
      {
        id: `leg-${Date.now()}`,
        fromPlace: destinationAddress || destinationOrg || "",
        toPlace: "VP Him Lam, TP. HCM",
        departDate: toDateIso,
        arriveDate: toDateIso,
        vehicle: vehicleType,
        distanceKm: "",
        businessDays: "1",
        lodgingReason: "Kết thúc công tác trở về văn phòng",
      },
    ]);
  }

  function removeTravelLeg(id: string) {
    setTravelLegs((prev) => (prev.length <= 1 ? prev : prev.filter((l) => l.id !== id)));
  }

  function toggleAttachment(label: string) {
    setAttachments((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label],
    );
  }

  async function persistEmployeeProfile() {
    try {
      const db = getDb();
      await Promise.all([
        setSetting(db, SETTING_KEYS.technicianName, employeeName.trim()),
        setSetting(db, SETTING_KEYS.employeeCode, employeeCode.trim()),
        setSetting(db, SETTING_KEYS.employeeDepartment, department),
        setSetting(db, SETTING_KEYS.employeePosition, positionTitle.trim()),
        setSetting(db, SETTING_KEYS.employeeJobLevel, jobLevelId),
        setSetting(db, SETTING_KEYS.employeeBankAccountName, bankAccountName.trim()),
        setSetting(db, SETTING_KEYS.employeeBankAccountNumber, bankAccountNumber.trim()),
        setSetting(db, SETTING_KEYS.employeeBankName, bankName.trim()),
      ]);
    } catch {
      // ignore
    }
  }

  function buildOfficialRecord(): HptOfficialFormRecord {
    const now = nowIso();
    const isHrm = activeCategory === "hrm";
    return {
      id: editingRecordId ?? newId(),
      formId: selectedFormId,
      category: activeCategory,
      appendixCode: isHrm ? activeHrmMeta.group : activeHsttMeta.appendixCode,
      officialTitle: isHrm ? activeHrmMeta.officialTitle : activeHsttMeta.officialTitle,
      documentCode: officialDocumentCode,
      createdDate: formatDateVn(createdDateIso),
      employeeName: employeeName.trim(),
      employeeCode: employeeCode.trim(),
      department,
      positionTitle: positionTitle.trim(),
      jobLevelId,
      projectName: projectName.trim(),
      projectCode: projectCode.trim(),
      deptCostCenter: deptCostCenter.trim() || department,
      budgetCode: budgetCode.trim(),
      paymentDueDate: formatDateVn(paymentDueDateIso),
      advanceVoucherNo: advanceVoucherNo.trim(),
      advanceAmountVnd: Number.isFinite(advanceAmountVnd) ? advanceAmountVnd : 0,
      paymentMethod,
      bankAccountName: bankAccountName.trim() || employeeName.trim(),
      bankAccountNumber: bankAccountNumber.trim(),
      bankName: bankName.trim(),
      fromDate: formatDateVn(fromDateIso),
      toDate: formatDateVn(toDateIso),
      businessDaysCount,
      destinationOrg: destinationOrg.trim(),
      destinationAddress: destinationAddress.trim(),
      vehicleType: vehicleType.trim(),
      purposeOrContent: purposeOrContent.trim(),
      decisionNumber: decisionNumberRef.trim(),
      decisionDate: formatDateVn(decisionDateIso),
      approvedAmountNote: approvedAmountNote.trim(),
      expenseLines: currentExpenseLines.map((l) => ({ ...l })),
      travelLegs: travelLegs.map((l) => ({ ...l })),
      attachments: [...attachments],
      otherAttachmentNote: otherAttachmentNote.trim(),
      hrmSubType,
      hrmScheduleName,
      hrmShiftMode,
      hrmStartTime,
      hrmEndTime,
      hrmOvernight,
      hrmLateEarlyMinutes,
      hrmDirectManager: hrmDirectManager.trim(),
      hrmHrFollower: hrmHrFollower.trim(),
      requesterSignatureDataUrl: effectiveSignature,
      createdAt: now,
      updatedAt: now,
    };
  }

  async function handleSaveOffline() {
    const rec = buildOfficialRecord();
    await persistEmployeeProfile();
    await getDb().hrmHsttRecords.put(rec);
    setEditingRecordId(rec.id);
    setStatusNotice(`✓ Đã lưu hồ sơ chuẩn "${rec.officialTitle}" (${rec.documentCode}) vào máy.`);
  }

  async function handleExportOfficialPdf() {
    const rec = buildOfficialRecord();
    const filePrefix =
      rec.category === "hrm"
        ? `${rec.formId.toUpperCase()}_${rec.employeeCode || "NV"}`
        : rec.documentCode.replace(/\//g, "-");

    await confirmFileShare({
      title: `Xác nhận xuất & chia sẻ PDF ${rec.appendixCode}`,
      fileName: `${filePrefix}.pdf`,
      extraLines: [
        `Biểu mẫu: ${rec.officialTitle}`,
        `Số chứng từ: ${rec.documentCode}`,
        `Nhân viên: ${rec.employeeName}`,
      ],
      action: async () => {
        setPdfBusy(true);
        setStatusNotice(null);
        try {
          await persistEmployeeProfile();
          await getDb().hrmHsttRecords.put(rec);
          setEditingRecordId(rec.id);

          const { generateHptOfficialFormPdfBlob } = await import("@/lib/pdf-hrm-hstt");
          const blob = await generateHptOfficialFormPdfBlob(rec);

          const exported = await exportPdfFile(blob, {
            modelCode: filePrefix,
            title: `${rec.officialTitle} (${rec.appendixCode})`,
            subtitle: `${rec.documentCode} · ${rec.employeeName}`,
            onSaved: (savedInfo) => {
              onPdfExported(savedInfo);
              setStatusNotice(
                `✓ Đã xuất PDF form chuẩn Hợp Phát tại: ${savedInfo.displayPath} (${savedInfo.sizeKb} KB).`,
              );
            },
          });

          onPdfExported(exported);
          if (exported.shareWarning) {
            setStatusNotice(
              `✓ Đã lưu PDF tại: ${exported.displayPath} (${exported.sizeKb} KB). Mở chia sẻ không thành công: ${exported.shareWarning}`,
            );
          }
        } catch (err) {
          setStatusNotice(
            `[!] Lỗi xuất PDF form chuẩn: ${err instanceof Error ? err.message : "Không xác định"}`,
          );
        } finally {
          setPdfBusy(false);
        }
      },
    });
  }

  function handleTransferDecisionToTravelOrder() {
    setDecisionNumberRef(officialDocumentCode);
    setDecisionDateIso(createdDateIso);
    setTravelLegs([
      {
        id: "leg-go",
        fromPlace: "VP Him Lam, TP. HCM",
        toPlace: [destinationOrg, destinationAddress].filter(Boolean).join(" — "),
        departDate: fromDateIso,
        arriveDate: fromDateIso,
        vehicle: vehicleType,
        distanceKm: "",
        businessDays: String(businessDaysCount),
        lodgingReason: purposeOrContent,
      },
    ]);
    setSelectedFormId("giay-di-duong");
    setStatusNotice(`✓ Đã chuyển số QĐ "${officialDocumentCode}" & lịch công tác sang Giấy đi đường (Phụ lục 07).`);
  }

  function handleLoadRecord(rec: HptOfficialFormRecord) {
    setActiveCategory(rec.category);
    setSelectedFormId(rec.formId);
    setEditingRecordId(rec.id);
    setEmployeeName(rec.employeeName);
    setEmployeeCode(rec.employeeCode);
    setDepartment(rec.department);
    setPositionTitle(rec.positionTitle);
    setJobLevelId(rec.jobLevelId);
    setProjectName(rec.projectName);
    setProjectCode(rec.projectCode);
    setDeptCostCenter(rec.deptCostCenter);
    setBudgetCode(rec.budgetCode);
    setAdvanceVoucherNo(rec.advanceVoucherNo);
    setAdvanceAmountVnd(rec.advanceAmountVnd);
    setPaymentMethod(rec.paymentMethod);
    setBankAccountName(rec.bankAccountName);
    setBankAccountNumber(rec.bankAccountNumber);
    setBankName(rec.bankName);
    setDestinationOrg(rec.destinationOrg);
    setDestinationAddress(rec.destinationAddress);
    setVehicleType(rec.vehicleType);
    setPurposeOrContent(rec.purposeOrContent);
    setDecisionNumberRef(rec.decisionNumber);
    setApprovedAmountNote(rec.approvedAmountNote);
    if (rec.formId === "dntu-ctp" || rec.formId === "dntttu-ctp") {
      setCtpLines(rec.expenseLines);
    } else if (rec.expenseLines.length > 0) {
      setGeneralLines(rec.expenseLines);
    }
    if (rec.travelLegs.length > 0) setTravelLegs(rec.travelLegs);
    setAttachments(rec.attachments);
    setOtherAttachmentNote(rec.otherAttachmentNote);
    setHrmSubType(rec.hrmSubType);
    setHrmScheduleName(rec.hrmScheduleName);
    setHrmShiftMode(rec.hrmShiftMode);
    setHrmStartTime(rec.hrmStartTime);
    setHrmEndTime(rec.hrmEndTime);
    setHrmOvernight(rec.hrmOvernight);
    setHrmLateEarlyMinutes(rec.hrmLateEarlyMinutes);
    setHrmDirectManager(rec.hrmDirectManager);
    setHrmHrFollower(rec.hrmHrFollower);
    setRequesterSig(rec.requesterSignatureDataUrl);
    setStatusNotice(`✓ Đã mở lại hồ sơ "${rec.officialTitle}" (${rec.documentCode}).`);
  }

  async function handleDeleteRecord(id: string) {
    await getDb().hrmHsttRecords.delete(id);
    if (editingRecordId === id) setEditingRecordId(null);
  }

  async function handleCopyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 2000);
    } catch {
      setStatusNotice(`Mã/Tiêu đề: ${value}`);
    }
  }

  return (
    <section
      id="base-hrm-helper-section"
      aria-labelledby="hrm-helper-heading"
      className="hp-panel p-4 sm:p-5 space-y-5"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--hp-border)] pb-3">
        <div>
          <h2 id="hrm-helper-heading" className="text-xl font-bold">
            3. Biên bản &amp; Biểu mẫu chuẩn Công ty Hợp Phát (HSTT &amp; Base HRM 2026)
          </h2>
          <p className="mt-1 text-sm text-[var(--hp-muted)]">
            Chuẩn hoá 100% theo Quy định <strong className="hp-mono">HPT-TCKT-QTTT001</strong> (Phụ lục 01–07),
            Quy chế tài chính &amp; Quy định chấm công Base HRM. Xuất PDF in nộp Phòng TCKT / gửi Zalo ngay trên điện thoại.
          </p>
        </div>
        <span className="rounded bg-[#0b4ea2]/15 px-2.5 py-1 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
          Nội bộ Nhân sự Hợp Phát
        </span>
      </div>

      {/* Category Switcher: HSTT (7 Phụ lục) vs Base HRM (5 nhóm / 12 đơn) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          id="btn-cat-hstt"
          onClick={() => handleSelectCategory("hstt")}
          className={`hp-touch rounded-md border-2 px-4 py-2.5 text-left text-sm font-bold transition-colors ${
            activeCategory === "hstt"
              ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
              : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
          }`}
        >
          📑 Hồ sơ Thanh toán · Công tác phí (7 Phụ lục HPT-TCKT-QTTT001)
        </button>
        <button
          type="button"
          id="btn-cat-hrm"
          onClick={() => handleSelectCategory("hrm")}
          className={`hp-touch rounded-md border-2 px-4 py-2.5 text-left text-sm font-bold transition-colors ${
            activeCategory === "hrm"
              ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
              : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
          }`}
        >
          🗓️ Đơn từ Base HRM 2026 (OT · Công tác · Nghỉ phép · Chấm công)
        </button>
      </div>

      {/* Official Form Picker Pills */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          {activeCategory === "hstt"
            ? officialForms.hsttForms.map((f) => {
                const active = selectedFormId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    id={`btn-hpt-form-${f.id}`}
                    onClick={() => handleSelectForm(f.id as HptOfficialFormId)}
                    className={`hp-touch rounded-md border px-3 py-2 text-xs font-bold transition-colors ${
                      active
                        ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                        : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] hover:border-[#0b4ea2]"
                    }`}
                  >
                    {f.shortLabel}
                  </button>
                );
              })
            : officialForms.hrmForms.map((f) => {
                const active = selectedFormId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    id={`btn-hpt-form-${f.id}`}
                    onClick={() => handleSelectForm(f.id as HptOfficialFormId)}
                    className={`hp-touch rounded-md border px-3 py-2 text-xs font-bold transition-colors ${
                      active
                        ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                        : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] hover:border-[#0b4ea2]"
                    }`}
                  >
                    {f.shortLabel}
                  </button>
                );
              })}
        </div>

        <p className="text-xs text-[var(--hp-muted)]">
          <strong className="text-[#0b4ea2] dark:text-[#60a5fa]">
            {activeCategory === "hstt"
              ? `${activeHsttMeta.appendixCode} — ${activeHsttMeta.officialTitle}:`
              : `${activeHrmMeta.group} — ${activeHrmMeta.officialTitle}:`}
          </strong>{" "}
          {activeCategory === "hstt" ? activeHsttMeta.description : activeHrmMeta.ruleSummary}
        </p>
      </div>

      {/* Live Official Code / Base HRM Title Copy Banner */}
      <div className="hp-subpanel flex flex-wrap items-center justify-between gap-3 border-2 border-[#0b4ea2]/40 p-3.5">
        <div className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--hp-muted)]">
            {activeCategory === "hstt"
              ? `Số chứng từ chuẩn (${activeHsttMeta.appendixCode} · HPT-TCKT-QTTT001):`
              : `Tiêu đề chuẩn dán lên Base HRM (${activeHrmMeta.titleSyntax}):`}
          </span>
          <code
            id="generated-hstt-code"
            className="hp-mono mt-0.5 block break-all text-base font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
          >
            {officialDocumentCode}
          </code>
        </div>
        <button
          type="button"
          id="btn-copy-official-code"
          onClick={() => handleCopyText("main-code", officialDocumentCode)}
          className="hp-touch shrink-0 rounded-md bg-[#0b4ea2] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#083a7a]"
        >
          {copiedKey === "main-code" ? "✓ Đã sao chép" : "📋 Sao chép mã / tiêu đề"}
        </button>
      </div>

      {/* Persistent Employee Info Grid */}
      <div className="hp-subpanel p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
            Thông tin nhân sự đề nghị (Tự lưu trên máy cho các lần sau)
          </strong>
          <span className="rounded bg-[#10b981]/15 px-2 py-0.5 text-[11px] font-bold text-[#047857] dark:text-[#34d399]">
            Định mức CTP: {formatVnd(activePolicy.domesticPerDiemVnd)} đ/ngày · Lưu trú{" "}
            {activePolicy.domesticLodgingVnd ? `≤ ${formatVnd(activePolicy.domesticLodgingVnd)} đ/đêm` : "Thực tế"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="hrm-emp-name" className="mb-1 block text-xs font-bold">
              Họ và tên người đề nghị:
            </label>
            <input
              id="hrm-emp-name"
              type="text"
              value={employeeName}
              onChange={(e) => setEmployeeName(e.target.value)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label htmlFor="hrm-emp-code" className="mb-1 block text-xs font-bold">
              Mã nhân viên (Mã NV):
            </label>
            <input
              id="hrm-emp-code"
              type="text"
              value={employeeCode}
              onChange={(e) => setEmployeeCode(e.target.value)}
              placeholder="VD: 260116"
              className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
            />
          </div>
          <div>
            <label htmlFor="hrm-dept" className="mb-1 block text-xs font-bold">
              Bộ phận / Phòng ban:
            </label>
            <select
              id="hrm-dept"
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setDeptCostCenter(e.target.value);
              }}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
            >
              {officialForms.departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hrm-position" className="mb-1 block text-xs font-bold">
              Chức vụ:
            </label>
            <input
              id="hrm-position"
              type="text"
              value={positionTitle}
              onChange={(e) => setPositionTitle(e.target.value)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="hrm-level" className="mb-1 block text-xs font-bold">
              Cấp bậc định mức (Quy chế tài chính):
            </label>
            <select
              id="hrm-level"
              value={jobLevelId}
              onChange={(e) => setJobLevelId(e.target.value as HptJobLevelId)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            >
              {officialForms.jobLevels.map((lvl) => (
                <option key={lvl.id} value={lvl.id}>
                  {lvl.label} ({formatVnd(lvl.domesticPerDiemVnd)} đ/ngày)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hrm-created-date" className="mb-1 block text-xs font-bold">
              Ngày lập chứng từ / đơn:
            </label>
            <input
              id="hrm-created-date"
              type="date"
              value={createdDateIso}
              onChange={(e) => setCreatedDateIso(e.target.value)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      {/* ================================================================ */}
      {/* BODY A: HSTT PAYMENT FORMS (Phụ lục 01 – 05)                     */}
      {/* ================================================================ */}
      {activeCategory === "hstt" && isPaymentTableForm ? (
        <div className="space-y-4">
          {/* Voucher & Trip Metadata */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {isCtpForm ? (
              <>
                <div>
                  <label htmlFor="ctp-from" className="mb-1 block text-xs font-bold">
                    Từ ngày công tác:
                  </label>
                  <input
                    id="ctp-from"
                    type="date"
                    value={fromDateIso}
                    onChange={(e) => setFromDateIso(e.target.value)}
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ctp-to" className="mb-1 block text-xs font-bold">
                    Đến ngày công tác ({businessDaysCount} ngày):
                  </label>
                  <input
                    id="ctp-to"
                    type="date"
                    value={toDateIso}
                    onChange={(e) => setToDateIso(e.target.value)}
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ctp-dest-org" className="mb-1 block text-xs font-bold">
                    Đơn vị / Nhà máy công tác:
                  </label>
                  <input
                    id="ctp-dest-org"
                    type="text"
                    value={destinationOrg}
                    onChange={(e) => setDestinationOrg(e.target.value)}
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="hstt-proj-name" className="mb-1 block text-xs font-bold">
                    Tên dự án:
                  </label>
                  <input
                    id="hstt-proj-name"
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="hstt-proj-code" className="mb-1 block text-xs font-bold">
                    Mã dự án:
                  </label>
                  <input
                    id="hstt-proj-code"
                    type="text"
                    value={projectCode}
                    onChange={(e) => setProjectCode(e.target.value)}
                    className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
                  />
                </div>
                {selectedFormId !== "dntttu-oh" ? (
                  <div>
                    <label htmlFor="hstt-due-date" className="mb-1 block text-xs font-bold">
                      {selectedFormId === "dntu-oh" ? "Thời gian dự kiến chi:" : "Hạn thanh toán:"}
                    </label>
                    <input
                      id="hstt-due-date"
                      type="date"
                      value={paymentDueDateIso}
                      onChange={(e) => setPaymentDueDateIso(e.target.value)}
                      className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                    />
                  </div>
                ) : null}
              </>
            )}

            {selectedFormId === "dntttu-oh" || isCtpForm ? (
              <>
                <div>
                  <label htmlFor="hstt-adv-no" className="mb-1 block text-xs font-bold">
                    Số chứng từ tạm ứng (nếu đã ứng):
                  </label>
                  <input
                    id="hstt-adv-no"
                    type="text"
                    value={advanceVoucherNo}
                    onChange={(e) => setAdvanceVoucherNo(e.target.value)}
                    placeholder="VD: ĐNTU-CTP/HPT/260116/261125"
                    className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="hstt-adv-amount" className="mb-1 block text-xs font-bold">
                    Số tiền đã tạm ứng (VNĐ):
                  </label>
                  <input
                    id="hstt-adv-amount"
                    type="number"
                    min={0}
                    step={50000}
                    value={advanceAmountVnd}
                    onChange={(e) => setAdvanceAmountVnd(Number(e.target.value) || 0)}
                    className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
                  />
                </div>
              </>
            ) : null}

            <div>
              <label htmlFor="hstt-pay-method" className="mb-1 block text-xs font-bold">
                Hình thức nhận tiền:
              </label>
              <select
                id="hstt-pay-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as HptPaymentMethod)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
              >
                <option value="chuyen-khoan">Chuyển khoản (Ưu tiên theo QĐ HPT)</option>
                <option value="tien-mat">Tiền mặt (Dưới 5.000.000 VNĐ)</option>
              </select>
            </div>

            <div>
              <label htmlFor="hstt-budget" className="mb-1 block text-xs font-bold">
                CP Phòng ban / Mã ngân sách:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id="hstt-cost-center"
                  type="text"
                  aria-label="Chi phí phòng ban"
                  value={deptCostCenter}
                  onChange={(e) => setDeptCostCenter(e.target.value)}
                  placeholder="Phòng Kỹ thuật"
                  className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs"
                />
                <input
                  id="hstt-budget"
                  type="text"
                  value={budgetCode}
                  onChange={(e) => setBudgetCode(e.target.value)}
                  placeholder="Mã NS"
                  className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Bank Account Details */}
          <div className="hp-subpanel p-3.5 space-y-2">
            <strong className="block text-xs font-bold">
              {selectedFormId === "dntt"
                ? "Thông tin ngân hàng bên nhận thanh toán:"
                : "Thông tin tài khoản ngân hàng người nhận tiền:"}
            </strong>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <input
                type="text"
                aria-label="Tên tài khoản"
                value={bankAccountName}
                onChange={(e) => setBankAccountName(e.target.value)}
                placeholder="Tên chủ tài khoản (VIẾT HOA)"
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
              <input
                type="text"
                aria-label="Số tài khoản"
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value)}
                placeholder="Số tài khoản ngân hàng"
                className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
              />
              <input
                type="text"
                aria-label="Tên ngân hàng"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Tên ngân hàng & Chi nhánh (VD: Vietcombank TP.HCM)"
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <p className="text-[11.5px] text-[var(--hp-muted)]">
              🔒 Thông tin tài khoản chỉ lưu trên máy này — không đi theo bản sao lưu JSON / QR / Supabase.
            </p>
          </div>

          {/* Expense Lines Table (6 official CTP categories for PL04/PL05 OR General lines for PL01-03) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                {activeHsttMeta.tableTitle} ({activeHsttMeta.appendixCode})
              </strong>
              {isCtpForm ? (
                <button
                  type="button"
                  id="btn-auto-per-diem"
                  onClick={handleAutoFillPerDiem}
                  className="hp-touch rounded-md border border-[#10b981] bg-[#10b981]/10 px-3 py-1.5 text-xs font-bold text-[#047857] dark:text-[#34d399]"
                >
                  ⚡ Tự tính phụ cấp ({businessDaysCount} ngày × {formatVnd(activePolicy.domesticPerDiemVnd)} đ)
                </button>
              ) : (
                <button
                  type="button"
                  id="btn-add-expense-line"
                  onClick={addGeneralLine}
                  className="hp-touch rounded-md border border-[#0b4ea2] px-3 py-1.5 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
                >
                  + Thêm dòng chi phí
                </button>
              )}
            </div>

            {isCtpForm ? (
              <div className="space-y-3">
                {officialForms.ctpCostCategories.map((cat) => {
                  const rows = ctpLines.filter((l) => l.categoryKey === cat.key);
                  const catTotal = rows.reduce((s, r) => s + (r.amountVnd || 0), 0);
                  return (
                    <div key={cat.key} className="hp-subpanel p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hp-border)] pb-2">
                        <span className="text-xs font-bold">
                          {cat.stt}. {cat.label}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="hp-mono text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                            {formatVnd(catTotal)} VNĐ
                          </span>
                          <button
                            type="button"
                            onClick={() => addCtpSubLine(cat.key, cat.label)}
                            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] px-3 py-2 text-xs font-bold hover:border-[#0056b3]"
                          >
                            + Dòng
                          </button>
                        </div>
                      </div>

                      {rows.map((row) => (
                        <div key={row.id} className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                          <input
                            type="text"
                            aria-label={`Diễn giải ${cat.label}`}
                            value={row.description}
                            onChange={(e) => updateExpenseLine(row.id, { description: e.target.value })}
                            placeholder="Diễn giải chi tiết (VD: KS Bình Phước 2 đêm, Xăng xe, Vé cầu đường...)"
                            className="sm:col-span-4 min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            step={10000}
                            aria-label={`Số tiền ${cat.label}`}
                            value={row.amountVnd || ""}
                            onChange={(e) =>
                              updateExpenseLine(row.id, { amountVnd: Number(e.target.value) || 0 })
                            }
                            placeholder="Số tiền VNĐ"
                            className="sm:col-span-2 hp-mono min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs font-bold"
                          />
                          <input
                            type="text"
                            aria-label="Ngày chi"
                            value={row.expenseDate}
                            onChange={(e) => updateExpenseLine(row.id, { expenseDate: e.target.value })}
                            placeholder="dd/mm/yyyy"
                            className="sm:col-span-2 hp-mono min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs"
                          />
                          <input
                            type="text"
                            aria-label="Số HĐGTGT"
                            value={row.invoiceNo}
                            onChange={(e) => updateExpenseLine(row.id, { invoiceNo: e.target.value })}
                            placeholder="Số HĐGTGT"
                            className="sm:col-span-2 hp-mono min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs"
                          />
                          <div className="sm:col-span-2 flex items-center gap-1.5">
                            <input
                              type="text"
                              aria-label="Công trình/Dự án"
                              value={row.projectOrNote}
                              onChange={(e) => updateExpenseLine(row.id, { projectOrNote: e.target.value })}
                              placeholder="Mã CT/DA"
                              className="min-w-0 flex-1 min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2 py-2 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => removeExpenseLine(row.id)}
                              aria-label="Xoá dòng"
                              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-red-400/50 px-2.5 py-2 text-xs font-bold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2.5">
                {generalLines.map((row, idx) => (
                  <div key={row.id} className="hp-subpanel grid grid-cols-1 gap-2 p-3 sm:grid-cols-12 items-center">
                    <span className="sm:col-span-1 text-xs font-bold">#{idx + 1}</span>
                    <input
                      type="text"
                      aria-label={`Diễn giải dòng ${idx + 1}`}
                      value={row.description}
                      onChange={(e) => updateExpenseLine(row.id, { description: e.target.value })}
                      placeholder="Diễn giải khoản chi / vật tư / dịch vụ..."
                      className="sm:col-span-4 min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      aria-label={`Số tiền dòng ${idx + 1}`}
                      value={row.amountVnd || ""}
                      onChange={(e) =>
                        updateExpenseLine(row.id, { amountVnd: Number(e.target.value) || 0 })
                      }
                      placeholder="Số tiền VNĐ"
                      className="sm:col-span-2 hp-mono min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs font-bold"
                    />
                    {selectedFormId !== "dntu-oh" ? (
                      <input
                        type="text"
                        aria-label="Số HĐGTGT"
                        value={row.invoiceNo}
                        onChange={(e) => updateExpenseLine(row.id, { invoiceNo: e.target.value })}
                        placeholder="Số HĐGTGT"
                        className="sm:col-span-2 hp-mono min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-xs"
                      />
                    ) : null}
                    <div className={`${selectedFormId === "dntu-oh" ? "sm:col-span-5" : "sm:col-span-3"} flex items-center gap-1.5`}>
                      <input
                        type="text"
                        aria-label="Ghi chú / Nhóm CP"
                        value={selectedFormId === "dntttu-oh" ? row.costGroup : row.projectOrNote}
                        onChange={(e) =>
                          updateExpenseLine(
                            row.id,
                            selectedFormId === "dntttu-oh"
                              ? { costGroup: e.target.value }
                              : { projectOrNote: e.target.value },
                          )
                        }
                        placeholder={selectedFormId === "dntttu-oh" ? "Nhóm CP" : "Ghi chú"}
                        className="min-w-0 flex-1 min-h-[44px] rounded border border-[var(--hp-border-strong)] px-2 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => removeExpenseLine(row.id)}
                        aria-label="Xoá dòng"
                        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-red-400/50 px-2.5 py-2 text-xs font-bold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Totals, Vietnamese Words & Policy Evaluation */}
          {hsttEvaluation ? (
            <div className="hp-subpanel border-l-4 border-l-[#0b4ea2] p-3.5 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-bold uppercase text-[var(--hp-muted)]">Tổng Cộng VNĐ:</span>
                <span id="hstt-total-vnd" className="hp-mono text-xl font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                  {formatVnd(hsttEvaluation.totalAmountVnd)} VNĐ
                </span>
              </div>
              <p className="text-xs">
                <strong>Số tiền (bằng chữ):</strong>{" "}
                <span id="hstt-amount-words" className="italic">
                  {hsttEvaluation.amountInWords}
                </span>
              </p>
              {selectedFormId === "dntttu-oh" || isCtpForm ? (
                <p className="text-xs font-bold text-[#047857] dark:text-[#34d399]">
                  Đối chiếu tạm ứng ({formatVnd(advanceAmountVnd)} VNĐ): {hsttEvaluation.balanceLabel}
                </p>
              ) : null}
              <p className="text-xs text-[var(--hp-muted)]">
                <strong>Thẩm quyền duyệt (Điều 08):</strong> {hsttEvaluation.approvalAuthority}
              </p>

              {hsttEvaluation.policyWarnings.length > 0 ? (
                <div className="mt-2 space-y-1 rounded border border-amber-500/60 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
                  {hsttEvaluation.policyWarnings.map((w, idx) => (
                    <p key={idx}>⚠️ {w}</p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Official Attachments Checkboxes */}
          <div className="space-y-2">
            <strong className="block text-xs font-bold">
              Kèm theo chứng từ gốc ({activeHsttMeta.appendixCode}):
            </strong>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {activeHsttMeta.attachments.map((att) => (
                <label
                  key={att}
                  className="hp-touch hp-subpanel flex cursor-pointer items-center gap-2 px-3 py-2 text-xs font-semibold"
                >
                  <input
                    type="checkbox"
                    checked={attachments.includes(att)}
                    onChange={() => toggleAttachment(att)}
                    className="h-[22px] w-[22px] shrink-0 accent-[#0b4ea2]"
                  />
                  <span>{att}</span>
                </label>
              ))}
            </div>
            {attachments.some((a) => a.startsWith("Khác")) ? (
              <input
                type="text"
                value={otherAttachmentNote}
                onChange={(e) => setOtherAttachmentNote(e.target.value)}
                placeholder="Ghi rõ chứng từ đính kèm khác..."
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-xs"
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ================================================================ */}
      {/* BODY B: Phụ lục 06 — QUYẾT ĐỊNH CỬ NHÂN VIÊN ĐI CÔNG TÁC        */}
      {/* ================================================================ */}
      {activeCategory === "hstt" && selectedFormId === "qd-cong-tac" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="qd-seq" className="mb-1 block text-xs font-bold">
                Số thứ tự Quyết định (Số .../26/HPT/QĐ):
              </label>
              <input
                id="qd-seq"
                type="text"
                value={decisionSeq}
                onChange={(e) => setDecisionSeq(e.target.value)}
                placeholder="VD: 01"
                className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label htmlFor="qd-from" className="mb-1 block text-xs font-bold">
                Đi từ ngày:
              </label>
              <input
                id="qd-from"
                type="date"
                value={fromDateIso}
                onChange={(e) => setFromDateIso(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="qd-to" className="mb-1 block text-xs font-bold">
                Đến ngày ({businessDaysCount} ngày):
              </label>
              <input
                id="qd-to"
                type="date"
                value={toDateIso}
                onChange={(e) => setToDateIso(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="qd-org" className="mb-1 block text-xs font-bold">
                Đơn vị đến công tác (Điều 2):
              </label>
              <input
                id="qd-org"
                type="text"
                value={destinationOrg}
                onChange={(e) => setDestinationOrg(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="qd-vehicle" className="mb-1 block text-xs font-bold">
                Phương tiện công tác:
              </label>
              <input
                id="qd-vehicle"
                type="text"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="qd-addr" className="mb-1 block text-xs font-bold">
                Địa điểm đến công tác:
              </label>
              <input
                id="qd-addr"
                type="text"
                value={destinationAddress}
                onChange={(e) => setDestinationAddress(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="qd-purpose" className="mb-1 block text-xs font-bold">
                Nội dung công tác:
              </label>
              <textarea
                id="qd-purpose"
                rows={2}
                value={purposeOrContent}
                onChange={(e) => setPurposeOrContent(e.target.value)}
                className="w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleTransferDecisionToTravelOrder}
            className="hp-touch rounded-md border border-[#10b981] bg-[#10b981]/10 px-3.5 py-2 text-xs font-bold text-[#047857] dark:text-[#34d399]"
          >
            → Chuyển nhanh sang lập Giấy đi đường (Phụ lục 07)
          </button>
        </div>
      ) : null}

      {/* ================================================================ */}
      {/* BODY C: Phụ lục 07 — GIẤY ĐI ĐƯỜNG (7 cột có ô đóng dấu)         */}
      {/* ================================================================ */}
      {activeCategory === "hstt" && selectedFormId === "giay-di-duong" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="gdd-qd-no" className="mb-1 block text-xs font-bold">
                Theo Quyết định cử đi công tác số:
              </label>
              <input
                id="gdd-qd-no"
                type="text"
                value={decisionNumberRef}
                onChange={(e) => setDecisionNumberRef(e.target.value)}
                placeholder="VD: 01/26/HPT/QĐ"
                className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label htmlFor="gdd-qd-date" className="mb-1 block text-xs font-bold">
                Ngày ban hành QĐ:
              </label>
              <input
                id="gdd-qd-date"
                type="date"
                value={decisionDateIso}
                onChange={(e) => setDecisionDateIso(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="gdd-org" className="mb-1 block text-xs font-bold">
                Được cử đi công tác tại:
              </label>
              <input
                id="gdd-org"
                type="text"
                value={destinationOrg}
                onChange={(e) => setDestinationOrg(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="gdd-from" className="mb-1 block text-xs font-bold">
                Từ ngày:
              </label>
              <input
                id="gdd-from"
                type="date"
                value={fromDateIso}
                onChange={(e) => setFromDateIso(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="gdd-to" className="mb-1 block text-xs font-bold">
                Đến ngày ({businessDaysCount} ngày):
              </label>
              <input
                id="gdd-to"
                type="date"
                value={toDateIso}
                onChange={(e) => setToDateIso(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="gdd-approved" className="mb-1 block text-xs font-bold">
                Duyệt số tiền thanh toán (để trống nếu chưa duyệt):
              </label>
              <input
                id="gdd-approved"
                type="text"
                value={approvedAmountNote}
                onChange={(e) => setApprovedAmountNote(e.target.value)}
                placeholder="VD: Theo thực tế quyết toán ĐNTTTU-CTP"
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                Lộ trình đi/đến (Cột 7 trên bản PDF chừa ô trống để Nhà máy khách hàng / Khách sạn ký đóng dấu):
              </strong>
              <button
                type="button"
                onClick={addTravelLeg}
                className="hp-touch rounded border border-[#0b4ea2] px-2.5 py-1 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
              >
                + Thêm chặng
              </button>
            </div>

            {travelLegs.map((leg, i) => (
              <div key={leg.id} className="hp-subpanel p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Chặng #{i + 1}</span>
                  {travelLegs.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeTravelLeg(leg.id)}
                      className="text-xs font-bold text-red-600 dark:text-red-400"
                    >
                      Xoá chặng
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <input
                    type="text"
                    value={leg.fromPlace}
                    onChange={(e) => updateTravelLeg(leg.id, { fromPlace: e.target.value })}
                    placeholder="Nơi đi"
                    className="rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={leg.toPlace}
                    onChange={(e) => updateTravelLeg(leg.id, { toPlace: e.target.value })}
                    placeholder="Nơi đến"
                    className="rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    value={leg.departDate}
                    onChange={(e) => updateTravelLeg(leg.id, { departDate: e.target.value })}
                    className="rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    value={leg.arriveDate}
                    onChange={(e) => updateTravelLeg(leg.id, { arriveDate: e.target.value })}
                    className="rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={leg.vehicle}
                    onChange={(e) => updateTravelLeg(leg.id, { vehicle: e.target.value })}
                    placeholder="Phương tiện sử dụng"
                    className="rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={leg.distanceKm}
                    onChange={(e) => updateTravelLeg(leg.id, { distanceKm: e.target.value })}
                    placeholder="Độ dài chặng (km)"
                    className="hp-mono rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={leg.businessDays}
                    onChange={(e) => updateTravelLeg(leg.id, { businessDays: e.target.value })}
                    placeholder="Số ngày công tác"
                    className="hp-mono rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={leg.lodgingReason}
                    onChange={(e) => updateTravelLeg(leg.id, { lodgingReason: e.target.value })}
                    placeholder="Lý do lưu trú"
                    className="rounded border border-[var(--hp-border-strong)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* ================================================================ */}
      {/* BODY D: BASE HRM 2026 OFFICIAL REQUEST FORMS                     */}
      {/* ================================================================ */}
      {activeCategory === "hrm" ? (
        <div className="space-y-4">
          <div className="hp-subpanel border-l-4 border-l-[#10b981] p-3 text-xs space-y-1">
            <p className="font-bold">Đường dẫn tạo đơn trên Base HRM:</p>
            <p className="text-[var(--hp-muted)]">{activeHrmMeta.basePath}</p>
            <p className="text-[var(--hp-muted)]">
              Ca chuẩn HPT: <strong>08:00–12:00</strong> &amp; <strong>13:00–17:00</strong> (08 giờ/ngày).
              {selectedFormId === "hrm-cong-tac"
                ? ` ${officialForms.regulations.hrm.businessTripCheckinRule}`
                : ""}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="hrm-subtype" className="mb-1 block text-xs font-bold">
                Chọn đúng loại đơn trên Base HRM:
              </label>
              <select
                id="hrm-subtype"
                value={hrmSubType}
                onChange={(e) => setHrmSubType(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
              >
                {activeHrmMeta.subTypes.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {selectedFormId === "hrm-ot" ? (
              <div>
                <label htmlFor="hrm-sched" className="mb-1 block text-xs font-bold">
                  Lịch phân ca (Base Timesheets):
                </label>
                <select
                  id="hrm-sched"
                  value={hrmScheduleName}
                  onChange={(e) => setHrmScheduleName(e.target.value)}
                  className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                >
                  <option value="Lịch kỹ thuật">Lịch kỹ thuật</option>
                  <option value="Lịch văn phòng">Lịch văn phòng</option>
                  <option value="Lịch chuyên gia">Lịch chuyên gia</option>
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="hrm-shift-mode" className="mb-1 block text-xs font-bold">
                  Chế độ ca đăng ký:
                </label>
                <select
                  id="hrm-shift-mode"
                  value={hrmShiftMode}
                  onChange={(e) =>
                    setHrmShiftMode(e.target.value as HptOfficialFormRecord["hrmShiftMode"])
                  }
                  className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                >
                  <option value="ca-ngay">Nghỉ cả ca (Cả 2 ca: 08:00–12:00 &amp; 13:00–17:00)</option>
                  <option value="ca-sang">Ca sáng (08:00–12:00) · Ca chiều Không nghỉ</option>
                  <option value="ca-chieu">Ca chiều (13:00–17:00) · Ca sáng Không nghỉ</option>
                  <option value="theo-gio">Nghỉ theo giờ (Nhập khung giờ)</option>
                  <option value="den-muon">Đến muộn (Nhập số phút)</option>
                  <option value="ve-som">Về sớm (Nhập số phút)</option>
                </select>
              </div>
            )}

            <div>
              <label htmlFor="hrm-from" className="mb-1 block text-xs font-bold">
                {selectedFormId === "hrm-ot" ? "Ngày làm thêm (OT):" : "Từ ngày:"}
              </label>
              <input
                id="hrm-from"
                type="date"
                value={fromDateIso}
                onChange={(e) => {
                  setFromDateIso(e.target.value);
                  if (selectedFormId === "hrm-ot") setToDateIso(e.target.value);
                }}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>

            {selectedFormId !== "hrm-ot" ? (
              <div>
                <label htmlFor="hrm-to" className="mb-1 block text-xs font-bold">
                  Đến ngày ({businessDaysCount} ngày):
                </label>
                <input
                  id="hrm-to"
                  type="date"
                  value={toDateIso}
                  onChange={(e) => setToDateIso(e.target.value)}
                  className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                />
              </div>
            ) : null}

            {selectedFormId === "hrm-ot" || hrmShiftMode === "theo-gio" ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="hrm-start-t" className="mb-1 block text-xs font-bold">
                    Giờ bắt đầu:
                  </label>
                  <input
                    id="hrm-start-t"
                    type="time"
                    value={hrmStartTime}
                    onChange={(e) => setHrmStartTime(e.target.value)}
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="hrm-end-t" className="mb-1 block text-xs font-bold">
                    Giờ kết thúc:
                  </label>
                  <input
                    id="hrm-end-t"
                    type="time"
                    value={hrmEndTime}
                    onChange={(e) => setHrmEndTime(e.target.value)}
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
            ) : null}

            {selectedFormId === "hrm-ot" ? (
              <label className="hp-touch hp-subpanel flex cursor-pointer items-center gap-2 px-3 py-2 text-xs font-bold self-end">
                <input
                  type="checkbox"
                  checked={hrmOvernight}
                  onChange={(e) => setHrmOvernight(e.target.checked)}
                  className="h-[22px] w-[22px] shrink-0 accent-[#0b4ea2]"
                />
                <span>Ca qua đêm (22:00 – 07:00)</span>
              </label>
            ) : null}

            {selectedFormId !== "hrm-ot" && (hrmShiftMode === "den-muon" || hrmShiftMode === "ve-som") ? (
              <div>
                <label htmlFor="hrm-mins" className="mb-1 block text-xs font-bold">
                  Số phút đi muộn / về sớm:
                </label>
                <input
                  id="hrm-mins"
                  type="number"
                  min={5}
                  max={240}
                  step={5}
                  value={hrmLateEarlyMinutes}
                  onChange={(e) => setHrmLateEarlyMinutes(Number(e.target.value) || 0)}
                  className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="hrm-mgr" className="mb-1 block text-xs font-bold">
                Quản lý trực tiếp duyệt:
              </label>
              <input
                id="hrm-mgr"
                type="text"
                value={hrmDirectManager}
                onChange={(e) => setHrmDirectManager(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="hrm-hr" className="mb-1 block text-xs font-bold">
                Người xác nhận / Theo dõi HCNS:
              </label>
              <input
                id="hrm-hr"
                type="text"
                value={hrmHrFollower}
                onChange={(e) => setHrmHrFollower(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="hrm-reason" className="mb-1 block text-xs font-bold">
                Mô tả công việc / Lý do chi tiết (Dán vào ô Mô tả trên Base HRM):
              </label>
              <textarea
                id="hrm-reason"
                rows={2}
                value={purposeOrContent}
                onChange={(e) => setPurposeOrContent(e.target.value)}
                className="w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Requester Signature Pad */}
      <div className="border-t border-[var(--hp-border)] pt-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-xs font-bold">
            Chữ ký Người đề nghị / Người làm đơn (đưa thẳng vào ô chữ ký Form chuẩn HPT):
          </strong>
          {sharedEngineerSignature && !requesterSig ? (
            <span className="text-[11px] font-semibold text-[#047857] dark:text-[#34d399]">
              ✓ Đang dùng chung chữ ký Kỹ sư từ Mục 1 (hoặc ký riêng bên dưới)
            </span>
          ) : null}
        </div>
        <div className="max-w-md">
          <SignaturePadCanvas
            id="canvas-sig-hrm-requester"
            label="Chữ ký Người đề nghị"
            signerName={employeeName}
            value={effectiveSignature}
            onChange={setRequesterSig}
          />
        </div>
      </div>

      {/* Status Notice */}
      {statusNotice ? (
        <div
          role="status"
          className="rounded-md border border-[#10b981] bg-[#10b981]/10 px-4 py-2.5 text-sm font-semibold"
        >
          {statusNotice}
        </div>
      ) : null}

      {/* Primary Action Buttons */}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          id="btn-save-hrm-hstt-offline"
          onClick={handleSaveOffline}
          className="hp-touch rounded-md border-2 border-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
        >
          💾 Lưu hồ sơ ngoại tuyến
        </button>
        <button
          type="button"
          id="btn-export-hrm-hstt-pdf"
          disabled={pdfBusy}
          onClick={handleExportOfficialPdf}
          className="hp-touch rounded-md bg-[#0b4ea2] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a] disabled:opacity-60"
        >
          {pdfBusy
            ? "Đang kết xuất PDF chuẩn Hợp Phát…"
            : `📄 Xuất PDF chuẩn ${activeCategory === "hstt" ? activeHsttMeta.appendixCode : "Base HRM"} (Lưu & Gửi Zalo)`}
        </button>
      </div>

      {/* Saved Official Records */}
      {(savedRecords ?? []).length > 0 ? (
        <div className="border-t border-[var(--hp-border)] pt-3 space-y-2">
          <strong className="block text-xs font-bold text-[var(--hp-muted)]">
            Hồ sơ HRM / HSTT đã lưu trên máy ({savedRecords?.length}):
          </strong>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(savedRecords ?? []).slice(0, 6).map((rec) => (
              <div
                key={rec.id}
                className="hp-subpanel flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="block truncate font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                    {rec.appendixCode} · {rec.documentCode}
                  </span>
                  <span className="block truncate text-[11px] text-[var(--hp-muted)]">
                    {rec.officialTitle} ({rec.createdDate})
                  </span>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleLoadRecord(rec)}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[#0056b3] px-3 py-2 text-xs font-bold text-[#0056b3] hover:bg-[#0056b3]/10 dark:text-[#60a5fa]"
                  >
                    Mở lại
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRecord(rec.id)}
                    aria-label="Xoá hồ sơ"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-red-400/50 px-2.5 py-2 text-xs font-bold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Official HPT-TCKT-QTTT001 Checklist & TCKT Weekly Schedule */}
      <div className="border-t border-[var(--hp-border)] pt-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-sm font-bold">
            Checklist 5 chứng từ bắt buộc khi đi công tác &amp; Lịch xử lý Phòng TCKT:
          </strong>
          <span className="text-xs font-semibold text-[var(--hp-muted)]">
            Nhận HS: Sáng T5 · Trình TGĐ: Sáng T3 · Thanh toán: Chiều T3
          </span>
        </div>
        {baseWorkflows.hsttRules2026.travelExpenseChecklist.map((item, idx) => (
          <label
            key={idx}
            className="hp-touch hp-subpanel flex cursor-pointer items-center gap-3 px-3 py-2 text-sm"
          >
            <input
              type="checkbox"
              checked={Boolean(checkedChecklist[idx])}
              onChange={(e) => setCheckedChecklist((p) => ({ ...p, [idx]: e.target.checked }))}
              className="h-[22px] w-[22px] shrink-0 accent-[#10b981]"
            />
            <span>{item}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
