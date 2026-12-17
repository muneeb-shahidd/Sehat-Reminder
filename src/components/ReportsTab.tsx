import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  BookmarkCheck,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildReportShareText } from '../services/familyAlertService';
import { explainLabReportFile, type ExplainedReportResponse } from '../services/geminiService';
import type { LabTestItem, Language } from '../types';
import { formatDisplayDate, formatDisplayTime, getLocalTodayStr } from '../utils/dateUtils';
import { LabConditionsSection } from './LabConditionsSection';
import { ListenControl } from './ListenControl';
import { ShareWithFamilyModal } from './ShareWithFamilyModal';

export const ReportsTab: React.FC = () => {
  const {
    data,
    lang,
    t,
    saveReport,
    deleteReport,
    addFollowUp,
    deleteFollowUp,
    voiceState,
    stopSpeech,
    recordReportAnalyzed,
  } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [retryStatus, setRetryStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<ExplainedReportResponse | null>(null);
  const [resultLang, setResultLang] = useState<Language>(lang);
  const [savedFlag, setSavedFlag] = useState(false);
  const [expandedSavedIds, setExpandedSavedIds] = useState<Record<string, boolean>>({});

  // Lab follow-up reminder form state
  const todayStr = getLocalTodayStr();
  const [showFollowUpForm, setShowFollowUpForm] = useState(false);
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpDate, setFollowUpDate] = useState(todayStr);
  const [followUpTime, setFollowUpTime] = useState('10:00');
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpErr, setFollowUpErr] = useState<string | null>(null);
  const [sharePayload, setSharePayload] = useState<{
    subjectLabel: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  const upcomingFollowUps = data.followUps.filter((f) => f.date >= todayStr);
  const patientName = data.settings.name.trim() || t.common.userFallback;

  const runAnalyze = async (file: File) => {
    stopSpeech();
    setError(null);
    setRetryStatus(null);
    setSavedFlag(false);
    setLoading(true);
    const activeLang = lang;
    try {
      const result = await explainLabReportFile(file, activeLang, (status) => {
        setRetryStatus(status);
      });
      setCurrentResult(result);
      setResultLang(activeLang);
      setPendingFile(null);
      recordReportAnalyzed(`${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.ai.busyError);
      setCurrentResult(null);
    } finally {
      setLoading(false);
      setRetryStatus(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;
    setPendingFile(file);
    await runAnalyze(file);
  };

  const handleSaveCurrent = () => {
    if (!currentResult || savedFlag) return;
    saveReport({
      title: currentResult.title,
      date: getLocalTodayStr(),
      language: resultLang,
      tests: currentResult.tests,
      summary: currentResult.summary,
      disclaimer: currentResult.disclaimer,
      possibleConditions: currentResult.possibleConditions,
      urgency: currentResult.urgency,
      urgencyReason: currentResult.urgencyReason,
      specialist: currentResult.specialist,
      confirmatoryTests: currentResult.confirmatoryTests,
      generalCare: currentResult.generalCare,
      treatmentOverview: currentResult.treatmentOverview,
      warningSigns: currentResult.warningSigns,
      questionsForDoctor: currentResult.questionsForDoctor,
      overallNote: currentResult.overallNote,
    });
    setSavedFlag(true);
  };

  const handleAddFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    setFollowUpErr(null);
    if (!followUpTitle.trim()) {
      setFollowUpErr(t.reports.followUpErrTitle);
      return;
    }
    if (!followUpDate || followUpDate < todayStr) {
      setFollowUpErr(t.reports.followUpErrPast);
      return;
    }
    if (!followUpTime) {
      setFollowUpErr(t.medicines.form.errors.timesRequired);
      return;
    }

    addFollowUp({
      title: followUpTitle.trim(),
      date: followUpDate,
      time: followUpTime,
      note: followUpNote.trim() || undefined,
    });
    setFollowUpTitle('');
    setFollowUpNote('');
    setShowFollowUpForm(false);
  };

  const openFollowUpWithTitle = (title: string) => {
    setFollowUpTitle(title);
    setFollowUpDate(todayStr);
    setFollowUpErr(null);
    setShowFollowUpForm(true);
  };

  const toggleSavedExpand = (id: string) => {
    setExpandedSavedIds((prev) => {
      const nextOpen = !prev[id];
      if (!nextOpen && voiceState.activeId?.startsWith(`saved-${id}-`)) {
        stopSpeech();
      }
      return { ...prev, [id]: nextOpen };
    });
  };

  const handleDeleteSavedReport = (id: string) => {
    if (voiceState.activeId?.startsWith(`saved-${id}-`)) {
      stopSpeech();
    }
    deleteReport(id);
  };

  const renderTestStatus = (status: LabTestItem['status']) => {
    if (status === 'high') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm font-bold shrink-0">
          <ArrowUpCircle className="w-4 h-4" />
          <span>{t.reports.statusLabels.high}</span>
        </span>
      );
    }
    if (status === 'low') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FEF3C7] text-[#B45309] text-sm font-bold shrink-0">
          <ArrowDownCircle className="w-4 h-4" />
          <span>{t.reports.statusLabels.low}</span>
        </span>
      );
    }
    if (status === 'unknown') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#E2E8F0] text-[#334155] text-sm font-bold shrink-0">
          <HelpCircle className="w-4 h-4" />
          <span>{t.reports.statusLabels.unknown}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#DCFCE7] text-[#15803D] text-sm font-bold shrink-0">
        <CheckCircle2 className="w-4 h-4" />
        <span>{t.reports.statusLabels.normal}</span>
      </span>
    );
  };

  const renderUrgencyChip = (urgency?: 'routine' | 'soon' | 'urgent') => {
    if (!urgency) return null;
    const cls =
      urgency === 'urgent'
        ? 'bg-[#FEE2E2] text-[#B91C1C]'
        : urgency === 'soon'
        ? 'bg-[#FFEDD5] text-[#C2410C]'
        : 'bg-[#DCFCE7] text-[#15803D]';
    return (
      <span className={`inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-bold ${cls}`}>
        {t.reports.urgencyLabels[urgency]}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <h2
        className={`text-2xl font-bold text-[#102A1D] ${
          lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
        }`}
      >
        {t.reports.title}
      </h2>

      {/* Upload Box */}
      <div className="bg-white border border-[#DCE6DF] rounded-3xl p-6 text-center space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
          onChange={handleFileSelected}
          className="hidden"
        />
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EBF5EF] text-[#136F48] flex items-center justify-center">
          <FileText className="w-8 h-8" />
        </div>
        <p className="text-base text-[#1E3A2B] max-w-xl mx-auto leading-relaxed">
          {t.reports.uploadDesc}
        </p>

        <button
          type="button"
          disabled={loading}
          onClick={() => fileInputRef.current?.click()}
          className="w-full sm:w-auto min-h-[52px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] disabled:opacity-60 text-white text-lg font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
          <span>{loading ? (retryStatus ?? t.reports.analyzing) : t.reports.uploadBtn}</span>
        </button>

        {error && (
          <div className="p-4 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-start space-y-3">
            <p className="text-base font-semibold">{error}</p>
            {pendingFile && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => runAnalyze(pendingFile)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-base font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{t.ai.tryAgain}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Explained Result */}
      {currentResult && !loading && (
        <div className="bg-white border border-[#136F48] rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E3ECE6]">
            <div>
              <div className="text-sm font-semibold text-[#136F48]">{t.reports.resultTitle}</div>
              <h3 className="text-xl font-bold text-[#102A1D]">{currentResult.title}</h3>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSaveCurrent}
                disabled={savedFlag}
                className={`min-h-[48px] px-5 py-2.5 rounded-2xl text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  savedFlag
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#136F48] hover:bg-[#0E5A3A] text-white'
                }`}
              >
                <BookmarkCheck className="w-5 h-5" />
                <span>{savedFlag ? t.reports.savedSuccess : t.reports.saveHistory}</span>
              </button>

              <button
                type="button"
                onClick={() => openFollowUpWithTitle(currentResult.title)}
                className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#EBF5EF] hover:bg-[#D6ECE0] text-[#136F48] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CalendarClock className="w-4 h-4" />
                <span>{t.reports.addFollowUpBtn}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setSharePayload({
                    subjectLabel: currentResult.title,
                    message: buildReportShareText(
                      {
                        title: currentResult.title,
                        date: todayStr,
                        tests: currentResult.tests,
                        summary: currentResult.summary,
                        possibleConditions: currentResult.possibleConditions,
                        urgency: currentResult.urgency,
                        urgencyReason: currentResult.urgencyReason,
                        specialist: currentResult.specialist,
                      },
                      patientName,
                      lang
                    ),
                  })
                }
                className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>{t.reports.shareWithFamilyBtn}</span>
              </button>
            </div>
          </div>

          {currentResult.tests.length > 0 && (
            <div className="space-y-3">
              {currentResult.tests.map((test, idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    test.status === 'high'
                      ? 'bg-[#FEF2F2] border-[#FECACA]'
                      : test.status === 'low'
                      ? 'bg-[#FFFBEB] border-[#FDE68A]'
                      : 'bg-[#F7FAF8] border-[#DCE6DF]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-lg font-bold text-[#102A1D]">{test.name}</div>
                    <div className="text-base text-[#1E3A2B] tabular-nums">
                      {t.reports.testValue}: <span className="font-bold">{test.value}</span>{' '}
                      {test.unit} · {t.reports.normalRange}: {test.normalRange}
                    </div>
                  </div>
                  {renderTestStatus(test.status)}
                </div>
              ))}
            </div>
          )}

          <div className="p-5 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-3">
            <h4 className="text-base font-bold text-[#102A1D]">{t.reports.summaryHeading}</h4>
            <p className="text-base text-[#1E3A2B] leading-relaxed whitespace-pre-line">
              {currentResult.summary}
            </p>
            <ListenControl
              speechId="live-report-summary"
              text={currentResult.summary}
              sourceLang={resultLang}
            />
          </div>

          <LabConditionsSection
            report={currentResult}
            sourceLang={resultLang}
            idPrefix="live-report"
          />

          <div className="p-4 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/40 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#9A5B13] shrink-0 mt-0.5" />
            <p className="text-sm sm:text-base font-bold text-[#78350F]">{t.reports.disclaimer}</p>
          </div>
        </div>
      )}

      {/* Lab Report Follow-Up Reminders */}
      <div className="bg-white border border-[#DCE6DF] rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3
              className={`text-xl font-bold text-[#102A1D] ${
                lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
              }`}
            >
              {t.reports.followUpTitle}
            </h3>
            <p className="text-sm text-[#476453] mt-0.5">{t.reports.followUpDesc}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowFollowUpForm((v) => !v)}
            className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#EBF5EF] hover:bg-[#D6ECE0] text-[#136F48] text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.reports.addFollowUpBtn}</span>
          </button>
        </div>

        {showFollowUpForm && (
          <form
            onSubmit={handleAddFollowUp}
            className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-4"
          >
            {followUpErr && (
              <div className="p-3.5 rounded-xl bg-[#FEE2E2] text-[#991B1B] text-sm font-semibold">
                {followUpErr}
              </div>
            )}

            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-1.5">
                {t.reports.followUpNameLabel} *
              </label>
              <input
                type="text"
                value={followUpTitle}
                onChange={(e) => setFollowUpTitle(e.target.value)}
                placeholder={t.reports.followUpNamePlaceholder}
                className="w-full min-h-[50px] px-4 py-2.5 rounded-2xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-base font-semibold text-[#102A1D] mb-1.5">
                  {t.reports.followUpDateLabel} *
                </label>
                <input
                  type="date"
                  min={todayStr}
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full min-h-[50px] px-4 py-2.5 rounded-2xl border border-[#CBD8CF] bg-white text-base tabular-nums text-[#102A1D]"
                />
              </div>
              <div>
                <label className="block text-base font-semibold text-[#102A1D] mb-1.5">
                  {t.reports.followUpTimeLabel} *
                </label>
                <input
                  type="time"
                  value={followUpTime}
                  onChange={(e) => setFollowUpTime(e.target.value)}
                  className="w-full min-h-[50px] px-4 py-2.5 rounded-2xl border border-[#CBD8CF] bg-white text-base tabular-nums text-[#102A1D]"
                />
              </div>
            </div>

            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-1.5">
                {t.reports.followUpNoteLabel}
              </label>
              <input
                type="text"
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
                className="w-full min-h-[50px] px-4 py-2.5 rounded-2xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold cursor-pointer"
              >
                {t.reports.followUpSaveBtn}
              </button>
              <button
                type="button"
                onClick={() => setShowFollowUpForm(false)}
                className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#F1F5F9] text-[#334155] text-base font-semibold cursor-pointer"
              >
                {t.medicines.form.cancel}
              </button>
            </div>
          </form>
        )}

        {upcomingFollowUps.length === 0 ? (
          <p className="text-base text-[#476453]">{t.reports.followUpEmpty}</p>
        ) : (
          <div className="space-y-2.5">
            {upcomingFollowUps.map((fu) => (
              <div
                key={fu.id}
                className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#E3ECE6] flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="text-base font-bold text-[#102A1D]">{fu.title}</div>
                  <div className="text-sm font-semibold text-[#136F48] tabular-nums">
                    {formatDisplayDate(fu.date, lang)} · {formatDisplayTime(fu.time, lang)}
                  </div>
                  {fu.note && <p className="text-sm text-[#476453]">{fu.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => deleteFollowUp(fu.id)}
                  aria-label={t.reports.deleteReport}
                  className="min-h-[48px] min-w-[48px] rounded-xl text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Saved Reports History (Text Only) */}
      <div className="space-y-4">
        <h3
          className={`text-xl font-bold text-[#102A1D] ${
            lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
          }`}
        >
          {t.reports.historyTitle}
        </h3>

        {data.reports.length === 0 ? (
          <div className="bg-white border border-[#DCE6DF] rounded-3xl p-6 text-center text-base text-[#476453]">
            {t.reports.emptyHistory}
          </div>
        ) : (
          <div className="space-y-4">
            {data.reports.map((rep) => {
              const isExpanded = Boolean(expandedSavedIds[rep.id]);
              return (
                <div
                  key={rep.id}
                  className="bg-white border border-[#DCE6DF] rounded-3xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-xl font-bold text-[#102A1D]">{rep.title}</h4>
                        {renderUrgencyChip(rep.urgency)}
                      </div>
                      <div className="text-sm text-[#476453] tabular-nums mt-0.5">
                        {formatDisplayDate(rep.date, lang)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSharePayload({
                            subjectLabel: rep.title,
                            message: buildReportShareText(rep, patientName, lang),
                          })
                        }
                        className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>{t.reports.shareWithFamilyBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openFollowUpWithTitle(rep.title)}
                        className="min-h-[48px] px-3 py-2 rounded-xl bg-[#EBF5EF] text-[#136F48] text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <CalendarClock className="w-4 h-4" />
                        <span>{t.reports.addFollowUpBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedReport(rep.id)}
                        aria-label={t.reports.deleteReport}
                        className="min-h-[48px] px-3 py-2 rounded-xl text-[#B91C1C] hover:bg-[#FEE2E2] text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>{t.reports.deleteReport}</span>
                      </button>
                    </div>
                  </div>

                  {rep.tests.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {rep.tests.map((test, idx) => (
                        <div
                          key={idx}
                          className="p-3.5 rounded-2xl bg-[#F7FAF8] border border-[#E3ECE6] flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="text-base font-bold text-[#102A1D]">{test.name}</div>
                            <div className="text-sm text-[#476453] tabular-nums">
                              {test.value} {test.unit} ({test.normalRange})
                            </div>
                          </div>
                          {renderTestStatus(test.status)}
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-base text-[#1E3A2B] leading-relaxed whitespace-pre-line">
                    {rep.summary}
                  </p>

                  <ListenControl
                    speechId={`saved-${rep.id}-summary`}
                    text={rep.summary}
                    sourceLang={rep.language}
                    compact
                  />

                  <button
                    type="button"
                    onClick={() => toggleSavedExpand(rep.id)}
                    aria-expanded={isExpanded}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#F7FAF8] hover:bg-[#EBF5EF] border border-[#DCE6DF] text-[#136F48] text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5" />
                    ) : (
                      <ChevronDown className="w-5 h-5" />
                    )}
                    <span>
                      {isExpanded ? t.reports.hideDetailsBtn : t.reports.openDetailsBtn}
                    </span>
                  </button>

                  {isExpanded && (
                    <LabConditionsSection
                      report={rep}
                      sourceLang={rep.language}
                      idPrefix={`saved-${rep.id}`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {sharePayload && (
        <ShareWithFamilyModal
          type="lab_report"
          title={t.share.dialogReportTitle}
          subjectLabel={sharePayload.subjectLabel}
          message={sharePayload.message}
          onClose={() => setSharePayload(null)}
        />
      )}
    </div>
  );
};
