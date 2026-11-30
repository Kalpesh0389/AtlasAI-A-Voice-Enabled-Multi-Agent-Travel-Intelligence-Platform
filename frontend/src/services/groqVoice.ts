// ─────────────────────────────────────────────────────────────────────────────
// Groq Voice Service
// • Speech-to-Text  → Groq Whisper API (whisper-large-v3-turbo) with automatic
//                     browser Web Speech API fallback when Groq key is absent
//                     or auth fails
// • Text-to-Speech  → Browser SpeechSynthesis (language-aware)
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_BASE = "https://api.groq.com/openai/v1";
const WHISPER_MODEL = "whisper-large-v3-turbo";

const WHISPER_SUPPORTED_LANGS = new Set([
  "en", "hi", "bn", "te", "mr", "ta", "gu", "kn", "ml", "pa", "ur",
  "fr", "es", "de", "pt", "ar", "ja", "zh", "ko", "ru", "it", "tr",
  "th", "vi", "id", "nl", "pl", "sv",
]);

let groqAuthFailedInSession = false;

function getGroqApiKey(): string {
  return ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || "").trim();
}

export function resetGroqVoiceSessionState(): void {
  groqAuthFailedInSession = false;
}

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface RecordingHandle {
  /** Stop recording and return the audio Blob */
  stop: () => Promise<Blob>;
  /** Abort without returning audio */
  abort: () => void;
}

export interface VoiceSessionHandle {
  /** Stop capturing and return the transcribed text */
  stop: () => Promise<string>;
  /** Abort without transcribing */
  abort: () => void;
  /** Which capture backend is active for this session */
  mode: "groq" | "webspeech";
}

export interface VoiceSessionOptions {
  language?: string;
  onInterimText?: (text: string) => void;
  onAutoEnd?: () => void;
}

export interface VoiceErrorNotice {
  title: string;
  description: string;
  destructive: boolean;
}

type SpeechRecognitionCtor = new () => {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onresult: ((e: {
    resultIndex: number;
    results: ArrayLike<{
      isFinal: boolean;
      length: number;
      [index: number]: { transcript: string; confidence?: number };
    }>;
  }) => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function dispatchVoiceEvent(name: "atlas-voice-pause" | "atlas-voice-resume"): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(name));
  }
}

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isVoiceSupported(): boolean {
  const hasMedia =
    typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  return hasMedia || Boolean(getSpeechRecognitionCtor());
}

/** Pick the best MediaRecorder MIME type supported by this browser */
function getBestMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/ogg",
    "audio/mp4",
    "",
  ];
  return candidates.find((t) => !t || MediaRecorder.isTypeSupported(t)) ?? "";
}

/** Strip codec suffix (e.g. `audio/webm;codecs=opus` -> `audio/webm`) for Whisper multipart upload */
export function normalizeAudioMime(mimeType: string): string {
  const lower = (mimeType || "").toLowerCase();
  if (lower.includes("ogg")) return "audio/ogg";
  if (lower.includes("mp4") || lower.includes("m4a")) return "audio/mp4";
  if (lower.includes("wav")) return "audio/wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "audio/mpeg";
  return "audio/webm";
}

/** Map MIME type → file extension Groq accepts */
function mimeToExt(mimeType: string): string {
  const normalized = normalizeAudioMime(mimeType);
  if (normalized === "audio/ogg") return "ogg";
  if (normalized === "audio/mp4") return "mp4";
  if (normalized === "audio/wav") return "wav";
  if (normalized === "audio/mpeg") return "mp3";
  return "webm";
}

function buildAudioUploadFile(audioBlob: Blob): { file: Blob; filename: string } {
  const cleanMime = normalizeAudioMime(audioBlob.type);
  const ext = mimeToExt(cleanMime);
  const filename = `recording.${ext}`;
  if (typeof File !== "undefined") {
    return {
      file: new File([audioBlob], filename, { type: cleanMime }),
      filename,
    };
  }
  return {
    file: new Blob([audioBlob], { type: cleanMime }),
    filename,
  };
}

function parseWhisperResponseText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { text?: unknown };
      if (typeof parsed.text === "string") return parsed.text.trim();
    } catch {
      /* fall through to plain text */
    }
  }
  return trimmed;
}

// ─────────────────────────────────────────────────────────────────────────────
// Recording (MediaRecorder for Groq Whisper)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Start recording from the microphone.
 * Returns a handle with `stop()` and `abort()` methods.
 *
 * @throws if the user denies microphone permission
 */
