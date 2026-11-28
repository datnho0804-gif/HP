"use client";

import { useEffect, useRef, useState } from "react";
import { askCopilot, analyzeImage, isApiError } from "@/lib/api/client";
import { resizeImageForVision } from "@/lib/image";
import { passportSummary } from "@/lib/passport";
import type { ChatTurn, HmiSystem, MachinePassport, VisionResponse, VisionTask } from "@/types/contracts";
import { useApiOptions, useOnline } from "../hooks";
import { PassportSelect } from "../PassportSelect";
import { Badge, Button, Card, Field, FlagList, HmiBadge, IssueList, Notice, PageHeader, Segmented, StatusBadge, cx } from "../ui";

type Tab = "copilot" | "vision";

const TASKS: { value: VisionTask; label: string }[] = [
  { value: "auto", label: "Tự nhận diện" },
  { value: "hmi-screen", label: "Màn hình HMI" },
  { value: "nameplate", label: "Nhãn thông số" },
  { value: "alarm", label: "Màn hình lỗi" },
  { value: "product-sample", label: "Mẫu sản phẩm" },
];

const DETECTED_LABELS: Record<VisionResponse["analysis"]["detectedType"], string> = {
  "hmi-windows": "Màn hình HMI Windows",
  "hmi-linux": "Màn hình HMI Linux",
  nameplate: "Nhãn thông số",
  "alarm-screen": "Màn hình lỗi",
  "product-sample": "Mẫu sản phẩm",
  other: "Ảnh khác",
};

const SUGGESTIONS = [
  "Sóng nền và Canh biên chuẩn trên HMI Windows là bao nhiêu?",
  "Biến tần báo Err04 thì kiểm tra gì trước?",
  "Lây nhiễm trên NY3 chỉnh trong khoảng nào?",
  "Camera mặt sau bo TDB64-02A gạt DIP mấy?",
];

function Copilot() {
  const online = useOnline();
  const opts = useApiOptions();
  const [passport, setPassport] = useState<MachinePassport | null>(null);
  const [passportId, setPassportId] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), [turns.length, busy]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setErr(null);
    setBusy(true);
    const history = turns.slice(-20);
    setTurns((t) => [...t, { role: "user", content: question }]);
    setQ("");
    const res = await askCopilot(
      {
        question,
        history,
        context: passport
          ? { modelCode: passport.modelCode, hmiSystem: passport.hmiSystem ?? undefined, passportSummary: passportSummary(passport) }
          : undefined,
      },
      opts,
    );
    setBusy(false);
    if (isApiError(res)) {
      setErr(res.message);
      setTurns((t) => t.slice(0, -1));
      setQ(question);
    } else setTurns((t) => [...t, { role: "assistant", content: res.answer }]);
  }

  return (
    <div className="flex flex-col gap-4">
      {!online && <Notice level="warning" title="Cần mạng">Trợ lý AI cần kết nối Internet. Các chức năng hiện trường khác vẫn chạy offline.</Notice>}
      <Card>
        <PassportSelect
          id="cp-passport"
          value={passportId}
          onChange={(id, p) => {
            setPassportId(id);
            setPassport(p);
          }}
          label="Ngữ cảnh máy"
          hint="Gửi kèm mã máy, hệ HMI và lịch sử gần đây của Passport để câu trả lời sát hơn."
        />
      </Card>

      <section aria-label="Hội thoại" className="flex flex-col gap-3">
        {turns.length === 0 && (
          <Card title="Hỏi về máy, HMI, mã lỗi…">
            <p className="mb-3 text-slate-700">Trợ lý chỉ trả lời theo dữ liệu chuẩn của Hợp Phát; mục chưa có sẽ ghi &quot;Đang cập nhật từ Kỹ sư trưởng&quot;.</p>
            <div className="flex flex-col gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" disabled={!online} onClick={() => send(s)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left hover:border-brand disabled:text-slate-400">
                  {s}
                </button>
              ))}
            </div>
          </Card>
        )}
        {turns.map((t, i) => (
          <div key={i} className={cx("max-w-[92%] rounded-xl px-4 py-3", t.role === "user" ? "self-end bg-brand text-white" : "self-start border border-slate-200 bg-white")}>
            <p className="whitespace-pre-wrap">{t.content}</p>
          </div>
        ))}
        {busy && (
          <div className="self-start rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-600" role="status">
            Đang soạn câu trả lời…
          </div>
        )}
        {err && <Notice level="error">{err}</Notice>}
        <div ref={endRef} />
      </section>

      <form
        className="sticky bottom-20 flex gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow lg:bottom-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send(q);
        }}
      >
        <label htmlFor="cp-q" className="sr-only">
          Câu hỏi
        </label>
        <textarea
          id="cp-q"
          className="input min-h-11 resize-none"
          rows={2}
          placeholder={online ? "Nhập câu hỏi…" : "Cần mạng để hỏi Trợ lý"}
          value={q}
          disabled={!online}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(q);
            }
          }}
        />
        <Button type="submit" icon="send" disabled={!online || busy || !q.trim()} aria-label="Gửi câu hỏi" />
      </form>
      {turns.length > 0 && (
        <Button variant="ghost" className="self-start" onClick={() => setTurns([])}>
          Cuộc trò chuyện mới
        </Button>
      )}
    </div>
  );
}

