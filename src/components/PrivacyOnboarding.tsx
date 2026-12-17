import React, { useState } from 'react';
import { Globe, HeartHandshake, ShieldCheck, Smartphone } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const PrivacyOnboarding: React.FC = () => {
  const { lang, setLanguage, t, acceptPrivacy } = useApp();
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    acceptPrivacy(name);
  };

  return (
    <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white border border-[#DCE6DF] rounded-3xl shadow-sm p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#136F48] text-white flex items-center justify-center shrink-0">
              <HeartHandshake className="w-6 h-6" />
            </div>
            <div>
              <h1
                className={`text-2xl font-bold text-[#102A1D] ${
                  lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
                }`}
              >
                {t.appName}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLanguage(lang === 'ur' ? 'en' : 'ur')}
            className="min-h-[48px] px-4 py-2 rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] text-[#102A1D] font-semibold text-sm flex items-center gap-2 hover:bg-[#EBF5EF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-4 h-4 text-[#136F48]" />
            {t.switchLang}
          </button>
        </div>

        <h2
          className={`text-xl font-bold text-[#102A1D] mb-4 ${
            lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
          }`}
        >
          {t.privacy.title}
        </h2>

        <div className="space-y-4 mb-6">
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#F7FAF8] border border-[#E3ECE6]">
            <Smartphone className="w-6 h-6 text-[#136F48] shrink-0 mt-0.5" />
            <p className="text-base text-[#1E3A2B] leading-relaxed">{t.privacy.point1}</p>
          </div>
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#F7FAF8] border border-[#E3ECE6]">
            <ShieldCheck className="w-6 h-6 text-[#136F48] shrink-0 mt-0.5" />
            <p className="text-base text-[#1E3A2B] leading-relaxed">{t.privacy.point2}</p>
          </div>
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#FEF9EC] border border-[#F3DFB1]">
            <HeartHandshake className="w-6 h-6 text-[#9A5B13] shrink-0 mt-0.5" />
            <p className="text-base text-[#5E3A0D] leading-relaxed">{t.privacy.point3}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="onboarding-name" className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.privacy.nameLabel}
            </label>
            <input
              id="onboarding-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.privacy.namePlaceholder}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] bg-white text-[#102A1D] text-lg focus:outline-none focus:ring-2 focus:ring-[#136F48] focus:border-[#136F48]"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[56px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-lg font-bold transition-colors shadow-sm cursor-pointer"
          >
            {t.privacy.acceptBtn}
          </button>
        </form>
      </div>
    </div>
  );
};
