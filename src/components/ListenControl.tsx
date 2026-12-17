import React from 'react';
import {
  Loader2,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { VoiceSpeed } from '../services/voiceService';
import type { Language } from '../types';

interface ListenControlProps {
  speechId: string;
  text: string;
  sourceLang: Language;
  buttonLabel?: string;
  compact?: boolean;
  className?: string;
}

const SPEEDS: VoiceSpeed[] = [0.8, 1, 1.2];

export const ListenControl: React.FC<ListenControlProps> = ({
  speechId,
  text,
  sourceLang,
  buttonLabel,
  compact = false,
  className = '',
}) => {
  const {
    lang,
    t,
    voiceState,
    voiceLanguage,
    updateVoiceLanguage,
    playSpeech,
    pauseSpeech,
    resumeSpeech,
    stopSpeech,
    setVoiceSpeed,
  } = useApp();

  const isThisActive = voiceState.activeId === speechId;
  const isSpeaking = isThisActive && voiceState.status === 'speaking';
  const isPaused = isThisActive && voiceState.status === 'paused';
  const isBusy =
    isThisActive &&
    (voiceState.status === 'loading' || voiceState.status === 'translating');
  const hasErrorHere =
    voiceState.status === 'error' && voiceState.errorId === speechId && Boolean(voiceState.error);

  const label = buttonLabel ?? t.voice.listenBtn;

  const handleMainListenClick = () => {
    if (isSpeaking) {
      pauseSpeech();
      return;
    }
    if (isPaused) {
      resumeSpeech();
      return;
    }
    if (isBusy) {
      stopSpeech();
      return;
    }
    void playSpeech({
      id: speechId,
      text,
      sourceLang,
    });
  };

  const handleSwitchVoiceLang = (nextVoiceLang: Language) => {
    if (voiceLanguage === nextVoiceLang) return;
    updateVoiceLanguage(nextVoiceLang);
    if (isThisActive) {
      void playSpeech({
        id: speechId,
        text,
        sourceLang,
        voiceLangOverride: nextVoiceLang,
      });
    }
  };

  const statusText =
    voiceState.status === 'translating'
      ? t.voice.translating
      : voiceState.status === 'loading'
      ? t.voice.preparing
      : voiceState.status === 'paused'
      ? t.voice.paused
      : t.voice.speaking;

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleMainListenClick}
          disabled={!text.trim()}
          aria-label={isSpeaking ? t.voice.pause : isPaused ? t.voice.resume : label}
          className={`min-h-[48px] ${
            compact ? 'px-3.5 py-2 text-sm' : 'px-4 py-2.5 text-base'
          } rounded-2xl font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
            isSpeaking || isPaused
              ? 'bg-[#136F48] text-white'
              : 'bg-[#EBF5EF] hover:bg-[#D6ECE0] text-[#136F48] border border-[#C6DFCF]'
          }`}
        >
          {isBusy ? (
            <Loader2 className="w-5 h-5 animate-spin shrink-0" />
          ) : isSpeaking ? (
            <Pause className="w-5 h-5 shrink-0" />
          ) : isPaused ? (
            <Play className="w-5 h-5 shrink-0" />
          ) : (
            <Volume2 className="w-5 h-5 shrink-0" />
          )}
          <span>
            {isSpeaking
              ? t.voice.pause
              : isPaused
              ? t.voice.resume
              : isBusy
              ? statusText
              : label}
          </span>
        </button>

        {/* Independent Urdu | English voice selector */}
        <div
          role="group"
          aria-label={t.voice.voiceLangAria}
          className="inline-flex items-center rounded-2xl border border-[#DCE6DF] bg-[#F7FAF8] p-1 gap-1"
        >
          <button
            type="button"
            onClick={() => handleSwitchVoiceLang('ur')}
            aria-pressed={voiceLanguage === 'ur'}
            className={`min-h-[48px] px-3 py-1.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              voiceLanguage === 'ur'
                ? 'bg-[#136F48] text-white'
                : 'text-[#102A1D] hover:bg-[#EBF5EF]'
            }`}
          >
            {t.voice.voiceLangUr}
          </button>
          <button
            type="button"
            onClick={() => handleSwitchVoiceLang('en')}
            aria-pressed={voiceLanguage === 'en'}
            className={`min-h-[48px] px-3 py-1.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              voiceLanguage === 'en'
                ? 'bg-[#136F48] text-white'
                : 'text-[#102A1D] hover:bg-[#EBF5EF]'
            }`}
          >
            {t.voice.voiceLangEn}
          </button>
        </div>
      </div>

      {/* Inline Playback Controls when this item is active */}
      {isThisActive && (
        <div
          className="p-3 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] flex flex-wrap items-center justify-between gap-2.5"
          dir={lang === 'ur' ? 'rtl' : 'ltr'}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white text-[#136F48] text-sm font-bold">
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 shrink-0" />
              )}
              <span>{statusText}</span>
            </span>

            {isSpeaking ? (
              <button
                type="button"
                onClick={pauseSpeech}
                aria-label={t.voice.pause}
                className="min-h-[48px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F7FAF8] border border-[#C6DFCF] text-[#102A1D] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-4 h-4" />
                <span>{t.voice.pause}</span>
              </button>
            ) : isPaused ? (
              <button
                type="button"
                onClick={resumeSpeech}
                aria-label={t.voice.resume}
                className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#136F48] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>{t.voice.resume}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={stopSpeech}
              aria-label={t.voice.stop}
              className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>{t.voice.stop}</span>
            </button>
          </div>

          <div
            role="group"
            aria-label={t.voice.speedLabel}
            className="flex items-center gap-1.5"
          >
            <span className="text-xs font-semibold text-[#476453] px-1">
              {t.voice.speedLabel}:
            </span>
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setVoiceSpeed(spd)}
                aria-pressed={voiceState.speed === spd}
                className={`min-h-[48px] min-w-[48px] px-2.5 py-1.5 rounded-xl text-sm font-bold tabular-nums cursor-pointer ${
                  voiceState.speed === spd
                    ? 'bg-[#136F48] text-white'
                    : 'bg-white text-[#102A1D] border border-[#C6DFCF] hover:bg-[#F7FAF8]'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Friendly Voice Error Message */}
      {hasErrorHere && (
        <div
          role="alert"
          className="p-3 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm font-semibold flex items-start gap-2"
        >
          <VolumeX className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{voiceState.error}</span>
        </div>
      )}
    </div>
  );
};