export async function startGroqRecording(): Promise<RecordingHandle> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("VOICE_NOT_SUPPORTED");
  }

  // Pause background wake-word SpeechRecognition so it does not contend for the mic.
  dispatchVoiceEvent("atlas-voice-pause");
  await new Promise((r) => setTimeout(r, 150));

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      dispatchVoiceEvent("atlas-voice-resume");
      throw new Error("MIC_BLOCKED");
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (fallbackErr) {
      dispatchVoiceEvent("atlas-voice-resume");
      throw fallbackErr;
    }
  }

  const mimeType = getBestMimeType();
  let mediaRecorder: MediaRecorder;
  try {
    mediaRecorder = new MediaRecorder(
      stream,
      mimeType ? { mimeType } : undefined,
    );
  } catch {
    mediaRecorder = new MediaRecorder(stream);
  }

  const chunks: Blob[] = [];
  let stopped = false;

  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  // Collect in 250 ms slices for reliable container chunks
  mediaRecorder.start(250);

  const cleanupStream = () => {
    stream.getTracks().forEach((t) => t.stop());
    dispatchVoiceEvent("atlas-voice-resume");
  };

  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        if (stopped) {
          reject(new Error("Recording already stopped"));
          return;
        }
        stopped = true;
        mediaRecorder.onstop = () => {
          cleanupStream();
          const blob = new Blob(chunks, {
            type: normalizeAudioMime(mediaRecorder.mimeType || mimeType || "audio/webm"),
          });
          resolve(blob);
        };
        mediaRecorder.onerror = () => {
          cleanupStream();
          reject(new Error("MICROPHONE_CAPTURE_ERROR"));
        };
        try {
          if (mediaRecorder.state !== "inactive") {
            mediaRecorder.stop();
          } else {
            cleanupStream();
            resolve(
              new Blob(chunks, {
                type: normalizeAudioMime(mediaRecorder.mimeType || mimeType || "audio/webm"),
              }),
            );
          }
        } catch (err) {
          cleanupStream();
          reject(err);
        }
      }),

    abort: () => {
      if (stopped) return;
      stopped = true;
      try {
        if (mediaRecorder.state !== "inactive") mediaRecorder.stop();
      } catch {
        /* ignore */
      }
      cleanupStream();
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Transcription (Groq Whisper)
// ─────────────────────────────────────────────────────────────────────────────

async function postGroqTranscription(
  apiKey: string,
  audioBlob: Blob,
  langCode?: string,
): Promise<Response> {
  const { file, filename } = buildAudioUploadFile(audioBlob);
  const formData = new FormData();
  formData.append("file", file, filename);
  formData.append("model", WHISPER_MODEL);
  formData.append("response_format", "text");
  if (langCode) {
    formData.append("language", langCode);
  }

  return fetch(`${GROQ_BASE}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });
}

/**
 * Transcribe an audio Blob using Groq's Whisper API.
 *
 * @param audioBlob  – Blob from MediaRecorder
 * @param language   – BCP-47 / ISO 639-1 language code (e.g. "hi", "en", "ta")
 */
export async function transcribeWithGroq(
  audioBlob: Blob,
  language = "en",
): Promise<string> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    throw new Error("GROQ_NOT_CONFIGURED");
  }

  // Container header alone without captured speech frames is typically < 250 bytes
  if (!audioBlob || audioBlob.size < 250) {
    throw new Error("EMPTY_AUDIO");
  }

  const rawCode = (language || "en").split("-")[0].toLowerCase();
  const langCode =
    rawCode && rawCode !== "en" && WHISPER_SUPPORTED_LANGS.has(rawCode)
      ? rawCode
      : undefined;

  let res = await postGroqTranscription(apiKey, audioBlob, langCode);

  // If Groq rejected an optional language hint with 400, retry with auto-detect
  if (res.status === 400 && langCode) {
    res = await postGroqTranscription(apiKey, audioBlob, undefined);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("RATE_LIMIT");
    if (res.status === 401 || res.status === 403) {
      groqAuthFailedInSession = true;
      throw new Error("INVALID_API_KEY");
    }
    if (res.status === 400 && /too short|empty|no audio|could not process/i.test(errText)) {
      throw new Error("EMPTY_AUDIO");
    }
    throw new Error(`Whisper [${res.status}]: ${errText.slice(0, 200)}`);
  }

  const text = await res.text();
  return parseWhisperResponseText(text);
}

// ─────────────────────────────────────────────────────────────────────────────
// Unified Voice Session (Groq Whisper with automatic Web Speech fallback)
// ─────────────────────────────────────────────────────────────────────────────

function startWebSpeechSession(options: VoiceSessionOptions = {}): VoiceSessionHandle {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    throw new Error("GROQ_NOT_CONFIGURED");
  }

  dispatchVoiceEvent("atlas-voice-pause");

  const recognition = new Ctor();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = LANG_TO_BCP47[options.language || "en"] ?? "en-IN";

  let finalTranscript = "";
  let interimTranscript = "";
  let ended = false;
  let aborted = false;
  let fatalError: Error | null = null;
  let resolveWaiter: (() => void) | null = null;

  const markEnded = () => {
    ended = true;
    dispatchVoiceEvent("atlas-voice-resume");
    if (resolveWaiter) {
      const done = resolveWaiter;
      resolveWaiter = null;
      done();
    }
  };

  recognition.onresult = (event) => {
    let nextFinal = finalTranscript;
    let nextInterim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const text = res[0]?.transcript ?? "";
      if (res.isFinal) {
        nextFinal = `${nextFinal} ${text}`.trim();
      } else {
        nextInterim = `${nextInterim} ${text}`.trim();
      }
    }
    finalTranscript = nextFinal;
    interimTranscript = nextInterim;
    const combined = `${finalTranscript} ${interimTranscript}`.trim();
    if (combined) {
      options.onInterimText?.(combined);
    }
  };

  recognition.onerror = (e) => {
    const code = e?.error || "";
    if (code === "not-allowed" || code === "service-not-allowed") {
      fatalError = new Error("MIC_BLOCKED");
    } else if (code === "audio-capture") {
      fatalError = new Error("NO_MICROPHONE");
    } else if (code === "network") {
      fatalError = new Error("SPEECH_NETWORK");
    } else if (code !== "no-speech" && code !== "aborted") {
      fatalError = new Error(`SpeechRecognition error: ${code || "unknown"}`);
    }
  };

  recognition.onend = () => {
    const wasManual = Boolean(resolveWaiter) || aborted;
    markEnded();
    if (!wasManual && !aborted) {
      options.onAutoEnd?.();
    }
  };

  try {
    recognition.start();
  } catch (err) {
    dispatchVoiceEvent("atlas-voice-resume");
    throw err;
  }

  return {
    mode: "webspeech",
    stop: async () => {
      if (!ended) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            markEnded();
            resolve();
          }, 1500);
          resolveWaiter = () => {
            clearTimeout(timer);
            resolve();
          };
          try {
            recognition.stop();
          } catch {
            clearTimeout(timer);
            markEnded();
            resolve();
          }
        });
      }

      if (fatalError) throw fatalError;
      const text = `${finalTranscript} ${interimTranscript}`.trim();
      if (!text) throw new Error("EMPTY_AUDIO");
      return text;
    },
    abort: () => {
      if (aborted) return;
      aborted = true;
      try {
        if (recognition.abort) recognition.abort();
        else recognition.stop();
      } catch {
        /* ignore */
      }
      markEnded();
    },
  };
}

/**
 * Starts a voice capture + transcription session.
 * Uses Groq Whisper when `VITE_GROQ_API_KEY` is configured and valid,
 * and falls back automatically to the browser Web Speech API otherwise.
 */
export async function startVoiceSession(
  options: VoiceSessionOptions = {},
): Promise<VoiceSessionHandle> {
  const apiKey = getGroqApiKey();
  const canUseMediaRecorder =
    typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

  if (apiKey && !groqAuthFailedInSession && canUseMediaRecorder) {
    const recording = await startGroqRecording();
    return {
      mode: "groq",
      stop: async () => {
        const blob = await recording.stop();
        return transcribeWithGroq(blob, options.language || "en");
      },
      abort: () => recording.abort(),
    };
  }

  if (getSpeechRecognitionCtor()) {
    return startWebSpeechSession(options);
  }

  if (!apiKey) {
    throw new Error("GROQ_NOT_CONFIGURED");
  }
  throw new Error("VOICE_NOT_SUPPORTED");
}

export function formatVoiceError(err: unknown): VoiceErrorNotice {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const lower = msg.toLowerCase();

  if (msg === "EMPTY_AUDIO") {
    return {
      title: "No speech detected",
      description: "Speak clearly into your microphone and try again.",
      destructive: false,
    };
  }
  if (msg === "RATE_LIMIT") {
    return {
      title: "Rate limited",
      description: "Voice transcription is temporarily rate-limited. Please wait a moment.",
      destructive: true,
    };
  }
  if (msg === "INVALID_API_KEY") {
    const hasSpeechFallback = Boolean(getSpeechRecognitionCtor());
    return {
      title: "Groq API key error",
      description: hasSpeechFallback
        ? "Groq key is invalid — switched to browser voice input. Tap the mic to speak again."
        : "Groq API key is invalid or expired. Please type instead.",
      destructive: true,
    };
  }
  if (msg === "GROQ_NOT_CONFIGURED") {
    return {
      title: "Voice not configured",
      description:
        "Browser speech recognition is unavailable here and VITE_GROQ_API_KEY is not set. Please type instead.",
      destructive: true,
    };
  }
  if (
    msg === "MIC_BLOCKED" ||
    lower.includes("not-allowed") ||
    lower.includes("permission") ||
    lower.includes("denied")
  ) {
    return {
      title: "Microphone blocked",
      description: "Please allow microphone access in your browser settings.",
      destructive: true,
    };
  }
  if (msg === "NO_MICROPHONE" || lower.includes("notfounderror")) {
    return {
      title: "No microphone found",
      description: "Connect a microphone and try again.",
      destructive: true,
    };
  }
  if (msg === "SPEECH_NETWORK") {
    return {
      title: "Speech service unavailable",
      description: "Browser speech recognition needs an active connection. Please try again or type.",
      destructive: true,
    };
  }
  if (msg === "VOICE_NOT_SUPPORTED") {
    return {
      title: "Voice not supported",
      description: "Audio recording isn't available in this browser.",
      destructive: true,
    };
  }

  return {
    title: "Transcription failed",
    description: msg
      ? `${msg}. Please try again or type instead.`
      : "Could not understand audio. Please type instead.",
    destructive: true,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Text-to-Speech (language-aware browser SpeechSynthesis)
// ─────────────────────────────────────────────────────────────────────────────

// Map app language codes → BCP-47 for SpeechSynthesis
const LANG_TO_BCP47: Record<string, string> = {
  en: "en-IN",
  hi: "hi-IN",
  bn: "bn-IN",
  te: "te-IN",
  mr: "mr-IN",
  ta: "ta-IN",
  gu: "gu-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  pa: "pa-IN",
  ur: "ur-PK",
  or: "or-IN",
  fr: "fr-FR",
  es: "es-ES",
  de: "de-DE",
  pt: "pt-PT",
  ar: "ar-SA",
  ja: "ja-JP",
  zh: "zh-CN",
  ko: "ko-KR",
  ru: "ru-RU",
  it: "it-IT",
  tr: "tr-TR",
  th: "th-TH",
  vi: "vi-VN",
  id: "id-ID",
  nl: "nl-NL",
  pl: "pl-PL",
  sv: "sv-SE",
};

/**
 * Speak text aloud using the browser's SpeechSynthesis API.
 * Respects the app's selected language for voice selection.
 *
 * @param text  – Text to speak (markdown is stripped automatically)
 * @param lang  – App language code (e.g. "hi", "en")
 */
export function speakText(text: string, lang = "en"): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;

  // Strip markdown / JSON for clean speech
  const plain = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/#{1,6}\s/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\n{2,}/g, ". ")
    .replace(/\n/g, " ")
    .trim()
    .slice(0, 500);

  if (!plain) return;

  window.speechSynthesis.cancel();

  const bcp47 = LANG_TO_BCP47[lang] ?? "en-GB";
  const utter = new SpeechSynthesisUtterance(plain);
  utter.lang = bcp47;
  utter.rate = 1.0;
  utter.pitch = 0.95;
  utter.volume = 1;

  const pickVoice = () => {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;

    const langPrefix = bcp47.split("-")[0];

    const preferred =
      // Exact BCP-47 match with quality name
      voices.find(
        (v) =>
          v.lang === bcp47 &&
          (v.name.includes("Google") ||
            v.name.includes("Microsoft") ||
            v.name.includes("Siri")),
      ) ||
      // Any exact BCP-47 match
      voices.find((v) => v.lang === bcp47) ||
      // Partial language prefix match
      voices.find((v) => v.lang.startsWith(langPrefix)) ||
      // English fallback — avoid robotic "Zira"
      voices.find(
        (v) =>
          v.lang.startsWith("en") &&
          !v.name.toLowerCase().includes("zira") &&
          !v.name.toLowerCase().includes("hazel"),
      );

    if (preferred) utter.voice = preferred;
    window.speechSynthesis.speak(utter);
  };

  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    pickVoice();
  } else {
    // Chrome loads voices asynchronously — wait for the event
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.onvoiceschanged = null;
      pickVoice();
    };
  }
}

/**
 * Stop any ongoing speech synthesis immediately.
 */
export function stopSpeaking(): void {
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Pre-warm the voice list (call once on app load / component mount).
 */
export function preloadVoices(): void {
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () =>
      window.speechSynthesis.getVoices();
  }
}
