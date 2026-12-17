import React from 'react';
import { Cloud, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface PrivacyPolicyModalProps {
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ onClose }) => {
  const { lang, t } = useApp();

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] bg-[#0D2318]/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-[#DCE6DF] max-h-[90vh] overflow-y-auto p-5 sm:p-7 pb-safe space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E3ECE6]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-[#136F48] shrink-0" />
            <h2
              className={`text-xl font-bold text-[#102A1D] ${
                lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
              }`}
            >
              {t.privacyPage.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.settingsModal.close}
            className="min-h-[48px] min-w-[48px] rounded-xl bg-[#F7FAF8] text-[#102A1D] flex items-center justify-center hover:bg-[#EBF5EF] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-base text-[#1E3A2B] leading-relaxed">{t.privacyPage.intro}</p>

        <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-2.5">
          <div className="font-bold text-base text-[#102A1D] flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[#136F48] shrink-0" />
            <span>{t.privacyPage.cloudTitle}</span>
          </div>
          <ul className="space-y-2 list-disc ps-5 text-sm sm:text-base text-[#1E3A2B]">
            {t.privacyPage.cloudItems.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="p-4 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] space-y-2.5">
          <div className="font-bold text-base text-[#102A1D] flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#136F48] shrink-0" />
            <span>{t.privacyPage.localTitle}</span>
          </div>
          <ul className="space-y-2 list-disc ps-5 text-sm sm:text-base text-[#134E34]">
            {t.privacyPage.localItems.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold cursor-pointer"
        >
          {t.privacyPage.closeBtn}
        </button>
      </div>
    </div>
  );
};
