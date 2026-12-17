import React from 'react';
import { BellRing, Check, Clock, SkipForward } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDisplayTime } from '../utils/dateUtils';

export const DoseAlertModal: React.FC = () => {
  const { activeDoseAlert, lang, t, markDoseTaken, snoozeDose10Min, skipDose } = useApp();

  if (!activeDoseAlert) return null;

  const foodLabel = t.medicines.food[activeDoseAlert.medicine.foodTiming];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dose-alert-title"
      className="fixed inset-0 z-50 bg-[#0D2318]/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#DCE6DF] shadow-2xl p-6 sm:p-8 text-center">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#EBF5EF] text-[#136F48] flex items-center justify-center">
          <BellRing className="w-9 h-9" />
        </div>

        <h2
          id="dose-alert-title"
          className={`text-2xl font-bold text-[#102A1D] mb-4 ${
            lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
          }`}
        >
          {t.alert.title}
        </h2>

        <div className="bg-[#F7FAF8] border border-[#DCE6DF] rounded-2xl p-5 mb-6 space-y-2">
          <div className="text-sm font-medium text-[#476453]">{t.alert.medicineLabel}</div>
          <div className="text-2xl font-bold text-[#102A1D]">{activeDoseAlert.medicine.name}</div>
          <div className="text-lg font-semibold text-[#136F48]">
            {activeDoseAlert.medicine.dose} · {foodLabel}
          </div>
          <div className="text-base text-[#476453] tabular-nums">
            {t.alert.timeLabel}: {formatDisplayTime(activeDoseAlert.scheduledTime, lang)}
          </div>
          {activeDoseAlert.medicine.note && (
            <p className="text-sm text-[#476453] pt-1">{activeDoseAlert.medicine.note}</p>
          )}
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => markDoseTaken(activeDoseAlert)}
            className="w-full min-h-[56px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-lg font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Check className="w-6 h-6" />
            <span>{t.alert.takenBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => snoozeDose10Min(activeDoseAlert)}
            className="w-full min-h-[52px] px-6 py-3 rounded-2xl bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#78350F] text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Clock className="w-5 h-5" />
            <span>{t.alert.snoozeBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => skipDose(activeDoseAlert)}
            className="w-full min-h-[48px] px-6 py-3 rounded-2xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] text-base font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <SkipForward className="w-5 h-5" />
            <span>{t.alert.skipBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
