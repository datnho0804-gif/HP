"use client";

import { useEffect, useRef, useState } from "react";
import { isApiError, listBackups, fetchBackup, pushBackup } from "@/lib/api/client";
import { SETTING_KEYS, getDb, getDeviceId, setSetting, nowIso } from "@/lib/db";
import {
  FIELD_SHARE_COLLECTIONS,
  QrFrameAssembler,
  backupFileName,
  encodeBundleToQrFrames,
  exportBackup,
  parseBackupJson,
  renderQrDataUrls,
  serializeBundle,
} from "@/lib/offline-backup";
import { createQrDetector, isQrScanSupported, splitPastedFrames } from "@/lib/qr-scan";
import { formatDateVi } from "@/lib/text";
import type { BackupBundle, QrAssemblyProgress, SyncBackupListItem } from "@/types/contracts";
import { useApiOptions, useMounted, useOnline, useSetting } from "../hooks";
import { COLLECTION_LABELS, ImportPreview } from "../ImportPreview";
import { PassportSelect } from "../PassportSelect";
import { Button, Card, CopyButton, Field, Loading, Notice, PageHeader, Segmented, Toggle, downloadText } from "../ui";

type Tab = "json" | "qr" | "sync";


// ============================================================================
// JSON
// ============================================================================

function JsonTab() {
  const [last, , loaded] = useSetting<string | null>(SETTING_KEYS.lastBackupAt, null);
  const [exported, setExported] = useState<BackupBundle | null>(null);
  const [parsed, setParsed] = useState<BackupBundle | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  async function doExport(share: boolean) {
    const bundle = await exportBackup(getDb());
    const name = backupFileName(bundle);
    const text = serializeBundle(bundle);
    if (share) {
      const file = new File([text], name, { type: "application/json" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name }).catch(() => undefined);
      } else downloadText(name, text);
    } else downloadText(name, text);
    await setSetting(getDb(), SETTING_KEYS.lastBackupAt, nowIso());
    setExported(bundle);
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card title="Xuất file sao lưu">
        <p className="mb-3 text-slate-700">
          Toàn bộ dữ liệu trên máy (Passport, công thức 40 ô nhớ / Cấu hình Linux, E-Form, vật tư, phiên hiệu chỉnh, cài đặt — trừ token API) thành 1 file JSON có checksum.
        </p>
        {loaded && <p className="mb-3 text-sm text-slate-600">Lần gần nhất: {last ? formatDateVi(last) : "chưa có"}</p>}
        <div className="flex flex-wrap gap-2">
          <Button icon="download" onClick={() => doExport(false)}>
            Tải file JSON
          </Button>
          <Button variant="secondary" icon="upload" onClick={() => doExport(true)}>
            Chia sẻ file (Zalo, Drive…)
          </Button>
        </div>
        {exported && (
          <Notice level="info" title="Đã xuất">
            {exported.collections.map((c) => `${COLLECTION_LABELS[c]} ${exported.counts[c] ?? 0}`).join(" · ")}
          </Notice>
        )}
      </Card>
      <Card title="Nhập file sao lưu">
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="block w-full text-base file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand file:px-4 file:font-semibold file:text-white"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            setParsed(null);
            setErrors([]);
            if (!f) return;
            const res = await parseBackupJson(await f.text());
            if (res.ok) setParsed(res.bundle);
            else setErrors(res.errors);
          }}
        />
        <div className="mt-3 flex flex-col gap-2">
          {errors.length > 0 && <Notice level="error" title="File không hợp lệ">{errors.join(" ")}</Notice>}
          {parsed && <ImportPreview bundle={parsed} />}
        </div>
      </Card>
    </div>
  );
}

// ============================================================================
// QR
// ============================================================================