function VisionResult({ res }: { res: VisionResponse }) {
  const a = res.analysis;
  const e = res.enrichment;
  return (
    <div className="flex flex-col gap-3">
      <Card title="Kết quả đọc ảnh">
        <div className="mb-2 flex flex-wrap gap-1.5">
          <Badge tone="brand">{DETECTED_LABELS[a.detectedType]}</Badge>
          {a.hmiSystem && <HmiBadge system={a.hmiSystem} />}
          {a.screenTitle && <Badge>{a.screenTitle}</Badge>}
        </div>
        <p className="mb-3">{a.summary}</p>
        {a.readings.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 text-sm text-slate-600">
                  <th className="py-1 pr-3 font-medium">Nhãn</th>
                  <th className="py-1 pr-3 font-medium">Giá trị</th>
                  <th className="py-1 font-medium">Độ tin cậy</th>
                </tr>
              </thead>
              <tbody>
                {a.readings.map((r, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5 pr-3">{r.label}</td>
                    <td className="py-1.5 pr-3 font-mono">
                      {r.value}
                      {r.unit ? ` ${r.unit}` : ""}
                    </td>
                    <td className="py-1.5">
                      <Badge tone={r.confidence === "high" ? "green" : r.confidence === "medium" ? "amber" : "red"}>{r.confidence === "high" ? "Cao" : r.confidence === "medium" ? "Vừa" : "Thấp"}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {a.nameplate && (
          <dl className="mt-3 grid gap-2 sm:grid-cols-3">
            {(
              [
                ["Hãng", a.nameplate.brand],
                ["Model", a.nameplate.model],
                ["Serial", a.nameplate.serial],
                ["Điện áp", a.nameplate.voltage],
                ["Công suất", a.nameplate.power],
                ["Ngày SX", a.nameplate.manufactureDate],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-slate-600">{k}</dt>
                <dd className="font-mono">{v ?? "—"}</dd>
              </div>
            ))}
          </dl>
        )}
        {a.uncertainties.length > 0 && (
          <div className="mt-3">
            <Notice level="warning" title="Chưa chắc chắn — kiểm lại trên máy">
              <ul className="list-disc pl-5">
                {a.uncertainties.map((u, i) => (
                  <li key={i}>{u}</li>
                ))}
              </ul>
            </Notice>
          </div>
        )}
      </Card>

      {e.readingIssues.length > 0 && (
        <Card title="Đối chiếu dải thông số">
          <IssueList issues={e.readingIssues} />
        </Card>
      )}
      {e.matchedModel && (
        <Card title={`Máy trong danh mục: ${e.matchedModel.code}`}>
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Badge>{e.matchedModel.familyLabel}</Badge>
            <HmiBadge system={e.matchedModel.hmiSystem} />
            <StatusBadge status={e.matchedModel.status} />
          </div>
          <FlagList flags={e.matchedModel.flags} />
        </Card>
      )}
      {e.inverterFaults.map((f) => (
        <Card key={f.code} title={`${f.code} — ${f.name}`}>
          <StatusBadge status={f.status} />
          {f.causes.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {f.causes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
          <p className="mt-2 font-semibold">Kiểm tra</p>
          <ul className="list-disc pl-5">
            {f.checks.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function Vision() {
  const online = useOnline();
  const opts = useApiOptions();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [task, setTask] = useState<VisionTask>("auto");
  const [model, setModel] = useState("");
  const [hmi, setHmi] = useState<"" | HmiSystem>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<VisionResponse | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="flex flex-col gap-4">
      {!online && <Notice level="warning" title="Cần mạng">Phân tích ảnh cần kết nối Internet.</Notice>}
      <Card title="Chụp hoặc chọn ảnh">
        <div className="flex flex-col gap-3">
          <input
            type="file"
            accept="image/*"
            capture="environment"
            aria-label="Chọn ảnh"
            className="block w-full text-base file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand file:px-4 file:font-semibold file:text-white"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setRes(null);
              setErr(null);
            }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt="Ảnh đã chọn" className="max-h-80 w-auto self-start rounded-lg border border-slate-200 object-contain" />}
          <Field label="Loại ảnh" htmlFor="vs-task">
            <select id="vs-task" className="input" value={task} onChange={(e) => setTask(e.target.value as VisionTask)}>
              {TASKS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Mã máy (gợi ý)" htmlFor="vs-model">
              <input id="vs-model" className="input font-mono" value={model} onChange={(e) => setModel(e.target.value)} />
            </Field>
            <Field label="Hệ HMI (gợi ý)" htmlFor="vs-hmi">
              <select id="vs-hmi" className="input" value={hmi} onChange={(e) => setHmi(e.target.value as "" | HmiSystem)}>
                <option value="">Không rõ</option>
                <option value="windows">HMI Windows</option>
                <option value="linux">HMI Linux</option>
              </select>
            </Field>
          </div>
          <Button
            icon="spark"
            className="self-start"
            disabled={!file || !online || busy}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              setErr(null);
              try {
                const img = await resizeImageForVision(file);
                const r = await analyzeImage(
                  {
                    imageBase64: img.imageBase64,
                    mediaType: img.mediaType,
                    task,
                    hint: { ...(model.trim() ? { modelCode: model.trim() } : {}), ...(hmi ? { hmiSystem: hmi } : {}) },
                  },
                  opts,
                );
                if (isApiError(r)) setErr(r.message);
                else setRes(r);
              } catch (e) {
                setErr(e instanceof Error ? e.message : "Không đọc được ảnh.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Đang phân tích…" : "Phân tích ảnh"}
          </Button>
          {err && <Notice level="error">{err}</Notice>}
        </div>
      </Card>
      {res && <VisionResult res={res} />}
    </div>
  );
}

export function AssistantScreen() {
  const [tab, setTab] = useState<Tab>("copilot");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Trợ lý AI" subtitle="Hỏi đáp theo dữ liệu chuẩn Hợp Phát và đọc ảnh HMI / nhãn thông số / màn hình lỗi." />
      <Segmented<Tab>
        ariaLabel="Chế độ trợ lý"
        value={tab}
        onChange={setTab}
        options={[
          { value: "copilot", label: "Hỏi đáp (Copilot)" },
          { value: "vision", label: "Đọc ảnh (Vision)" },
        ]}
      />
      {tab === "copilot" ? <Copilot /> : <Vision />}
    </div>
  );
}
