/**
 * Nhập câu hỏi bằng giọng nói (tiếng Việt) cho khung chat.
 * - APK (Capacitor Android): WebView không có Web Speech API ⇒ dùng dịch vụ nhận dạng giọng nói của Android
 *   qua plugin `@capacitor-community/speech-recognition` (tự xin quyền micro RECORD_AUDIO).
 * - Trình duyệt (Chrome / Edge / Safari): Web Speech API `SpeechRecognition` / `webkitSpeechRecognition`.
 * Lỗi luôn trả về thông báo tiếng Việt để hiện cho người dùng (không im lặng).
 */

export type VoiceBackend = "native" | "web" | "none";

export interface VoiceCallbacks {
  /** Văn bản tạm thời trong lúc nói (chỉ trình duyệt hỗ trợ) */
  onPartial?: (text: string) => void;
  /** Văn bản cuối cùng */
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  /** Kết thúc phiên (thành công, lỗi hoặc người dùng bấm dừng) */
  onEnd: () => void;
}

export interface VoiceSession {
  stop: () => void;
}

type WebRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

/** Không nhận được chữ nào sau N ms ⇒ tự dừng (trình duyệt không có dịch vụ nhận dạng có thể treo vô hạn). */
export const VOICE_IDLE_TIMEOUT_MS = 10_000;

function webRecognitionCtor(): (new () => WebRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => WebRecognition; webkitSpeechRecognition?: new () => WebRecognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/** Cách nhận dạng giọng nói khả dụng trên thiết bị này (đồng bộ, dùng để hiện / ẩn nút micro). */
export function detectVoiceBackend(): VoiceBackend {
  if (isNativeApp()) return "native";
  if (webRecognitionCtor()) return "web";
  return "none";
}

/** Thông báo lỗi tiếng Việt cho mã lỗi Web Speech / Android SpeechRecognizer (pure, dùng trong test). */
export function voiceErrorMessage(code: string): string {
  const c = code.toLowerCase();
  if (/not-allowed|permission|service-not-allowed|insufficient/.test(c)) {
    return "Chưa có quyền dùng micro — cho phép Micro cho ứng dụng / trang web rồi thử lại.";
  }
  if (/audio-capture|audio recording|^audio|error_audio/.test(c)) return "Không mở được micro (micro đang bận hoặc không có).";
  if (/no-speech|no match|didn't understand|speech timeout|speech input/.test(c)) return "Không nghe rõ giọng nói — bấm micro và nói lại gần máy hơn.";
  if (/network|server/.test(c)) return "Nhận dạng giọng nói cần mạng (dịch vụ Google) — kiểm tra kết nối rồi thử lại.";
  if (/busy/.test(c)) return "Dịch vụ nhận dạng giọng nói đang bận — thử lại sau vài giây.";
  if (/aborted|client side|client/.test(c)) return "";
  if (/language/.test(c)) return "Máy chưa hỗ trợ nhận dạng tiếng Việt — cài gói ngôn ngữ Tiếng Việt cho Google Voice Typing.";
  return `Không nhận dạng được giọng nói (${code}).`;
}

async function startNative(lang: string, cb: VoiceCallbacks): Promise<VoiceSession> {
  const { SpeechRecognition } = await import("@capacitor-community/speech-recognition");
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(guard);
    cb.onEnd();
  };
  const guard = setTimeout(() => {
    void SpeechRecognition.stop().catch(() => undefined);
    end();
  }, 60_000);

  try {
    const { available } = await SpeechRecognition.available();
    if (!available) throw new Error("Máy chưa có dịch vụ nhận dạng giọng nói — cài / bật ứng dụng Google (Voice Typing) rồi thử lại.");
    let perm = await SpeechRecognition.checkPermissions();
    if (perm.speechRecognition !== "granted") perm = await SpeechRecognition.requestPermissions();
    if (perm.speechRecognition !== "granted") throw new Error(voiceErrorMessage("permission"));
  } catch (err) {
    cb.onError(err instanceof Error ? err.message : voiceErrorMessage(String(err)));
    end();
    return { stop: () => undefined };
  }

  // partialResults=false: Promise trả kết quả cuối hoặc lỗi rõ ràng (ổn định hơn chế độ partial của plugin).
  SpeechRecognition.start({ language: lang, maxResults: 1, partialResults: false, popup: false })
    .then((res) => {
      const text = res.matches?.[0]?.trim() ?? "";
      if (text) cb.onFinal(text);
      else cb.onError(voiceErrorMessage("no match"));
    })
    .catch((err: unknown) => {
      const msg = voiceErrorMessage(err instanceof Error ? err.message : String(err));
      if (msg) cb.onError(msg);
    })
    .finally(end);

  return {
    stop: () => {
      void SpeechRecognition.stop().catch(() => undefined);
    },
  };
}

function startWeb(lang: string, cb: VoiceCallbacks): VoiceSession {
  const Ctor = webRecognitionCtor();
  if (!Ctor) {
    cb.onError("Trình duyệt này chưa hỗ trợ nhập giọng nói — dùng Chrome / Edge, hoặc bản APK.");
    cb.onEnd();
    return { stop: () => undefined };
  }
  const rec = new Ctor();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = "";
  let reported = false;
  let ended = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const finish = () => {
    if (ended) return;
    ended = true;
    clearTimeout(idle);
    if (finalText.trim()) cb.onFinal(finalText.trim());
    else if (!reported) cb.onError(voiceErrorMessage("no-speech"));
    cb.onEnd();
  };
  const armIdle = () => {
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (!finalText.trim() && !reported) {
        reported = true;
        cb.onError("Không nhận được kết quả nhận dạng giọng nói — trình duyệt này có thể không có dịch vụ nhận dạng. Dùng Chrome / Edge có mạng, hoặc bản APK.");
      }
      try {
        (rec.abort ?? rec.stop).call(rec);
      } catch {
        /* bỏ qua */
      }
      finish();
    }, VOICE_IDLE_TIMEOUT_MS);
  };
  rec.onresult = (ev) => {
    armIdle();
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
      const r = ev.results[i]!;
      if (r.isFinal) finalText += r[0]!.transcript;
      else interim += r[0]!.transcript;
    }
    cb.onPartial?.((finalText + interim).trim());
  };
  rec.onerror = (ev) => {
    const msg = voiceErrorMessage(ev.error);
    if (msg) {
      reported = true;
      cb.onError(msg);
    }
  };
  rec.onend = finish;
  try {
    rec.start();
    armIdle();
  } catch (err) {
    reported = true;
    cb.onError(voiceErrorMessage(err instanceof Error ? err.message : String(err)));
    finish();
  }
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {
        /* bỏ qua */
      }
      // Một số trình duyệt không phát onend sau stop() ⇒ chốt phiên sau 1,5 s.
      setTimeout(finish, 1500);
    },
  };
}

/** Bắt đầu nghe 1 câu. Gọi `stop()` để kết thúc sớm. */
export async function startVoiceInput(cb: VoiceCallbacks, lang = "vi-VN"): Promise<VoiceSession> {
  const backend = detectVoiceBackend();
  if (backend === "native") return startNative(lang, cb);
  return startWeb(lang, cb);
}