function QrSend() {
  const [passportId, setPassportId] = useState("");
  const [frames, setFrames] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!auto || images.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % images.length), 1800);
    return () => clearInterval(t);
  }, [auto, images.length]);

  return (
    <Card title="Gửi bằng QR">
      <p className="mb-3 text-slate-700">Chia sẻ Passport, công thức và E-Form sang máy khác không cần mạng: máy nhận quét lần lượt từng khung.</p>
      <PassportSelect id="qr-passport" value={passportId} onChange={(id) => setPassportId(id)} label="Phạm vi" hint="Để trống = tất cả Passport, công thức, E-Form." />
      <Button
        className="mt-3"
        icon="qr"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const bundle = await exportBackup(getDb(), { collections: FIELD_SHARE_COLLECTIONS, passportIds: passportId ? [passportId] : undefined });
          const f = encodeBundleToQrFrames(bundle);
          setFrames(f);
          setImages(await renderQrDataUrls(f, { width: 480 }));
          setIdx(0);
          setBusy(false);
        }}
      >
        {busy ? "Đang tạo…" : "Tạo mã QR"}
      </Button>
      {images.length > 0 && (
        <div className="mt-4 flex flex-col items-center gap-3">
          {images.length > 40 && <Notice level="warning">{images.length} khung — dữ liệu lớn, nên dùng file JSON.</Notice>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={images[idx]} alt={`Mã QR khung ${idx + 1}/${images.length}`} className="w-full max-w-sm rounded-lg border border-slate-200 bg-white" />
          <p className="text-lg font-semibold">
            Khung {idx + 1} / {images.length}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="secondary" icon="chevronLeft" onClick={() => setIdx((i) => (i - 1 + images.length) % images.length)}>
              Trước
            </Button>
            <Button variant="secondary" icon="chevronRight" onClick={() => setIdx((i) => (i + 1) % images.length)}>
              Sau
            </Button>
          </div>
          <Toggle id="qr-auto" checked={auto} onChange={setAuto} label="Tự chuyển khung" />
          <CopyButton text={frames.join("\n")} label="Sao chép dạng văn bản" />
        </div>
      )}
    </Card>
  );
}

