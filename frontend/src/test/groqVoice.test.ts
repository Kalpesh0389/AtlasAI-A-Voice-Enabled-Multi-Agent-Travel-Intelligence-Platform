import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  normalizeAudioMime,
  transcribeWithGroq,
  startVoiceSession,
  formatVoiceError,
  resetGroqVoiceSessionState,
} from "@/services/groqVoice";

describe("groqVoice transcription & fallback", () => {
  const originalFetch = globalThis.fetch;
  const win = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  const origSpeech = win.SpeechRecognition;
  const origWebkitSpeech = win.webkitSpeechRecognition;

  beforeEach(() => {
    resetGroqVoiceSessionState();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    win.SpeechRecognition = undefined;
    win.webkitSpeechRecognition = undefined;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    win.SpeechRecognition = origSpeech;
    win.webkitSpeechRecognition = origWebkitSpeech;
    vi.unstubAllEnvs();
  });

  it("strips codec parameters from MediaRecorder MIME types", () => {
    expect(normalizeAudioMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMime("audio/ogg;codecs=opus")).toBe("audio/ogg");
    expect(normalizeAudioMime("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(normalizeAudioMime("")).toBe("audio/webm");
  });

  it("throws GROQ_NOT_CONFIGURED instead of opaque error when VITE_GROQ_API_KEY is missing", async () => {
    vi.stubEnv("VITE_GROQ_API_KEY", "");
    const blob = new Blob([new Uint8Array(400)], { type: "audio/webm;codecs=opus" });
    await expect(transcribeWithGroq(blob, "en")).rejects.toThrow("GROQ_NOT_CONFIGURED");
  });

  it("throws EMPTY_AUDIO when captured audio blob is too small", async () => {
    vi.stubEnv("VITE_GROQ_API_KEY", "gsk_test_key");
    const tiny = new Blob([new Uint8Array(64)], { type: "audio/webm" });
    await expect(transcribeWithGroq(tiny, "en")).rejects.toThrow("EMPTY_AUDIO");
  });

  it("retries without language hint when Groq returns 400 with a language param", async () => {
    vi.stubEnv("VITE_GROQ_API_KEY", "gsk_test_key");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("invalid language", { status: 400 }))
      .mockResolvedValueOnce(new Response("Goa trip for 4 days", { status: 200 }));
    globalThis.fetch = fetchMock as typeof fetch;

    const blob = new Blob([new Uint8Array(500)], { type: "audio/webm;codecs=opus" });
    const text = await transcribeWithGroq(blob, "hi-IN");

    expect(text).toBe("Goa trip for 4 days");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = fetchMock.mock.calls[0][1]?.body as FormData;
    const secondBody = fetchMock.mock.calls[1][1]?.body as FormData;
    expect(firstBody.get("language")).toBe("hi");
    expect(secondBody.get("language")).toBeNull();
    const uploaded = firstBody.get("file") as File;
    expect(uploaded.type).toBe("audio/webm");
  });

  it("falls back automatically to browser Web Speech API when VITE_GROQ_API_KEY is unset", async () => {
    vi.stubEnv("VITE_GROQ_API_KEY", "");
    const interimSpy = vi.fn();
    const events: string[] = [];
    const onPause = () => events.push("pause");
    const onResume = () => events.push("resume");
    window.addEventListener("atlas-voice-pause", onPause);
    window.addEventListener("atlas-voice-resume", onResume);

    const mockRec = {
      continuous: false,
      interimResults: false,
      lang: "",
      onresult: null as ((e: unknown) => void) | null,
      onend: null as (() => void) | null,
      onerror: null as ((e: unknown) => void) | null,
      start: vi.fn(),
      stop() {
        mockRec.onend?.();
      },
    };
    win.webkitSpeechRecognition = vi.fn(() => mockRec);

    const session = await startVoiceSession({
      language: "en",
      onInterimText: interimSpy,
    });
    expect(session.mode).toBe("webspeech");
    expect(events).toContain("pause");
    expect(mockRec.start).toHaveBeenCalledTimes(1);

    mockRec.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, length: 1, 0: { transcript: "Plan a trip to Manali" } }],
    });
    expect(interimSpy).toHaveBeenCalledWith("Plan a trip to Manali");

    const transcript = await session.stop();
    expect(transcript).toBe("Plan a trip to Manali");
    expect(events).toContain("resume");

    window.removeEventListener("atlas-voice-pause", onPause);
    window.removeEventListener("atlas-voice-resume", onResume);
  });

  it("formats specific voice error notices instead of hiding root cause", () => {
    expect(formatVoiceError(new Error("GROQ_NOT_CONFIGURED")).title).toBe("Voice not configured");
    expect(formatVoiceError(new Error("EMPTY_AUDIO")).title).toBe("No speech detected");
    expect(formatVoiceError(new Error("MIC_BLOCKED")).title).toBe("Microphone blocked");
    expect(formatVoiceError(new Error("Whisper [500]: server error")).description).toContain(
      "Whisper [500]",
    );
  });
});
