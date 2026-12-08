import { describe, expect, it } from "vitest";
import {
  buildLearnedCaseDraftFromFieldDraft,
  detectMachineModel,
  parseEmailToJobDraft,
  parseVoiceTranscriptToFieldDraft,
  rankLearnedCasesForQuery,
} from "@/lib/ai/phase2-field-automation";
import type { LearnedCase } from "@/types/contracts";

describe("phase2-field-automation", () => {
  it("nhận diện chính xác các dòng máy Hợp Phát và không nhận nhầm RC4", () => {
    expect(detectMachineModel("Kiểm tra máy P-LQL5 tại Bình Phước")).toBe("P-LQL5");
    expect(detectMachineModel("Máy BS1200DY-2FX lỗi cam sau")).toBe("BS1200DY-2FX");
    expect(detectMachineModel("Cân đóng gói CS-AP3/S bị lệch túi")).toBe("CS-AP3/S");
    expect(detectMachineModel("Máy tách màu điều 12 hộc mới lắp")).toBe("Máy tách màu điều 12 hộc");
    expect(detectMachineModel("Máy RC4 không tồn tại")).toBe("");
  });

  it("bóc tách giọng nói hiện trường thành đủ trường báo cáo Base", () => {
    const transcript =
      "Nhà máy Điều Minh Hưng, máy P-LQL5 serial HP24081, áp khí 0,35 MPa, điện áp 220V, lỗi sót lụa kim cam sau, đã vệ sinh kính và tăng độ nhạy lên 42, linh kiện sử dụng 2 van LD";
    const draft = parseVoiceTranscriptToFieldDraft(transcript);

    expect(draft.customerName).toBe("Điều Minh Hưng");
    expect(draft.machineModel).toBe("P-LQL5");
    expect(draft.serialNumber).toBe("HP24081");
    expect(draft.airPressureMpa).toBe("0.35");
    expect(draft.voltage).toBe("220V");
    expect(draft.issueSummary).toContain("sót lụa kim cam sau");
    expect(draft.workDone).toContain("vệ sinh kính");
    expect(draft.partsUsed).toContain("2 van LD");
    expect(draft.confidence).toBe("high");
  });

  it("chọn đúng luồng Xuất lệnh khi nhắc thay van/linh kiện", () => {
    const draft = parseVoiceTranscriptToFieldDraft(
      "Xuất lệnh thay 4 van súng LT cho máy RC7 xưởng Tuấn Hạnh"
    );
    expect(draft.workflowKey).toBe("xuat_lenh");
    expect(draft.machineModel).toBe("RC7");
    expect(draft.subsystem).toBe("ejector");
  });

  it("chuyển đổi email sự cố Base.vn thành bản nháp Job + ngày nhắc +3 ngày", () => {
    const fixedNow = new Date("2026-12-09T07:00:00+07:00");
    const job = parseEmailToJobDraft(
      {
        from: "no-reply@base.vn",
        subject: "[Base Workflow] Khắc phục sự cố máy KIX640 Pro",
        body: "Nhà máy Hoàng Gia báo lỗi rèm chì X-Ray KIX640 Pro, áp suất 0.6 MPa.",
      },
      fixedNow
    );

    expect(job.isFromBase).toBe(true);
    expect(job.machineModel).toBe("KIX640 Pro");
    expect(job.customerName).toBe("Hoàng Gia báo lỗi rèm chì X-Ray KIX640 Pro");
    expect(job.suggestedReminderDate).toBe("2026-12-12");
  });

  it("ưu tiên ca thực chiến đã xác minh cùng dòng máy trong Trí nhớ Kỹ sư", () => {
    const cases: LearnedCase[] = [
      {
        id: "c1",
        modelCode: "RC7",
        subsystem: "ejector",
        symptom: "Nghẹt van súng số 4 bắn yếu",
        rootCause: "Dầu điều bám kẹt lõi van",
        verifiedFix: "Tháo vệ sinh cụm súng LT và xả nước lọc khí",
        tags: ["RC7", "van", "sung"],
        verifiedByUser: true,
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "c2",
        modelCode: "P-LQL5",
        subsystem: "optical",
        symptom: "Sót lụa kim mặt sau",
        rootCause: "Kính quang học bám bụi",
        verifiedFix: "Lau kính và canh lại sóng nền 128",
        tags: ["P-LQL5", "lua kim"],
        verifiedByUser: true,
        createdAt: "2026-12-02T00:00:00Z",
        updatedAt: "2026-12-02T00:00:00Z",
      },
    ];

    const ranked = rankLearnedCasesForQuery("Máy P-LQL5 bị sót lụa kim", cases);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].item.id).toBe("c2");
  });

  it("tạo được LearnedCaseDraft sạch từ VoiceFieldDraft", () => {
    const draft = parseVoiceTranscriptToFieldDraft(
      "Xưởng Phước Long, máy RC7, áp khí 0.35 MPa, lỗi kẹt thanh lau kính, đã kiểm tra relay K4 và thay cảm biến hành trình"
    );
    const learned = buildLearnedCaseDraftFromFieldDraft(draft);
    expect(learned.modelCode).toBe("RC7");
    expect(learned.parameters).toContain("0.35 MPa");
    expect(learned.verifiedFix).toContain("relay K4");
  });
});
