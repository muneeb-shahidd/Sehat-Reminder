import { tFor } from '../i18n/translations';
import type { Language } from '../types';
import { synthesizeSpeechChunk, translateTextForSpeech } from './geminiService';
import { unlockReminderAudio } from './reminderService';

export type VoiceSpeed = 0.8 | 1 | 1.2;
export type VoicePlaybackStatus =
  | 'idle'
  | 'translating'
  | 'loading'
  | 'speaking'
  | 'paused'
  | 'error';

export interface VoiceStateSnapshot {
  activeId: string | null;
  errorId: string | null;
  status: VoicePlaybackStatus;
  voiceLang: Language;
  speed: VoiceSpeed;
  error: string | null;
  usingFallback: boolean;
}

const DEFAULT_VOICE_NAME = 'Kore';
const CHUNK_TARGET_CHARS = 800;

const translationCache = new Map<string, string>();
const audioBlobCache = new Map<string, Blob>();

export function clearVoiceCaches(): void {
  translationCache.clear();
  audioBlobCache.clear();
}

/**
 * Strips markdown symbols, emojis, and UI badge clutter, and expands
 * common medical units so TTS reads numbers naturally with their units.
 */
export function prepareTextForSpeech(rawText: string, language: Language): string {
  let text = String(rawText || '');

  // Strip emojis & pictographs
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ');

  // Strip markdown formatting symbols
  text = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '');

  // Expand units naturally for listening
  if (language === 'en') {
    text = text
      .replace(/\bmg\s*\/\s*dL\b/gi, 'milligrams per deciliter')
      .replace(/\bg\s*\/\s*dL\b/gi, 'grams per deciliter')
      .replace(/\bmmol\s*\/\s*L\b/gi, 'millimoles per liter')
      .replace(/\bmEq\s*\/\s*L\b/gi, 'milliequivalents per liter')
      .replace(/\bIU\s*\/\s*L\b/gi, 'international units per liter')
      .replace(/\bU\s*\/\s*L\b/gi, 'units per liter')
      .replace(/10\s*\^\s*9\s*\/\s*L/gi, 'billion per liter')
      .replace(/10\s*\^\s*12\s*\/\s*L/gi, 'trillion per liter')
      .replace(/\bmcg\b/gi, 'micrograms')
      .replace(/\bmg\b/gi, 'milligrams')
      .replace(/\bml\b/gi, 'milliliters');
  } else {
    text = text
      .replace(/\bmg\s*\/\s*dL\b/gi, 'ملی گرام فی ڈیسی لیٹر')
      .replace(/\bg\s*\/\s*dL\b/gi, 'گرام فی ڈیسی لیٹر')
      .replace(/\bmmol\s*\/\s*L\b/gi, 'ملی مول فی لیٹر')
      .replace(/\bIU\s*\/\s*L\b/gi, 'انٹرنیشنل یونٹس فی لیٹر')
      .replace(/10\s*\^\s*9\s*\/\s*L/gi, 'بلین فی لیٹر')
      .replace(/\bmcg\b/gi, 'مائیکرو گرام')
      .replace(/\bmg\b/gi, 'ملی گرام')
      .replace(/\bml\b/gi, 'ملی لیٹر');
  }

  // Turn line breaks and bullet separators into natural pauses
  text = text
    .replace(/\r?\n+/g, '. ')
    .replace(/[·|]/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();

  return text;
}

/**
 * Splits long text into ~800-character chunks along sentence boundaries.
 */
export function splitTextForSpeech(text: string, maxChars: number = CHUNK_TARGET_CHARS): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.split(/(?<=[.۔!?])\s+/).filter((s) => s.trim().length > 0);
  const chunks: string[] = [];
  let current = '';

  const pushOversizedSentence = (sentence: string) => {
    const words = sentence.split(/\s+/);
    let buf = '';
    for (const w of words) {
      if (!buf) {
        buf = w;
      } else if (buf.length + 1 + w.length <= maxChars) {
        buf += ` ${w}`;
      } else {
        chunks.push(buf);
        buf = w;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      pushOversizedSentence(sentence);
      continue;
    }

    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maxChars) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current.trim());
      current = sentence;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

/**
 * Converts base64 WAV or headerless raw PCM (16-bit LE, 24000 Hz, mono) into a WAV Blob.
 */
export function audioBase64ToWavBlob(audioBase64: string): Blob {
  const binaryStr = atob(audioBase64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  // Check if bytes already include a valid RIFF/WAVE header (e.g. from gemini-3.8-flash-lite-tts unary)
  if (
    bytes.length >= 44 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 // F
  ) {
    return new Blob([bytes], { type: 'audio/wav' });
  }

  // Otherwise prepend standard 44-byte WAV header for 16-bit mono 24000 Hz raw PCM
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  const wavBuffer = new ArrayBuffer(44 + bytes.length);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + bytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, bytes.length, true);

  new Uint8Array(wavBuffer, 44).set(bytes);
  return new Blob([wavBuffer], { type: 'audio/wav' });
}