function QrReceive() {
  const mounted = useMounted();
  const asmRef = useRef(new QrFrameAssembler());
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<QrAssemblyProgress | null>(null);
  const [bundle, setBundle] = useState<BackupBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const supported = mounted && isQrScanSupported();

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }
  useEffect(() => stop, []);

  async function feed(texts: string[]) {
    for (const t of texts) {
      try {
        setProgress(asmRef.current.add(t));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }
    const p = asmRef.current.progress();
    if (p.complete) {
      stop();
      const res = await asmRef.current.assemble();
      if (res.ok) setBundle(res.bundle);
      else setError(res.errors.join(" "));
    }
  }

  async function start() {
    setError(null);
    const detector = createQrDetector();
    if (!detector) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setScanning(true);
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      const seen = new Set<string>();
      const loop = async () => {
        if (!streamRef.current) return;
        try {
          const codes = await detector.detect(video);
          const fresh = codes.map((c) => c.rawValue).filter((v) => !seen.has(v));
          fresh.forEach((v) => seen.add(v));
          if (fresh.length) await feed(fresh);
        } catch {
          /* khung hình chưa sẵn sàng */
        }
        if (streamRef.current) setTimeout(loop, 250);
      };
      void loop();
    } catch {
      setError("Không mở được camera — kiểm tra quyền camera hoặc dán khung bằng văn bản.");
      stop();
    }
  }

  function reset() {
    asmRef.current.reset();
    setProgress(null);
    setBundle(null);
    setError(null);
  }

  return (
    <Card title="Nhận bằng QR">
      {bundle ? (
        <div className="flex flex-col gap-3">
          <ImportPreview bundle={bundle} />
          <Button variant="ghost" onClick={reset}>
            Nhận lượt khác
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {supported ? (
            <>
              <video ref={videoRef} className={scanning ? "aspect-square w-full max-w-sm rounded-lg bg-black object-cover" : "hidden"} muted playsInline />
              {scanning ? (
                <Button variant="secondary" onClick={stop}>
                  Dừng quét
                </Button>
              ) : (
                <Button icon="camera" onClick={start} className="self-start">
                  Bật camera quét
                </Button>
              )}
            </>
          ) : (
            mounted && <Notice level="info">Thiết bị không hỗ trợ quét QR trong app — dán các khung dạng văn bản bên dưới.</Notice>
          )}
          {progress && (
            <div>
              <p className="font-medium">
                Đã nhận {progress.received}/{progress.total ?? "?"} khung
                {progress.missing.length > 0 && progress.missing.length <= 20 && <span className="text-slate-600"> — thiếu {progress.missing.join(", ")}</span>}
              </p>
              <div className="mt-1 h-3 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full bg-brand transition-all" style={{ width: `${progress.total ? (progress.received / progress.total) * 100 : 0}%` }} />
              </div>
            </div>
          )}
          {error && <Notice level="error">{error}</Notice>}
          <Field label="Hoặc dán khung (mỗi dòng 1 khung HPQR1|…)" htmlFor="qr-paste">
            <textarea id="qr-paste" className="input font-mono text-sm" value={pasted} onChange={(e) => setPasted(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={!pasted.trim()}
              onClick={async () => {
                const frames = splitPastedFrames(pasted);
                if (frames.length === 0) setError("Không thấy khung HPQR1 nào trong văn bản.");
                else await feed(frames);
                setPasted("");
              }}
            >
              Thêm khung
            </Button>
            {progress && (
              <Button variant="ghost" onClick={reset}>
                Làm lại
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

// ============================================================================
// Supabase
// ============================================================================

function SyncTab() {
  const online = useOnline();
  const opts = useApiOptions();
  const [items, setItems] = useState<SyncBackupListItem[] | null>(null);
  const [msg, setMsg] = useState<{ level: "info" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<BackupBundle | null>(null);

  async function refresh() {
    const deviceId = await getDeviceId(getDb());
    const res = await listBackups({ deviceId, limit: 20 }, opts);
    if (isApiError(res)) setMsg({ level: "error", text: res.message });
    else setItems(res.items);
  }

  return (
    <div className="flex flex-col gap-4">
      {!online && <Notice level="warning" title="Đang offline">Đồng bộ Supabase cần mạng. Dữ liệu vẫn an toàn trên máy — dùng file JSON hoặc QR.</Notice>}
      <Card title="Sao lưu lên Supabase (tùy chọn)">
        <p className="mb-3 text-slate-700">Gửi bản sao lưu đầy đủ lên máy chủ. Bản trùng nội dung (cùng checksum) không bị lưu lại.</p>
        <div className="flex flex-wrap gap-2">
          <Button
            icon="upload"
            disabled={!online || busy}
            onClick={async () => {
              setBusy(true);
              setMsg(null);
              const bundle = await exportBackup(getDb());
              const res = await pushBackup(bundle, opts);
              setBusy(false);
              if (isApiError(res)) setMsg({ level: "error", text: res.message });
              else {
                await setSetting(getDb(), SETTING_KEYS.lastBackupAt, nowIso());
                setMsg({ level: "info", text: res.deduplicated ? "Bản này đã có trên máy chủ." : `Đã lưu lúc ${formatDateVi(res.storedAt)}.` });
                void refresh();
              }
            }}
          >
            {busy ? "Đang gửi…" : "Sao lưu ngay"}
          </Button>
          <Button variant="secondary" disabled={!online} onClick={refresh}>
            Xem các bản đã lưu
          </Button>
        </div>
        {msg && (
          <div className="mt-3">
            <Notice level={msg.level}>{msg.text}</Notice>
          </div>
        )}
      </Card>
      {items && (
        <Card title="Bản sao lưu trên máy chủ (thiết bị này)">
          {items.length === 0 ? (
            <p className="text-slate-600">Chưa có bản nào.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-100">
              {items.map((it) => (
                <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {formatDateVi(it.storedAt)} · {(it.sizeBytes / 1024).toFixed(0)} KB
                    <span className="block text-sm text-slate-600">
                      Passport {it.counts.passports ?? 0} · E-Form {it.counts.eforms ?? 0} · Công thức {it.counts.recipes ?? 0}
                    </span>
                  </span>
                  <Button
                    variant="secondary"
                    disabled={!online}
                    onClick={async () => {
                      const res = await fetchBackup(it.id, opts);
                      if (isApiError(res)) setMsg({ level: "error", text: res.message });
                      else setRestore(res.bundle);
                    }}
                  >
                    Khôi phục
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {restore && (
        <Card title="Khôi phục từ máy chủ">
          <ImportPreview bundle={restore} />
        </Card>
      )}
    </div>
  );
}

export function BackupScreen() {
  const [tab, setTab] = useState<Tab>("json");
  const mounted = useMounted();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Sao lưu" subtitle="Dữ liệu chính nằm trên máy này (IndexedDB). Sao lưu thường xuyên bằng file JSON, QR hoặc Supabase." />
      <Segmented<Tab>
        ariaLabel="Cách sao lưu"
        value={tab}
        onChange={setTab}
        options={[
          { value: "json", label: "File JSON" },
          { value: "qr", label: "QR ngoại tuyến" },
          { value: "sync", label: "Supabase" },
        ]}
      />
      {!mounted ? (
        <Loading />
      ) : (
        <>
          {tab === "json" && <JsonTab />}
          {tab === "qr" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <QrSend />
              <QrReceive />
            </div>
          )}
          {tab === "sync" && <SyncTab />}
        </>
      )}
    </div>
  );
}
