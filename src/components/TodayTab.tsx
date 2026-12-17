import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Info,
  MailCheck,
  MessageCircle,
  SkipForward,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { DoseStatus, TodayDoseInstance } from '../types';
import {
  buildWhatsAppUrl,
  formatDisplayDate,
  formatDisplayTime,
  getLocalTodayStr,
  getShortDayLabel,
} from '../utils/dateUtils';
import { AppointmentModal } from './AppointmentModal';
import { ListenControl } from './ListenControl';

export const TodayTab: React.FC = () => {
  const {
    data,
    lang,
    t,
    setActiveTab,
    todayDoses,
    awayMissedItems,
    dismissAwaySummary,
    familyAlertNotice,
    dismissFamilyAlertNotice,
    appointmentBanners,
    dismissAppointmentBanner,
    adherence7Days,
    notificationStatus,
    requestNotifications,
    dismissNotificationPrompt,
    markDoseTaken,
    snoozeDose10Min,
    skipDose,
    deleteAppointment,
  } = useApp();

  const [showApptModal, setShowApptModal] = useState(false);
  const [notifyDose, setNotifyDose] = useState<TodayDoseInstance | null>(null);

  const todayStr = getLocalTodayStr();
  const displayName = data.settings.name.trim();

  const takenCount = todayDoses.filter((d) => d.status === 'taken').length;
  const missedCount = todayDoses.filter((d) => d.status === 'missed').length;
  const remainingCount = todayDoses.filter((d) => d.status === 'upcoming' || d.status === 'due').length;

  const upcomingAppointments = data.appointments.filter((a) => a.date >= todayStr);

  const todayScheduleSpeechText = useMemo(() => {
    if (todayDoses.length === 0) {
      return t.voice.scheduleNoDoses;
    }
    const person = displayName || t.common.userFallback;
    const intro = t.voice.scheduleIntro.replace('{name}', person);
    const items = todayDoses.map((d) => {
      const timeLabel = formatDisplayTime(d.scheduledTime, lang);
      const foodLabel = t.medicines.food[d.medicine.foodTiming];
      const statusLabel = t.today.status[d.status];
      return t.voice.scheduleDoseItem
        .replace('{time}', timeLabel)
        .replace('{med}', d.medicine.name)
        .replace('{dose}', d.medicine.dose)
        .replace('{food}', foodLabel)
        .replace('{status}', statusLabel);
    });
    return [intro, ...items].join(' ');
  }, [displayName, lang, t, todayDoses]);

  const buildMissedWhatsAppMessage = (dose: TodayDoseInstance) => {
    const person = displayName || t.common.userFallback;
    const timeFormatted = formatDisplayTime(dose.scheduledTime, lang);
    return t.whatsapp.missedDoseTemplate
      .replace('{name}', person)
      .replace('{med}', dose.medicine.name)
      .replace('{dose}', dose.medicine.dose)
      .replace('{time}', timeFormatted);
  };

  const renderStatusBadge = (status: DoseStatus) => {
    switch (status) {
      case 'taken':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#DCFCE7] text-[#15803D] text-sm font-bold">
            <CheckCircle2 className="w-4 h-4" />
            <span>{t.today.status.taken}</span>
          </span>
        );
      case 'due':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FEF3C7] text-[#9A5B13] text-sm font-bold">
            <Bell className="w-4 h-4" />
            <span>{t.today.status.due}</span>
          </span>
        );
      case 'missed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm font-bold">
            <AlertCircle className="w-4 h-4" />
            <span>{t.today.status.missed}</span>
          </span>
        );
      case 'skipped':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#F1F5F9] text-[#475569] text-sm font-semibold">
            <SkipForward className="w-4 h-4" />
            <span>{t.today.status.skipped}</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#EBF5EF] text-[#136F48] text-sm font-semibold">
            <Clock className="w-4 h-4" />
            <span>{t.today.status.upcoming}</span>
          </span>
        );
    }
  };

  const showNotificationAsk =
    notificationStatus === 'default' && !data.settings.notificationsAsked;

  const waEnabledContacts = data.familyContacts.filter(
    (c) => c.notifyMissedWhatsApp !== false && Boolean(c.phone)
  );
  const waTargets = waEnabledContacts.length > 0 ? waEnabledContacts : data.familyContacts;

  return (
    <div className="space-y-6">
      {/* Greeting & Reminder Info Banner */}
      <div className="space-y-3">
        <div>
          <p className="text-base font-semibold text-[#136F48]">
            {t.today.greeting}
            {displayName ? `${t.today.greetingComma}${displayName}` : ''}
          </p>
          <h2
            className={`text-2xl sm:text-3xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.today.title}
          </h2>
        </div>

        <div className="p-4 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] flex items-start gap-3">
          <Info className="w-5 h-5 text-[#136F48] shrink-0 mt-0.5" />
          <p className="text-sm sm:text-base text-[#134E34] font-medium leading-relaxed">
            {t.today.reminderBanner}
          </p>
        </div>

        {familyAlertNotice && (
          <div
            className={`p-4 rounded-2xl flex items-center justify-between gap-3 text-sm sm:text-base font-semibold ${
              familyAlertNotice.type === 'err'
                ? 'bg-[#FEE2E2] text-[#991B1B]'
                : 'bg-[#DCFCE7] text-[#15803D]'
            }`}
          >
            <span>{familyAlertNotice.text}</span>
            <button
              type="button"
              onClick={dismissFamilyAlertNotice}
              aria-label={t.today.dismiss}
              className="min-h-[48px] min-w-[48px] rounded-xl bg-white/70 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* "While you were away" summary */}
        {awayMissedItems.length > 0 && (
          <div className="p-4 sm:p-5 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <History className="w-6 h-6 text-[#B91C1C] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-[#991B1B]">{t.today.awayTitle}</h3>
                  <p className="text-sm text-[#7F1D1D] mt-0.5">
                    {t.today.awayDesc.replace('{count}', String(awayMissedItems.length))}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissAwaySummary}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-white text-[#991B1B] text-sm font-bold border border-[#FECACA] shrink-0 cursor-pointer"
              >
                {t.today.awayDismiss}
              </button>
            </div>
            <ul className="space-y-1.5 ps-9 text-sm text-[#7F1D1D]">
              {awayMissedItems.slice(0, 5).map((item) => (
                <li key={item.id} className="tabular-nums">
                  <span className="font-bold">{item.medicineName}</span> ({item.dose}) ·{' '}
                  {formatDisplayDate(item.date, lang)} · {formatDisplayTime(item.scheduledTime, lang)}
                </li>
              ))}
            </ul>
          </div>
        )}

        {showNotificationAsk && (
          <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#DCE6DF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Bell className="w-6 h-6 text-[#136F48] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-[#102A1D]">{t.today.notifPromptTitle}</h3>
                <p className="text-sm text-[#476453] mt-0.5">{t.today.notifPromptDesc}</p>
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={requestNotifications}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#136F48] text-white text-sm font-bold cursor-pointer"
              >
                {t.today.notifAllowBtn}
              </button>
              <button
                type="button"
                onClick={dismissNotificationPrompt}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#F1F5F9] text-[#334155] text-sm font-semibold cursor-pointer"
              >
                {t.today.notifLaterBtn}
              </button>
            </div>
          </div>
        )}

        {/* Active appointment & lab follow-up reminder banners */}
        {appointmentBanners.map((banner) => (
          <div
            key={banner.id}
            className="p-4 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/40 flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              {banner.kind === 'followup' ? (
                <FileText className="w-6 h-6 text-[#9A5B13] shrink-0 mt-0.5" />
              ) : (
                <Stethoscope className="w-6 h-6 text-[#9A5B13] shrink-0 mt-0.5" />
              )}
              <div>
                <div className="text-base font-bold text-[#78350F]">
                  {banner.kind === 'followup'
                    ? banner.type === 'two_hours'
                      ? t.today.followUpTwoHours
                      : t.today.followUpDayBefore
                    : banner.type === 'two_hours'
                    ? t.today.twoHoursReminder
                    : t.today.dayBeforeReminder}
                </div>
                <div className="text-sm text-[#78350F] tabular-nums">
                  {banner.title} · {formatDisplayDate(banner.date, lang)} ·{' '}
                  {formatDisplayTime(banner.time, lang)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissAppointmentBanner(banner.id)}
              aria-label={t.today.dismiss}
              className="min-h-[48px] min-w-[48px] rounded-xl bg-white/70 text-[#78350F] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        ))}
      </div>

      {/* Main Responsive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-[#DCE6DF] rounded-3xl p-4 sm:p-5">
            <ListenControl
              speechId="today-schedule"
              text={todayScheduleSpeechText}
              sourceLang={lang}
              buttonLabel={t.voice.readScheduleBtn}
            />
          </div>

          {todayDoses.length === 0 ? (
            <div className="bg-white border border-[#DCE6DF] rounded-3xl p-8 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EBF5EF] text-[#136F48] flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-[#102A1D]">{t.today.noDosesTitle}</h3>
              <p className="text-base text-[#476453] max-w-md mx-auto leading-relaxed">
                {t.today.noDosesDesc}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('medicines')}
                className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold cursor-pointer"
              >
                {t.today.goToMedicines}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {todayDoses.map((dose) => {
                const foodLabel = t.medicines.food[dose.medicine.foodTiming];
                const showActionButtons = dose.status === 'due' || dose.status === 'upcoming';
                const singleContact = waTargets.length === 1 ? waTargets[0] : null;
                const directWaUrl = buildWhatsAppUrl(
                  singleContact?.phone ?? '',
                  buildMissedWhatsAppMessage(dose)
                );

                const emailAlertSent = Object.values(data.sentFamilyAlerts).some(
                  (entry) =>
                    entry.doseId === dose.id &&
                    entry.channel === 'email' &&
                    entry.status === 'sent'
                );

                return (
                  <div
                    key={dose.id}
                    className={`bg-white rounded-3xl p-5 border transition-colors ${
                      dose.status === 'due'
                        ? 'border-[#D97706] shadow-sm'
                        : 'border-[#DCE6DF]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                      <div>
                        <div className="text-lg font-bold text-[#136F48] tabular-nums">
                          {formatDisplayTime(dose.scheduledTime, lang)}
                        </div>
                        <h3 className="text-xl font-bold text-[#102A1D] mt-0.5">
                          {dose.medicine.name}
                        </h3>
                        <p className="text-base text-[#476453] font-medium">
                          {dose.medicine.dose} · {foodLabel}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        {renderStatusBadge(dose.status)}
                        {dose.status === 'missed' && emailAlertSent && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EBF5EF] text-[#136F48] text-xs font-bold">
                            <MailCheck className="w-3.5 h-3.5" />
                            <span>{t.today.emailSentBadge}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {dose.medicine.note && (
                      <p className="text-sm text-[#476453] mb-4">{dose.medicine.note}</p>
                    )}

                    {showActionButtons && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => markDoseTaken(dose)}
                          className="min-h-[50px] px-4 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <Check className="w-5 h-5" />
                          <span>{t.today.actions.taken}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => snoozeDose10Min(dose)}
                          className="min-h-[50px] px-4 py-3 rounded-2xl bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#78350F] text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <Clock className="w-5 h-5" />
                          <span>{t.today.actions.snooze}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => skipDose(dose)}
                          className="min-h-[50px] px-4 py-3 rounded-2xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] text-base font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <SkipForward className="w-5 h-5" />
                          <span>{t.today.actions.skip}</span>
                        </button>
                      </div>
                    )}

                    {dose.status === 'missed' && (
                      <div className="pt-3 flex flex-col sm:flex-row gap-2.5">
                        {waTargets.length <= 1 ? (
                          <a
                            href={directWaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-h-[48px] px-4 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors"
                          >
                            <MessageCircle className="w-5 h-5 shrink-0" />
                            <span>{t.today.actions.notifyFamily}</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setNotifyDose(dose)}
                            className="flex-1 min-h-[48px] px-4 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <MessageCircle className="w-5 h-5 shrink-0" />
                            <span>{t.today.actions.notifyFamily}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => markDoseTaken(dose)}
                          className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#F7FAF8] hover:bg-[#EBF5EF] border border-[#DCE6DF] text-[#102A1D] text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-4 h-4 text-[#136F48]" />
                          <span>{t.today.actions.taken}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Today's Summary & 7-Day Adherence Chart */}
          <div className="bg-white border border-[#DCE6DF] rounded-3xl p-5 space-y-5">
            <h3
              className={`text-xl font-bold text-[#102A1D] ${
                lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
              }`}
            >
              {t.today.summaryTitle}
            </h3>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-2xl bg-[#DCFCE7]">
                <div className="text-2xl font-bold text-[#15803D] tabular-nums">{takenCount}</div>
                <div className="text-sm font-semibold text-[#166534] mt-1">{t.today.takenCount}</div>
              </div>
              <div className="p-3 rounded-2xl bg-[#FEE2E2]">
                <div className="text-2xl font-bold text-[#B91C1C] tabular-nums">{missedCount}</div>
                <div className="text-sm font-semibold text-[#991B1B] mt-1">{t.today.missedCount}</div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F1F5F9]">
                <div className="text-2xl font-bold text-[#334155] tabular-nums">{remainingCount}</div>
                <div className="text-sm font-semibold text-[#475569] mt-1">{t.today.remainingCount}</div>
              </div>
            </div>

            <div className="pt-2 border-t border-[#E3ECE6]">
              <h4 className="text-base font-bold text-[#102A1D] mb-4">{t.today.chartTitle}</h4>
              <div className="grid grid-cols-7 gap-2 items-end h-36">
                {adherence7Days.map((day) => {
                  const barHeight = day.total > 0 ? Math.max(12, day.percent) : 8;
                  return (
                    <div key={day.date} className="flex flex-col items-center justify-end h-full gap-1.5">
                      <span className="text-xs font-semibold text-[#476453] tabular-nums">
                        {day.total > 0 ? `${day.percent}%` : '—'}
                      </span>
                      <div className="w-full max-w-[32px] h-24 bg-[#EEF4F0] rounded-xl flex items-end overflow-hidden">
                        <div
                          className={`w-full rounded-xl transition-all ${
                            day.total === 0
                              ? 'bg-[#CBD8CF]'
                              : day.percent >= 80
                              ? 'bg-[#136F48]'
                              : day.percent >= 50
                              ? 'bg-[#D97706]'
                              : 'bg-[#DC2626]'
                          }`}
                          style={{ height: `${barHeight}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium text-[#476453]">
                        {getShortDayLabel(day.date, lang)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Doctor Appointments Section */}
          <div className="bg-white border border-[#DCE6DF] rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3
                className={`text-xl font-bold text-[#102A1D] ${
                  lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
                }`}
              >
                {t.today.appointmentsTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowApptModal(true)}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#EBF5EF] hover:bg-[#D6ECE0] text-[#136F48] text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>{t.today.addAppointmentBtn}</span>
              </button>
            </div>

            {upcomingAppointments.length === 0 ? (
              <p className="text-base text-[#476453] py-2">{t.today.noAppointments}</p>
            ) : (
              <div className="space-y-3">
                {upcomingAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#E3ECE6] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="text-base font-bold text-[#102A1D]">{appt.doctorName}</div>
                      <div className="text-sm font-semibold text-[#136F48] tabular-nums">
                        {formatDisplayDate(appt.date, lang)} · {formatDisplayTime(appt.time, lang)}
                      </div>
                      {appt.note && <p className="text-sm text-[#476453]">{appt.note}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteAppointment(appt.id)}
                      aria-label={t.appointments.delete}
                      className="min-h-[48px] min-w-[48px] rounded-xl text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showApptModal && <AppointmentModal onClose={() => setShowApptModal(false)} />}

      {/* Family Contact Picker Modal when >1 family contact exists for Missed Dose WhatsApp */}
      {notifyDose && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0D2318]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#DCE6DF] p-6 pb-safe space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-[#102A1D]">{t.family.chooseContactTitle}</h3>
              <button
                type="button"
                onClick={() => setNotifyDose(null)}
                className="min-h-[48px] min-w-[48px] rounded-xl bg-[#F7FAF8] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              {waTargets.map((contact) => (
                <a
                  key={contact.id}
                  href={buildWhatsAppUrl(contact.phone, buildMissedWhatsAppMessage(notifyDose))}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setNotifyDose(null)}
                  className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-bold flex items-center justify-between gap-3"
                >
                  <span>{contact.name}</span>
                  <MessageCircle className="w-5 h-5" />
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