async function getInstalledVoicesAsync(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const initial = window.speechSynthesis.getVoices();
  if (initial.length > 0) return initial;

  return new Promise((resolve) => {
    let resolved = false;
    const finish = () => {
      if (resolved) return;
      resolved = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', finish);
    setTimeout(finish, 300);
  });
}

export function findSpeechSynthesisVoice(
  voices: SpeechSynthesisVoice[],
  lang: Language
): SpeechSynthesisVoice | null {
  if (lang === 'ur') {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'ur-pk') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('ur')) ||
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-us') ||
    voices.find((v) => v.lang.toLowerCase() === 'en-gb') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    null
  );
}

export interface PlaySpeechParams {
  id: string;
  text: string;
  sourceLang: Language;
  voiceLang: Language;
  speed: VoiceSpeed;
  uiLang: Language;
  forceFallbackForTest?: boolean;
}

class VoicePlaybackManager {
  private sessionId = 0;
  private state: VoiceStateSnapshot = {
    activeId: null,
    errorId: null,
    status: 'idle',
    voiceLang: 'en',
    speed: 1,
    error: null,
    usingFallback: false,
  };
  private listeners = new Set<(snap: VoiceStateSnapshot) => void>();
  private currentAudio: HTMLAudioElement | null = null;
  private currentObjectUrl: string | null = null;
  private currentUtteranceActive = false;

  getSnapshot(): VoiceStateSnapshot {
    return this.state;
  }

  subscribe(listener: (snap: VoiceStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<VoiceStateSnapshot>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private cleanupAudioElement() {
    if (this.currentAudio) {
      try {
        this.currentAudio.onended = null;
        this.currentAudio.onerror = null;
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {
        // Ignore cleanup errors
      }
      this.currentAudio = null;
    }
    if (this.currentObjectUrl) {
      try {
        URL.revokeObjectURL(this.currentObjectUrl);
      } catch {
        // Ignore revoke errors
      }
      this.currentObjectUrl = null;
    }
  }

  private cleanupSpeechSynthesis() {
    this.currentUtteranceActive = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
  }

  stop(): void {
    this.sessionId++;
    this.cleanupAudioElement();
    this.cleanupSpeechSynthesis();
    this.emit({
      activeId: null,
      errorId: null,
      status: 'idle',
      error: null,
      usingFallback: false,
    });
  }

  setSpeed(speed: VoiceSpeed): void {
    this.emit({ speed });
    if (this.currentAudio) {
      this.currentAudio.playbackRate = speed;
    }
  }

  pause(): void {
    if (this.state.status !== 'speaking') return;
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.emit({ status: 'paused' });
      return;
    }
    if (
      this.currentUtteranceActive &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      window.speechSynthesis.pause();
      this.emit({ status: 'paused' });
    }
  }

  resume(): void {
    if (this.state.status !== 'paused') return;
    if (this.currentAudio) {
      void this.currentAudio.play().catch(() => {});
      this.emit({ status: 'speaking' });
      return;
    }
    if (
      this.currentUtteranceActive &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      window.speechSynthesis.resume();
      this.emit({ status: 'speaking' });
    }
  }

  private async fetchChunkBlob(
    chunkText: string,
    voiceLang: Language,
    forceFallbackForTest?: boolean
  ): Promise<Blob> {
    if (forceFallbackForTest) {
      throw new Error('FORCED_TTS_FALLBACK_TEST');
    }
    const cacheKey = `${voiceLang}:${DEFAULT_VOICE_NAME}:${chunkText}`;
    const cached = audioBlobCache.get(cacheKey);
    if (cached) return cached;

    const { audioBase64 } = await synthesizeSpeechChunk(
      chunkText,
      voiceLang,
      DEFAULT_VOICE_NAME
    );
    const wavBlob = audioBase64ToWavBlob(audioBase64);
    audioBlobCache.set(cacheKey, wavBlob);
    return wavBlob;
  }

  private playAudioBlob(blob: Blob, speed: VoiceSpeed, mySession: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (mySession !== this.sessionId) {
        resolve();
        return;
      }
      this.cleanupAudioElement();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.playbackRate = speed;
      this.currentObjectUrl = url;
      this.currentAudio = audio;

      audio.onended = () => {
        this.cleanupAudioElement();
        resolve();
      };
      audio.onerror = () => {
        this.cleanupAudioElement();
        reject(new Error('AUDIO_ELEMENT_PLAY_FAILED'));
      };

      this.emit({ status: 'speaking', usingFallback: false });
      audio.play().catch((err) => {
        this.cleanupAudioElement();
        reject(err);
      });
    });
  }

  private async playWithSpeechSynthesisFallback(
    chunks: string[],
    startIndex: number,
    voiceLang: Language,
    uiLang: Language,
    mySession: number
  ): Promise<void> {
    const dict = tFor(uiLang);
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.emit({
        activeId: null,
        errorId: this.state.activeId,
        status: 'error',
        error:
          voiceLang === 'ur' ? dict.voice.urduUnavailable : dict.voice.playbackError,
        usingFallback: false,
      });
      return;
    }

