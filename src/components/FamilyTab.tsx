import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  Send,
  Settings,
  Share2,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildDailySummaryShareText,
  isEmailJsConfigured,
} from '../services/familyAlertService';
import {
  isValidEmailAddress,
  isValidInternationalPhone,
  normalizeInternationalPhone,
} from '../services/storageService';
import {
  buildWhatsAppUrl,
  formatDisplayDate,
  formatDisplayTime,
} from '../utils/dateUtils';
import { ShareWithFamilyModal } from './ShareWithFamilyModal';

export const FamilyTab: React.FC = () => {
  const {
    data,
    lang,
    t,
    todayDoses,
    openSettings,
    addFamilyContact,
    deleteFamilyContact,
    sendTestFamilyEmail,
    sendTodaySummaryEmail,
    logWhatsAppShare,
  } = useApp();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notifyMissedEmail, setNotifyMissedEmail] = useState(true);
  const [notifyMissedWhatsApp, setNotifyMissedWhatsApp] = useState(true);
  const [notifySummary, setNotifySummary] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sendingSummaryEmail, setSendingSummaryEmail] = useState(false);
  const [summaryEmailFeedback, setSummaryEmailFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailFeedback, setTestEmailFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(t.family.errName);
      return;
    }

    const trimmedEmail = email.trim();
    const rawPhone = phone.trim();
    const normalizedPhone = rawPhone ? normalizeInternationalPhone(rawPhone) : '';

    if (trimmedEmail && !isValidEmailAddress(trimmedEmail)) {
      setError(t.family.errEmail);
      return;
    }

    if (rawPhone && !isValidInternationalPhone(normalizedPhone)) {
      setError(t.family.errPhone);
      return;
    }

    if (!trimmedEmail && !normalizedPhone) {
      setError(t.family.errContactInfo);
      return;
    }

    // Warn and block duplicate email or WhatsApp phone
    const emailLower = trimmedEmail.toLowerCase();
    if (
      emailLower &&
      data.familyContacts.some((c) => c.email.trim().toLowerCase() === emailLower)
    ) {
      setError(t.family.errDuplicateEmail);
      return;
    }

    if (
      normalizedPhone &&
      data.familyContacts.some((c) => c.phone.trim() === normalizedPhone)
    ) {
      setError(t.family.errDuplicatePhone);
      return;
    }

    addFamilyContact({
      name: name.trim(),
      email: trimmedEmail,
      phone: normalizedPhone,
      notifyMissedEmail: Boolean(trimmedEmail) && notifyMissedEmail,
      notifyMissedWhatsApp: Boolean(normalizedPhone) && notifyMissedWhatsApp,
      notifySummary,
    });

    setName('');
    setEmail('');
    setPhone('');
    setNotifyMissedEmail(true);
    setNotifyMissedWhatsApp(true);
    setNotifySummary(true);
  };

  const personName = data.settings.name.trim() || t.common.userFallback;
  const summaryMessage = buildDailySummaryShareText(todayDoses, personName, lang);

  const summaryWaTarget =
    data.familyContacts.find((c) => c.notifySummary && c.phone) ??
    data.familyContacts.find((c) => c.phone) ??
    null;
  const summaryUrl = buildWhatsAppUrl(summaryWaTarget?.phone ?? '', summaryMessage);

  const handleSendSummaryEmail = async () => {
    setSummaryEmailFeedback(null);
    setSendingSummaryEmail(true);
    try {
      const res = await sendTodaySummaryEmail();
      setSummaryEmailFeedback({
        type: res.ok ? 'ok' : 'err',
        text: res.message,
      });
    } finally {
      setSendingSummaryEmail(false);
    }
  };

  const handleSendTestEmail = async () => {
    setTestEmailFeedback(null);
    setTestingEmail(true);
    try {
      const res = await sendTestFamilyEmail();
      setTestEmailFeedback({
        type: res.ok ? 'ok' : 'err',
        text: res.message,
      });
    } finally {
      setTestingEmail(false);
    }
  };

  const alertLogEntries = Object.values(data.sentFamilyAlerts).sort((a, b) =>
    b.sentAt.localeCompare(a.sentAt)
  );
  const emailReady = isEmailJsConfigured(data.settings.emailJs);

  const formatLogTimestamp = (iso: string): string => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
    const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(
      dt.getMinutes()
    ).padStart(2, '0')}`;
    return `${formatDisplayDate(dateStr, lang)} · ${formatDisplayTime(timeStr, lang)}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h2
          className={`text-2xl font-bold text-[#102A1D] ${
            lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
          }`}
        >
          {t.family.title}
        </h2>
        <p className="text-base text-[#476453] mt-1 leading-relaxed">{t.family.desc}</p>
      </div>

      {!emailReady && (
        <div className="p-4 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm sm:text-base text-[#134E34]">
          <span className="font-medium">{t.family.emailNotConfiguredHint}</span>
          <button
            type="button"
            onClick={openSettings}
            className="min-h-[48px] px-4 py-2 rounded-xl bg-white hover:bg-[#F7FAF8] border border-[#136F48] text-[#136F48] text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>{t.family.openSettingsLink}</span>
          </button>
        </div>
      )}

      {/* Share Today's Summary & Test Email Card */}
      <div className="bg-white border border-[#DCE6DF] rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-xl font-bold text-[#102A1D]">{t.family.shareSummaryTitle}</h3>
            <p className="text-base text-[#476453]">{t.family.shareSummaryDesc}</p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowSummaryModal(true)}
              className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
              <span>{t.family.shareSummaryDialogBtn}</span>
            </button>

            <a
              href={summaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                logWhatsAppShare({
                  contact: summaryWaTarget,
                  type: 'daily_summary',
                  subjectLabel: t.family.alertTypes.daily_summary,
                })
              }
              className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              <span>{t.family.shareSummaryBtn}</span>
            </a>

            <button
              type="button"
              disabled={sendingSummaryEmail}
              onClick={handleSendSummaryEmail}
              className="min-h-[52px] px-5 py-3 rounded-2xl bg-white hover:bg-[#EBF5EF] border border-[#136F48] disabled:opacity-60 text-[#136F48] text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {sendingSummaryEmail ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Mail className="w-5 h-5" />
              )}
              <span>
                {sendingSummaryEmail ? t.family.sendingEmail : t.family.shareSummaryEmailBtn}
              </span>
            </button>

            <button
              type="button"
              disabled={testingEmail}
              onClick={handleSendTestEmail}
              className="min-h-[52px] px-4 py-3 rounded-2xl bg-[#F7FAF8] hover:bg-[#EBF5EF] border border-[#DCE6DF] disabled:opacity-60 text-[#102A1D] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {testingEmail ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4 text-[#136F48]" />
              )}
              <span>
                {testingEmail ? t.settingsModal.testEmailSending : t.settingsModal.testEmailBtn}
              </span>
            </button>
          </div>
        </div>

        {summaryEmailFeedback && (
          <div
            className={`p-3.5 rounded-2xl text-sm sm:text-base font-semibold ${
              summaryEmailFeedback.type === 'ok'
                ? 'bg-[#DCFCE7] text-[#15803D]'
                : 'bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            {summaryEmailFeedback.text}
          </div>
        )}

        {testEmailFeedback && (
          <div
            className={`p-3.5 rounded-2xl text-sm sm:text-base font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              testEmailFeedback.type === 'ok'
                ? 'bg-[#DCFCE7] text-[#15803D]'
                : 'bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            <span>{testEmailFeedback.text}</span>
            {testEmailFeedback.type === 'err' && !emailReady && (
              <button
                type="button"
                onClick={openSettings}
                className="min-h-[48px] px-3.5 py-1.5 rounded-xl bg-white text-[#136F48] text-sm font-bold border border-[#136F48] shrink-0 cursor-pointer"
              >
                {t.family.openSettingsLink}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Family Contacts */}
        <div className="lg:col-span-7 space-y-4">
          {data.familyContacts.length === 0 ? (
            <div className="bg-white border border-[#DCE6DF] rounded-3xl p-8 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EBF5EF] text-[#136F48] flex items-center justify-center">
                <Users className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-[#102A1D]">{t.family.emptyTitle}</h3>
              <p className="text-base text-[#476453] max-w-md mx-auto leading-relaxed">
                {t.family.emptyDesc}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.familyContacts.map((contact) => (
                <div
                  key={contact.id}
                  className="bg-white border border-[#DCE6DF] rounded-3xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-xl font-bold text-[#102A1D]">{contact.name}</h3>
                      {contact.email && (
                        <div
                          className="text-sm text-[#476453] flex items-center gap-1.5 break-all"
                          dir="ltr"
                        >
                          <Mail className="w-4 h-4 shrink-0 text-[#136F48]" />
                          <span>{contact.email}</span>
                        </div>
                      )}
                      {contact.phone && (
                        <div className="text-base text-[#476453] tabular-nums" dir="ltr">
                          {contact.phone}
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2 shrink-0">
                      {contact.phone && (
                        <a
                          href={buildWhatsAppUrl(contact.phone, summaryMessage)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            logWhatsAppShare({
                              contact,
                              type: 'daily_summary',
                              subjectLabel: t.family.alertTypes.daily_summary,
                            })
                          }
                          className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold flex items-center justify-center gap-2"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>{t.family.sendMessageBtn}</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => deleteFamilyContact(contact.id)}
                        aria-label={t.family.delete}
                        className="min-h-[48px] min-w-[48px] px-3 py-2 rounded-2xl bg-[#F7FAF8] hover:bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    {contact.notifyMissedEmail && contact.email && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#EBF5EF] text-[#136F48]">
                        {t.family.toggleMissedEmail}
                      </span>
                    )}
                    {contact.notifyMissedWhatsApp && contact.phone && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#DCFCE7] text-[#15803D]">
                        {t.family.toggleMissedWhatsApp}
                      </span>
                    )}
                    {contact.notifySummary && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] text-[#334155]">
                        {t.family.toggleSummary}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Sent Family Alerts Log */}
          <div className="bg-white border border-[#DCE6DF] rounded-3xl p-5 space-y-3">
            <h3 className="text-lg font-bold text-[#102A1D]">{t.family.alertLogTitle}</h3>
            {alertLogEntries.length === 0 ? (
              <p className="text-sm text-[#476453]">{t.family.alertLogEmpty}</p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {alertLogEntries.slice(0, 20).map((entry) => (
                  <div
                    key={entry.key}
                    className="p-3.5 rounded-2xl bg-[#F7FAF8] border border-[#E3ECE6] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#EBF5EF] text-[#136F48] text-xs font-bold">
                          {t.family.alertTypes[entry.type]}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#334155] text-xs font-bold uppercase">
                          {entry.channel}
                        </span>
                        <span className="font-bold text-[#102A1D] truncate">
                          {entry.contactName || entry.recipient}
                        </span>
                      </div>
                      <div className="text-xs text-[#476453] truncate">
                        {entry.medicineName || entry.doseId}
                        {entry.scheduledTime
                          ? ` (${formatDisplayTime(entry.scheduledTime, lang)})`
                          : ''}
                        {' · '}
                        <span dir="ltr">{entry.recipient}</span>
                      </div>
                      <div className="text-xs text-[#64748B] tabular-nums">
                        {formatLogTimestamp(entry.sentAt)}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 self-start sm:self-center ${
                        entry.status === 'sent'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#FEE2E2] text-[#B91C1C]'
                      }`}
                    >
                      {entry.status === 'sent' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {entry.status === 'sent' ? t.family.alertLogSent : t.family.alertLogFailed}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Add Contact Form (Up to 3) */}
        <div className="lg:col-span-5 bg-white border border-[#DCE6DF] rounded-3xl p-5 sm:p-6">
          <h3
            className={`text-xl font-bold text-[#102A1D] mb-4 ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.family.addTitle}
          </h3>

          {data.familyContacts.length >= 3 ? (
            <div className="p-4 rounded-2xl bg-[#EBF5EF] text-[#134E34] text-base font-semibold">
              {t.family.limitReached}
            </div>
          ) : (
            <form onSubmit={handleAdd} className="space-y-4">
              {error && (
                <div className="p-3.5 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-sm font-semibold">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-base font-semibold text-[#102A1D] mb-1.5">
                  {t.family.nameLabel} *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.family.namePlaceholder}
                  className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-base text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
                />
              </div>

              <div>
                <label className="block text-base font-semibold text-[#102A1D] mb-1.5">
                  {t.family.emailLabel}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.family.emailPlaceholder}
                  dir="ltr"
                  className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-base text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
                />
              </div>

              <div>
                <label className="block text-base font-semibold text-[#102A1D] mb-1.5">
                  {t.family.phoneLabel}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t.family.phonePlaceholder}
                  dir="ltr"
                  className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-base tabular-nums text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
                />
              </div>

              <div className="space-y-2 pt-1">
                <div className="text-sm font-bold text-[#102A1D]">
                  {t.family.alertTogglesLabel}
                </div>

                <label className="min-h-[48px] px-3 py-2 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyMissedEmail}
                    onChange={(e) => setNotifyMissedEmail(e.target.checked)}
                    className="w-5 h-5 accent-[#136F48]"
                  />
                  <span className="text-sm font-semibold text-[#102A1D]">
                    {t.family.toggleMissedEmail}
                  </span>
                </label>

                <label className="min-h-[48px] px-3 py-2 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyMissedWhatsApp}
                    onChange={(e) => setNotifyMissedWhatsApp(e.target.checked)}
                    className="w-5 h-5 accent-[#136F48]"
                  />
                  <span className="text-sm font-semibold text-[#102A1D]">
                    {t.family.toggleMissedWhatsApp}
                  </span>
                </label>

                <label className="min-h-[48px] px-3 py-2 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifySummary}
                    onChange={(e) => setNotifySummary(e.target.checked)}
                    className="w-5 h-5 accent-[#136F48]"
                  />
                  <span className="text-sm font-semibold text-[#102A1D]">
                    {t.family.toggleSummary}
                  </span>
                </label>
              </div>

              <button
                type="submit"
                className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="w-5 h-5" />
                <span>{t.family.addBtn}</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {showSummaryModal && (
        <ShareWithFamilyModal
          type="daily_summary"
          title={t.share.dialogSummaryTitle}
          subjectLabel={t.family.alertTypes.daily_summary}
          message={summaryMessage}
          onClose={() => setShowSummaryModal(false)}
        />
      )}
    </div>
  );
};
