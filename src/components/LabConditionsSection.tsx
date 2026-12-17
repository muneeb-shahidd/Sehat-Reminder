import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  HeartHandshake,
  HelpCircle,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { LabReportExplanation, Language } from '../types';
import { ListenControl } from './ListenControl';

interface LabConditionsSectionProps {
  report: Pick<
    LabReportExplanation,
    | 'possibleConditions'
    | 'urgency'
    | 'urgencyReason'
    | 'specialist'
    | 'confirmatoryTests'
    | 'generalCare'
    | 'treatmentOverview'
    | 'warningSigns'
    | 'questionsForDoctor'
    | 'overallNote'
  >;
  sourceLang: Language;
  idPrefix: string;
}

type CollapsibleKey =
  | 'specialist'
  | 'confirmatory'
  | 'generalCare'
  | 'treatmentOverview'
  | 'warningSigns'
  | 'questions';

export const LabConditionsSection: React.FC<LabConditionsSectionProps> = ({
  report,
  sourceLang,
  idPrefix,
}) => {
  const { lang, t } = useApp();
  const [openSections, setOpenSections] = useState<Record<CollapsibleKey, boolean>>({
    specialist: false,
    confirmatory: false,
    generalCare: false,
    treatmentOverview: false,
    warningSigns: false,
    questions: false,
  });

  const conditions = report.possibleConditions ?? [];
  const urgency = report.urgency ?? 'routine';
  const hasAnyExtendedData =
    conditions.length > 0 ||
    Boolean(report.urgency) ||
    Boolean(report.urgencyReason) ||
    Boolean(report.specialist) ||
    Boolean(report.confirmatoryTests?.length) ||
    Boolean(report.generalCare?.length) ||
    Boolean(report.treatmentOverview?.length) ||
    Boolean(report.warningSigns?.length) ||
    Boolean(report.questionsForDoctor?.length) ||
    Boolean(report.overallNote);

  const sectionSpeechText = useMemo(() => {
    const parts: string[] = [];
    if (conditions.length > 0) {
      parts.push(t.reports.conditionsHeading);
      for (const c of conditions) {
        parts.push(
          `${c.name} (${t.reports.likelihoodLabels[c.likelihood]}). ${c.explanation} ${
            c.basedOn ? `${t.reports.basedOnLabel}: ${c.basedOn}.` : ''
          }`
        );
      }
    } else {
      parts.push(t.reports.allNormalTitle);
      parts.push(report.overallNote || t.reports.allNormalFallback);
    }

    parts.push(`${t.reports.urgencyLabel}: ${t.reports.urgencyLabels[urgency]}.`);
    if (report.urgencyReason) parts.push(report.urgencyReason);
    if (report.overallNote && conditions.length > 0) parts.push(report.overallNote);
    if (report.specialist) parts.push(`${t.reports.specialistSectionTitle}: ${report.specialist}`);
    if (report.confirmatoryTests?.length) {
      parts.push(`${t.reports.confirmatorySectionTitle}: ${report.confirmatoryTests.join('. ')}`);
    }
    if (report.generalCare?.length) {
      parts.push(`${t.reports.generalCareSectionTitle}: ${report.generalCare.join('. ')}`);
    }
    if (report.treatmentOverview?.length) {
      parts.push(`${t.reports.treatmentOverviewSectionTitle}: ${report.treatmentOverview.join('. ')}`);
    }
    if (report.warningSigns?.length) {
      parts.push(`${t.reports.warningSignsSectionTitle}: ${report.warningSigns.join('. ')}`);
    }
    if (report.questionsForDoctor?.length) {
      parts.push(`${t.reports.questionsSectionTitle}: ${report.questionsForDoctor.join('. ')}`);
    }
    parts.push(t.reports.conditionsShortDisclaimer);
    return parts.filter(Boolean).join(' ');
  }, [conditions, report, t.reports, urgency]);

  if (!hasAnyExtendedData) {
    return null;
  }

  const toggleSection = (key: CollapsibleKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const likelihoodBadgeClass = (lk: 'low' | 'medium' | 'high') => {
    if (lk === 'high') return 'bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]';
    if (lk === 'medium') return 'bg-[#FFEDD5] text-[#C2410C] border border-[#FDBA74]';
    return 'bg-[#E2E8F0] text-[#334155] border border-[#CBD5E1]';
  };

  const urgencyBoxClass =
    urgency === 'urgent'
      ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
      : urgency === 'soon'
      ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]'
      : 'bg-[#F0FDF4] border-[#86EFAC] text-[#166534]';

  const urgencyPillClass =
    urgency === 'urgent'
      ? 'bg-[#DC2626] text-white'
      : urgency === 'soon'
      ? 'bg-[#EA580C] text-white'
      : 'bg-[#15803D] text-white';

  interface CollapsibleItem {
    key: CollapsibleKey;
    title: string;
    icon: React.FC<{ className?: string }>;
    text?: string;
    list?: string[];
  }

  const allCollapsibleItems: CollapsibleItem[] = [
    {
      key: 'specialist',
      title: t.reports.specialistSectionTitle,
      icon: Stethoscope,
      text: report.specialist,
    },
    {
      key: 'confirmatory',
      title: t.reports.confirmatorySectionTitle,
      icon: FlaskConical,
      list: report.confirmatoryTests,
    },
    {
      key: 'generalCare',
      title: t.reports.generalCareSectionTitle,
      icon: HeartHandshake,
      list: report.generalCare,
    },
    {
      key: 'treatmentOverview',
      title: t.reports.treatmentOverviewSectionTitle,
      icon: Stethoscope,
      list: report.treatmentOverview,
    },
    {
      key: 'warningSigns',
      title: t.reports.warningSignsSectionTitle,
      icon: ShieldAlert,
      list: report.warningSigns,
    },
    {
      key: 'questions',
      title: t.reports.questionsSectionTitle,
      icon: HelpCircle,
      list: report.questionsForDoctor,
    },
  ];

  const collapsibleItems = allCollapsibleItems.filter(
    (item) => Boolean(item.text?.trim()) || Boolean(item.list && item.list.length > 0)
  );

  return (
    <section className="space-y-4 pt-3 border-t border-[#E3ECE6]">
      <div className="flex flex-col gap-3">
        <h4
          className={`text-xl font-bold text-[#102A1D] ${
            lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
          }`}
        >
          {t.reports.conditionsHeading}
        </h4>

        <ListenControl
          speechId={`${idPrefix}-conditions-overview`}
          text={sectionSpeechText}
          sourceLang={sourceLang}
        />
      </div>

      {/* Mandatory Prominent Notice Directly Above Conditions */}
      <div className="p-4 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/50 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#9A5B13] shrink-0 mt-0.5" />
        <p className="text-sm sm:text-base font-bold text-[#78350F] leading-relaxed">
          {t.reports.conditionsTopNotice}
        </p>
      </div>

      {/* Possible Conditions Cards OR All Normal Message */}
      {conditions.length === 0 ? (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#F0FDF4] border border-[#86EFAC] flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-base font-bold text-[#166534]">{t.reports.allNormalTitle}</div>
            <p className="text-sm sm:text-base text-[#14532D] leading-relaxed">
              {report.overallNote || t.reports.allNormalFallback}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {conditions.slice(0, 4).map((cond, idx) => (
            <div
              key={`${cond.name}-${idx}`}
              className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-lg font-bold text-[#102A1D]">{cond.name}</h5>
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-xl text-sm font-bold shrink-0 ${likelihoodBadgeClass(
                    cond.likelihood
                  )}`}
                >
                  {t.reports.likelihoodLabels[cond.likelihood]}
                </span>
              </div>
              <p className="text-base text-[#1E3A2B] leading-relaxed">{cond.explanation}</p>
              {cond.basedOn && (
                <p className="text-sm font-semibold text-[#476453]">
                  <span className="text-[#136F48]">{t.reports.basedOnLabel}:</span> {cond.basedOn}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Prominent Urgency Card */}
      <div className={`p-4 rounded-2xl border space-y-2 ${urgencyBoxClass}`}>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm sm:text-base font-bold">{t.reports.urgencyLabel}:</span>
          <span className={`px-3 py-1 rounded-xl text-sm font-bold ${urgencyPillClass}`}>
            {t.reports.urgencyLabels[urgency]}
          </span>
        </div>
        {report.urgencyReason && (
          <p className="text-sm sm:text-base font-medium leading-relaxed">
            {report.urgencyReason}
          </p>
        )}
        {conditions.length > 0 && report.overallNote && (
          <p className="text-sm leading-relaxed opacity-90">{report.overallNote}</p>
        )}
      </div>

      {/* 6 Collapsible Sections (Each with its own Listen control) */}
      {collapsibleItems.length > 0 && (
        <div className="space-y-2.5">
          {collapsibleItems.map((item) => {
            const Icon = item.icon;
            const isOpen = openSections[item.key];
            const sectionBodyText = item.list
              ? `${item.title}. ${item.list.join('. ')}`
              : `${item.title}. ${item.text ?? ''}`;

            return (
              <div
                key={item.key}
                className="rounded-2xl border border-[#DCE6DF] bg-white overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleSection(item.key)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-start hover:bg-[#F7FAF8] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-base font-bold text-[#102A1D]">
                    <Icon className="w-5 h-5 text-[#136F48] shrink-0" />
                    <span>{item.title}</span>
                  </span>
                  {isOpen ? (
                    <ChevronUp className="w-5 h-5 text-[#476453] shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-[#476453] shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-1 border-t border-[#E3ECE6] space-y-3 bg-[#F7FAF8]/60">
                    {item.list ? (
                      <ul className="list-disc ps-5 space-y-1.5 text-base text-[#1E3A2B] leading-relaxed">
                        {item.list.map((q, idx) => (
                          <li key={idx}>{q}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-base text-[#1E3A2B] leading-relaxed whitespace-pre-line">
                        {item.text}
                      </p>
                    )}

                    <ListenControl
                      speechId={`${idPrefix}-sec-${item.key}`}
                      text={sectionBodyText}
                      sourceLang={sourceLang}
                      compact
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Short Reminder Disclaimer at End of Section */}
      <p className="text-sm font-semibold text-[#78350F] bg-[#FEF3C7]/70 border border-[#F59E0B]/30 rounded-2xl p-3.5">
        {t.reports.conditionsShortDisclaimer}
      </p>
    </section>
  );
};