    const voices = await getInstalledVoicesAsync();
    if (mySession !== this.sessionId) return;

    const matchedVoice = findSpeechSynthesisVoice(voices, voiceLang);
    if (voiceLang === 'ur' && !matchedVoice) {
      this.emit({
        activeId: null,
        errorId: this.state.activeId,
        status: 'error',
        error: dict.voice.urduUnavailable,
        usingFallback: false,
      });
      return;
    }

    this.currentUtteranceActive = true;
    this.emit({ status: 'speaking', usingFallback: true });

    for (let idx = startIndex; idx < chunks.length; idx++) {
      if (mySession !== this.sessionId) return;

      await new Promise<void>((resolve, reject) => {
        if (mySession !== this.sessionId) {
          resolve();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        utterance.lang = voiceLang === 'ur' ? 'ur-PK' : matchedVoice?.lang || 'en-US';
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
        utterance.rate = this.state.speed;
        utterance.onend = () => resolve();
        utterance.onerror = () => reject(new Error('SPEECH_SYNTHESIS_ERROR'));

        try {
          window.speechSynthesis.speak(utterance);
        } catch (err) {
          reject(err);
        }
      });
    }

    if (mySession === this.sessionId) {
      this.currentUtteranceActive = false;
      this.emit({ activeId: null, status: 'idle', usingFallback: false, error: null });
    }
  }

  async play(params: PlaySpeechParams): Promise<void> {
    const {
      id,
      text,
      sourceLang,
      voiceLang,
      speed,
      uiLang,
      forceFallbackForTest = false,
    } = params;

    unlockReminderAudio();
    this.stop();
    const mySession = this.sessionId;
    const dict = tFor(uiLang);

    const rawTrimmed = String(text || '').trim();
    if (!rawTrimmed) return;

    this.emit({
      activeId: id,
      errorId: null,
      voiceLang,
      speed,
      status: 'loading',
      error: null,
      usingFallback: false,
    });

    try {
      let textInTargetLang = rawTrimmed;
      if (sourceLang !== voiceLang) {
        const cacheKey = `${sourceLang}:${voiceLang}:${rawTrimmed}`;
        const cachedTrans = translationCache.get(cacheKey);
        if (cachedTrans) {
          textInTargetLang = cachedTrans;
        } else {
          this.emit({ status: 'translating' });
          const cleanBeforeTranslate = prepareTextForSpeech(rawTrimmed, sourceLang);
          const translated = await translateTextForSpeech(cleanBeforeTranslate, voiceLang);
          if (mySession !== this.sessionId) return;
          translationCache.set(cacheKey, translated);
          textInTargetLang = translated;
        }
      }

      if (mySession !== this.sessionId) return;

      const cleaned = prepareTextForSpeech(textInTargetLang, voiceLang);
      const chunks = splitTextForSpeech(cleaned, CHUNK_TARGET_CHARS);
      if (chunks.length === 0) {
        this.emit({ activeId: null, errorId: null, status: 'idle', error: null });
        return;
      }

      this.emit({ status: 'loading' });

      // Prefetch pipeline: fetch chunk 0, then prefetch chunk i+1 while chunk i plays
      let nextChunkPromise: Promise<Blob> | null = this.fetchChunkBlob(
        chunks[0],
        voiceLang,
        forceFallbackForTest
      );

      for (let i = 0; i < chunks.length; i++) {
        if (mySession !== this.sessionId) return;

        try {
          const blob = await nextChunkPromise!;
          if (mySession !== this.sessionId) return;

          // Start prefetching chunk i+1 immediately before playing chunk i
          nextChunkPromise =
            i + 1 < chunks.length
              ? this.fetchChunkBlob(chunks[i + 1], voiceLang, forceFallbackForTest)
              : null;

          await this.playAudioBlob(blob, this.state.speed, mySession);
        } catch {
          if (mySession !== this.sessionId) return;
          // Fallback to Web Speech API for remaining chunks
          try {
            await this.playWithSpeechSynthesisFallback(chunks, i, voiceLang, uiLang, mySession);
          } catch {
            if (mySession === this.sessionId) {
              this.emit({
                activeId: null,
                errorId: id,
                status: 'error',
                error:
                  voiceLang === 'ur'
                    ? dict.voice.urduUnavailable
                    : dict.voice.playbackError,
                usingFallback: false,
              });
            }
          }
          return;
        }
      }

      if (mySession === this.sessionId) {
        this.emit({
          activeId: null,
          errorId: null,
          status: 'idle',
          error: null,
          usingFallback: false,
        });
      }
    } catch {
      if (mySession !== this.sessionId) return;
      // If translation itself fails, show friendly error
      this.emit({
        activeId: null,
        errorId: id,
        status: 'error',
        error: dict.voice.playbackError,
        usingFallback: false,
      });
    }
  }
}

export const voiceManager = new VoicePlaybackManager();
