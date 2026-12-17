import React, { useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Database,
  Download,
  Globe,
  Info,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  Webhook,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isValidWebhookUrl } from '../services/familyAlertService';
import { isValidInternationalPhone } from '../services/storageService';

interface SettingsModalProps {
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ onClose }) => {
  const {
    data,
    lang,
    t,
    notificationStatus,
    requestNotifications,
    triggerTestReminderIn5Seconds,
    setLanguage,
    updateUserName,
    updateMissedAfterMinutes,
    updateEmailJsConfig,
    updateWebhookUrl,
    updateUserWhatsApp,
    webhookSyncState,
    syncWebhookNow,
    sendTestWhatsAppWebhook,
    sendTestFamilyEmail,
    loadDemoData,
    exportJsonData,
    importJsonData,
    deleteAllData,
    speakRemindersAloud,
    updateSpeakRemindersAloud,
    voiceLanguage,
    updateVoiceLanguage,
    authUserEmail,
    authUserName,
    isAdmin,
    isOfflineSession,
    authProviderIds,
    openPrivacyModal,
    signOutAction,
    deleteAccountAction,
    reauthGoogleDeleteAction,
    syncUserNameToCloud,
  } = useApp();

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [nameInput, setNameInput] = useState(data.settings.name);
  const [missedAfterInput, setMissedAfterInput] = useState(
    String(data.settings.missedAfterMinutes ?? 30)
  );
  const [serviceId, setServiceId] = useState(data.settings.emailJs.serviceId);
  const [templateId, setTemplateId] = useState(data.settings.emailJs.templateId);
  const [publicKey, setPublicKey] = useState(data.settings.emailJs.publicKey);
  const [webhookInput, setWebhookInput] = useState(data.settings.webhookUrl);
  const [userWhatsAppInput, setUserWhatsAppInput] = useState(data.settings.userWhatsApp);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [testReminderMsg, setTestReminderMsg] = useState<string | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailFeedback, setTestEmailFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [webhookErr, setWebhookErr] = useState<string | null>(null);
  const [userWhatsAppErr, setUserWhatsAppErr] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [needsReauthForDelete, setNeedsReauthForDelete] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<string | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const handleNameBlur = () => {
    updateUserName(nameInput);
    syncUserNameToCloud(nameInput);
  };

  const handleOpenAdmin = () => {
    onClose();
    window.location.hash = '#admin';
  };

  const handleDeleteAccount = async () => {
    setAccountFeedback(null);
    setDeletingAccount(true);
    try {
      const res = await deleteAccountAction(needsReauthForDelete ? reauthPassword : undefined);
      if (!res.ok) {
        if (res.requiresReauth) {
          setNeedsReauthForDelete(true);
        }
        setAccountFeedback(res.message);
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleGoogleReauthDelete = async () => {
    setAccountFeedback(null);
    setDeletingAccount(true);
    try {
      const res = await reauthGoogleDeleteAction();
      if (!res.ok) {
        setAccountFeedback(res.message);
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const hasPasswordProvider = authProviderIds.includes('password');
  const hasGoogleProvider = authProviderIds.includes('google.com');

  const syncEmailJs = (nextService: string, nextTemplate: string, nextPublic: string) => {
    updateEmailJsConfig({
      serviceId: nextService,
      templateId: nextTemplate,
      publicKey: nextPublic,
    });
  };

  const handleWebhookChange = (val: string) => {
    setWebhookInput(val);
    setWebhookErr(null);
    const trimmed = val.trim();
    if (!trimmed) {
      updateWebhookUrl('');
      return;
    }
    if (isValidWebhookUrl(trimmed)) {
      updateWebhookUrl(trimmed);
    }
  };

  const handleWebhookBlur = () => {
    const trimmed = webhookInput.trim();
    if (trimmed && !isValidWebhookUrl(trimmed)) {
      setWebhookErr(t.settingsModal.webhookInvalid);
    } else {
      setWebhookErr(null);
      updateWebhookUrl(trimmed);
    }
  };

  const handleUserWhatsAppChange = (val: string) => {
    setUserWhatsAppInput(val);
    setUserWhatsAppErr(null);
    const cleaned = val.replace(/[\s\-()]/g, '').trim();
    if (!cleaned) {
      updateUserWhatsApp('');
      return;
    }
    if (isValidInternationalPhone(cleaned)) {
      updateUserWhatsApp(cleaned);
    }
  };

  const handleUserWhatsAppBlur = () => {
    const cleaned = userWhatsAppInput.replace(/[\s\-()]/g, '').trim();
    if (!cleaned) {
      setUserWhatsAppInput('');
      setUserWhatsAppErr(null);
      updateUserWhatsApp('');
      return;
    }
    if (!isValidInternationalPhone(cleaned)) {
      setUserWhatsAppErr(t.settingsModal.userWhatsAppInvalid);
    } else {
      setUserWhatsAppInput(cleaned);
      setUserWhatsAppErr(null);
      updateUserWhatsApp(cleaned);
    }
  };

  const handleSyncScheduleNow = async () => {
    setWebhookErr(null);
    setUserWhatsAppErr(null);
    const trimmedUrl = webhookInput.trim();
    const cleanedPhone = userWhatsAppInput.replace(/[\s\-()]/g, '').trim();

    if (!isValidWebhookUrl(trimmedUrl)) {
      setWebhookErr(t.settingsModal.webhookNeedUrl);
      return;
    }
    if (cleanedPhone && !isValidInternationalPhone(cleanedPhone)) {
      setUserWhatsAppErr(t.settingsModal.userWhatsAppInvalid);
      return;
    }

    if (cleanedPhone) {
      setUserWhatsAppInput(cleanedPhone);
    }
    updateWebhookUrl(trimmedUrl);
    updateUserWhatsApp(cleanedPhone);
    await syncWebhookNow({ webhookUrl: trimmedUrl, userWhatsApp: cleanedPhone });
  };

  const handleSendTestWhatsApp = async () => {
    setWebhookErr(null);
    setUserWhatsAppErr(null);
    const trimmedUrl = webhookInput.trim();
    const cleanedPhone = userWhatsAppInput.replace(/[\s\-()]/g, '').trim();

    if (!isValidWebhookUrl(trimmedUrl)) {
      setWebhookErr(t.settingsModal.webhookNeedUrl);
      return;
    }
    if (!isValidInternationalPhone(cleanedPhone)) {
      setUserWhatsAppErr(t.settingsModal.testWhatsAppNeedPhone);
      return;
    }

    setUserWhatsAppInput(cleanedPhone);
    updateWebhookUrl(trimmedUrl);
    updateUserWhatsApp(cleanedPhone);
    await sendTestWhatsAppWebhook({ webhookUrl: trimmedUrl, userWhatsApp: cleanedPhone });
  };

  const formatLastSynced = (iso: string | null): string | null => {
    if (!iso) return null;
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return null;
      return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-PK', {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
      }).format(dt);
    } catch {
      return null;
    }
  };

  const handleTestReminder = () => {
    setTestReminderMsg(t.settingsModal.testReminderScheduled);
    triggerTestReminderIn5Seconds(() => {
      setTestReminderMsg(t.settingsModal.testReminderFired);
    });
  };

  const handleSendTestEmail = async () => {
    syncEmailJs(serviceId, templateId, publicKey);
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

  const handleLoadDemo = () => {
    loadDemoData();
    setFeedback({ type: 'ok', text: t.settingsModal.demoLoaded });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const ok = importJsonData(text);
      if (ok) {
        setFeedback({ type: 'ok', text: t.settingsModal.importSuccess });
      } else {
        setFeedback({ type: 'err', text: t.settingsModal.importError });
      }
    } catch {
      setFeedback({ type: 'err', text: t.settingsModal.importError });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const permissionLabel =
    notificationStatus === 'granted'
      ? t.settingsModal.permissionGranted
      : notificationStatus === 'denied'
      ? t.settingsModal.permissionDenied
      : notificationStatus === 'default'
      ? t.settingsModal.permissionDefault
      : t.settingsModal.permissionUnsupported;

  const permissionBadgeClass =
    notificationStatus === 'granted'
      ? 'bg-[#DCFCE7] text-[#15803D]'
      : notificationStatus === 'denied'
      ? 'bg-[#FEE2E2] text-[#B91C1C]'
      : 'bg-[#FEF3C7] text-[#9A5B13]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0D2318]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-[#DCE6DF] max-h-[92vh] overflow-y-auto p-5 sm:p-7 pb-safe space-y-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E3ECE6]">
          <h2
            className={`text-xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.settingsModal.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.settingsModal.close}
            className="min-h-[48px] min-w-[48px] rounded-xl bg-[#F7FAF8] text-[#102A1D] flex items-center justify-center hover:bg-[#EBF5EF] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {feedback && (
          <div
            className={`p-4 rounded-2xl text-base font-semibold ${
              feedback.type === 'ok'
                ? 'bg-[#DCFCE7] text-[#15803D]'
                : 'bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Account Section */}
        <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-3">
          <div className="font-bold text-base text-[#102A1D] flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#136F48]" />
            <span>{t.account.sectionTitle}</span>
          </div>

          <div className="p-3 rounded-xl bg-white border border-[#E3ECE6] space-y-0.5">
            <div className="text-xs font-semibold text-[#476453]">{t.account.signedInAs}</div>
            <div className="text-base font-bold text-[#102A1D] break-words">
              {data.settings.name.trim() || authUserName || t.common.userFallback}
            </div>
            {authUserEmail && (
              <div className="text-sm text-[#476453] break-all" dir="ltr">
                {authUserEmail}
              </div>
            )}
            {isOfflineSession && (
              <div className="text-xs font-semibold text-[#9A5B13] pt-1">
                {t.account.offlineSignedInNote}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void signOutAction()}
              className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white hover:bg-[#FEF2F2] border border-[#DCE6DF] text-[#102A1D] text-sm sm:text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#B91C1C]" />
              <span>{t.account.signOutBtn}</span>
            </button>

            <button
              type="button"
              onClick={openPrivacyModal}
              className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white hover:bg-[#EBF5EF] border border-[#DCE6DF] text-[#136F48] text-sm sm:text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t.account.privacyLinkBtn}</span>
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={handleOpenAdmin}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LayoutDashboard className="w-5 h-5" />
              <span>{t.account.adminPanelBtn}</span>
            </button>
          )}

          {accountFeedback && (
            <div className="p-3 rounded-xl bg-[#FEE2E2] text-[#991B1B] text-sm font-semibold">
              {accountFeedback}
            </div>
          )}

          {!confirmDeleteAccount ? (
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteAccount(true);
                setNeedsReauthForDelete(false);
                setAccountFeedback(null);
              }}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] text-sm sm:text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>{t.account.deleteAccountBtn}</span>
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-[#FEE2E2] space-y-3">
              <div className="font-bold text-sm text-[#991B1B]">
                {needsReauthForDelete ? t.account.reauthTitle : t.account.deleteAccountConfirmTitle}
              </div>
              <p className="text-xs sm:text-sm text-[#7F1D1D] leading-relaxed">
                {needsReauthForDelete ? t.account.reauthDesc : t.account.deleteAccountConfirmDesc}
              </p>

              {needsReauthForDelete && hasPasswordProvider && (
                <div>
                  <label className="block text-xs font-bold text-[#7F1D1D] mb-1">
                    {t.account.reauthPasswordLabel}
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    value={reauthPassword}
                    onChange={(e) => setReauthPassword(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-xl border border-[#FCA5A5] bg-white text-base text-[#102A1D]"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                {needsReauthForDelete && hasGoogleProvider && !hasPasswordProvider ? (
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => void handleGoogleReauthDelete()}
                    className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {deletingAccount ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>{t.account.reauthGoogleBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => void handleDeleteAccount()}
                    className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {deletingAccount && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {deletingAccount
                        ? t.account.deletingAccount
                        : needsReauthForDelete
                        ? t.account.reauthSubmitBtn
                        : t.account.deleteAccountConfirmBtn}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => {
                    setConfirmDeleteAccount(false);
                    setNeedsReauthForDelete(false);
                    setReauthPassword('');
                    setAccountFeedback(null);
                  }}
                  className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-white text-[#102A1D] text-sm font-semibold cursor-pointer"
                >
                  {t.medicines.form.cancel}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Name & Language */}
        <div className="space-y-4">
          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.settingsModal.userName}
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                updateUserName(e.target.value);
              }}
              onBlur={handleNameBlur}
              placeholder={t.privacy.namePlaceholder}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-base text-[#102A1D]"
            />
          </div>

          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.settingsModal.language}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`min-h-[48px] px-4 py-2 rounded-2xl font-bold text-base border flex items-center justify-center gap-2 cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#136F48] text-white border-[#136F48]'
                    : 'bg-[#F7FAF8] text-[#102A1D] border-[#DCE6DF]'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>{t.langOptionEn}</span>
              </button>
              <button
                type="button"
                onClick={() => setLanguage('ur')}
                className={`min-h-[48px] px-4 py-2 rounded-2xl font-bold text-base border flex items-center justify-center gap-2 cursor-pointer ${
                  lang === 'ur'
                    ? 'bg-[#136F48] text-white border-[#136F48]'
                    : 'bg-[#F7FAF8] text-[#102A1D] border-[#DCE6DF]'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>{t.langOptionUr}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Reminders & Notifications Controls */}
        <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-base text-[#102A1D] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#136F48]" />
              <span>{t.settingsModal.notificationsTitle}</span>
            </div>
            <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${permissionBadgeClass}`}>
              {permissionLabel}
            </span>
          </div>

          <p className="text-sm text-[#134E34] bg-[#EBF5EF] p-3 rounded-xl flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#136F48]" />
            <span>{t.settingsModal.notificationsKeepNote}</span>
          </p>

          <div className="pt-1">
            <label
              htmlFor="missed-after-minutes"
              className="block text-sm font-semibold text-[#102A1D] mb-1"
            >
              {t.settingsModal.missedAfterLabel}
            </label>
            <input
              id="missed-after-minutes"
              type="number"
              min={1}
              max={720}
              value={missedAfterInput}
              onChange={(e) => {
                const raw = e.target.value;
                setMissedAfterInput(raw);
                const parsed = Number(raw);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  updateMissedAfterMinutes(parsed);
                }
              }}
              onBlur={() => {
                const parsed = Number(missedAfterInput);
                const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : 30;
                setMissedAfterInput(String(safe));
                updateMissedAfterMinutes(safe);
              }}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-[#CBD8CF] bg-white text-base tabular-nums text-[#102A1D]"
            />
            <p className="text-xs text-[#476453] mt-1">{t.settingsModal.missedAfterHint}</p>
          </div>

          {/* Speak reminders aloud toggle + voice language */}
          <div className="pt-2 border-t border-[#DCE6DF] space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-sm font-bold text-[#102A1D] flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-[#136F48]" />
                  <span>{t.settingsModal.speakRemindersLabel}</span>
                </div>
                <p className="text-xs text-[#476453]">{t.settingsModal.speakRemindersHint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={speakRemindersAloud}
                aria-label={t.settingsModal.speakRemindersLabel}
                onClick={() => updateSpeakRemindersAloud(!speakRemindersAloud)}
                className={`min-h-[48px] min-w-[68px] px-3 rounded-2xl text-sm font-bold border transition-colors shrink-0 cursor-pointer ${
                  speakRemindersAloud
                    ? 'bg-[#136F48] text-white border-[#136F48]'
                    : 'bg-white text-[#476453] border-[#CBD8CF]'
                }`}
              >
                {speakRemindersAloud ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#476453]">{t.voice.voiceLangAria}</span>
              <div className="inline-flex items-center rounded-xl border border-[#DCE6DF] bg-white p-1 gap-1">
                <button
                  type="button"
                  onClick={() => updateVoiceLanguage('ur')}
                  aria-pressed={voiceLanguage === 'ur'}
                  className={`min-h-[48px] px-3 py-1 rounded-lg text-sm font-bold cursor-pointer ${
                    voiceLanguage === 'ur'
                      ? 'bg-[#136F48] text-white'
                      : 'text-[#102A1D] hover:bg-[#EBF5EF]'
                  }`}
                >
                  {t.voice.voiceLangUr}
                </button>
                <button
                  type="button"
                  onClick={() => updateVoiceLanguage('en')}
                  aria-pressed={voiceLanguage === 'en'}
                  className={`min-h-[48px] px-3 py-1 rounded-lg text-sm font-bold cursor-pointer ${
                    voiceLanguage === 'en'
                      ? 'bg-[#136F48] text-white'
                      : 'text-[#102A1D] hover:bg-[#EBF5EF]'
                  }`}
                >
                  {t.voice.voiceLangEn}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {notificationStatus !== 'granted' && notificationStatus !== 'unsupported' && (
              <button
                type="button"
                onClick={requestNotifications}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                <span>{t.settingsModal.requestPermBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleTestReminder}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-white hover:bg-[#EBF5EF] border border-[#136F48] text-[#136F48] text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <BellRing className="w-5 h-5" />
              <span>{t.settingsModal.testReminderBtn}</span>
            </button>
          </div>

          {testReminderMsg && (
            <div className="p-3 rounded-xl bg-[#DCFCE7] text-[#15803D] text-sm font-semibold">
              {testReminderMsg}
            </div>
          )}
        </div>

        {/* PWA Install Prompt */}
        {!isInstalled && (isInstallable || isIOS) && (
          <div className="p-4 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] space-y-3">
            {isInstallable && (
              <button
                type="button"
                onClick={install}
                className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Smartphone className="w-5 h-5" />
                <span>{t.settingsModal.installApp}</span>
              </button>
            )}
            {isIOS && !isInstallable && (
              <>
                <button
                  type="button"
                  onClick={() => setShowIosGuide((v) => !v)}
                  className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-5 h-5" />
                  <span>{t.settingsModal.installApp}</span>
                </button>
                <p className="text-sm font-semibold text-[#134E34]">
                  {t.settingsModal.installIosHint}
                </p>
                {showIosGuide && (
                  <div className="text-sm text-[#134E34] space-y-1 pt-1">
                    <div className="font-bold">{t.settingsModal.installIosGuideTitle}</div>
                    <div>{t.settingsModal.installIosStep1}</div>
                    <div>{t.settingsModal.installIosStep2}</div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* EmailJS Family Alerts Configuration */}
        <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-3.5">
          <div className="font-bold text-base text-[#102A1D] flex items-center gap-2">
            <Mail className="w-5 h-5 text-[#136F48]" />
            <span>{t.settingsModal.emailJsTitle}</span>
          </div>

          <div className="p-3 rounded-xl bg-white border border-[#DCE6DF] text-xs sm:text-sm text-[#476453] space-y-1">
            <div className="font-bold text-[#102A1D]">{t.settingsModal.emailJsHelpTitle}</div>
            <p className="whitespace-pre-line leading-relaxed">{t.settingsModal.emailJsHelpSteps}</p>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                {t.settingsModal.emailJsServiceId}
              </label>
              <input
                type="text"
                value={serviceId}
                dir="ltr"
                onChange={(e) => {
                  setServiceId(e.target.value);
                  syncEmailJs(e.target.value, templateId, publicKey);
                }}
                placeholder="service_xxxxxxx"
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                {t.settingsModal.emailJsTemplateId}
              </label>
              <input
                type="text"
                value={templateId}
                dir="ltr"
                onChange={(e) => {
                  setTemplateId(e.target.value);
                  syncEmailJs(serviceId, e.target.value, publicKey);
                }}
                placeholder="template_xxxxxxx"
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                {t.settingsModal.emailJsPublicKey}
              </label>
              <input
                type="text"
                value={publicKey}
                dir="ltr"
                onChange={(e) => {
                  setPublicKey(e.target.value);
                  syncEmailJs(serviceId, templateId, e.target.value);
                }}
                placeholder="xxxxxxxxxxxxxxxxx"
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={testingEmail}
            onClick={handleSendTestEmail}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-white hover:bg-[#EBF5EF] border border-[#136F48] text-[#136F48] text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            {testingEmail ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{testingEmail ? t.settingsModal.testEmailSending : t.settingsModal.testEmailBtn}</span>
          </button>

          {testEmailFeedback && (
            <div
              className={`p-3 rounded-xl text-sm font-semibold ${
                testEmailFeedback.type === 'ok'
                  ? 'bg-[#DCFCE7] text-[#15803D]'
                  : 'bg-[#FEE2E2] text-[#991B1B]'
              }`}
            >
              {testEmailFeedback.text}
            </div>
          )}
        </div>

        {/* Optional Automation Webhook */}
        <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-3">
          <div className="font-bold text-base text-[#102A1D] flex items-center gap-2">
            <Webhook className="w-5 h-5 text-[#136F48]" />
            <span>{t.settingsModal.webhookTitle}</span>
          </div>
          <p className="text-xs sm:text-sm text-[#476453]">{t.settingsModal.webhookDesc}</p>

          <div>
            <label
              htmlFor="sehat-user-whatsapp"
              className="block text-sm font-semibold text-[#102A1D] mb-1"
            >
              {t.settingsModal.userWhatsAppLabel}
            </label>
            <input
              id="sehat-user-whatsapp"
              name="sehat-user-whatsapp"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={userWhatsAppInput}
              dir="ltr"
              onChange={(e) => handleUserWhatsAppChange(e.target.value)}
              onBlur={handleUserWhatsAppBlur}
              placeholder={t.settingsModal.userWhatsAppPlaceholder}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
            />
            {userWhatsAppErr && (
              <div className="text-sm font-semibold text-[#B91C1C] mt-1">{userWhatsAppErr}</div>
            )}
          </div>

          <div>
            <label
              htmlFor="sehat-webhook-url"
              className="block text-sm font-semibold text-[#102A1D] mb-1"
            >
              {t.settingsModal.webhookUrlLabel}
            </label>
            <input
              id="sehat-webhook-url"
              name="sehat-webhook-url"
              type="url"
              autoComplete="off"
              value={webhookInput}
              dir="ltr"
              onChange={(e) => handleWebhookChange(e.target.value)}
              onBlur={handleWebhookBlur}
              placeholder={t.settingsModal.webhookPlaceholder}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
            />
            {webhookErr && (
              <div className="text-sm font-semibold text-[#B91C1C] mt-1">{webhookErr}</div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={webhookSyncState.syncing || webhookSyncState.testingWhatsApp}
              onClick={handleSyncScheduleNow}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] disabled:opacity-60 text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {webhookSyncState.syncing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {webhookSyncState.syncing
                  ? t.settingsModal.syncingScheduleBtn
                  : t.settingsModal.syncScheduleBtn}
              </span>
            </button>

            <button
              type="button"
              disabled={webhookSyncState.syncing || webhookSyncState.testingWhatsApp}
              onClick={handleSendTestWhatsApp}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-white hover:bg-[#EBF5EF] disabled:opacity-60 border border-[#136F48] text-[#136F48] text-sm sm:text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {webhookSyncState.testingWhatsApp ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
              <span>
                {webhookSyncState.testingWhatsApp
                  ? t.settingsModal.sendingTestWhatsAppBtn
                  : t.settingsModal.sendTestWhatsAppBtn}
              </span>
            </button>
          </div>

          {formatLastSynced(webhookSyncState.lastSyncedAt ?? data.settings.webhookLastSyncedAt ?? null) && (
            <div className="text-xs sm:text-sm font-medium text-[#476453]">
              {t.settingsModal.lastSyncedAt.replace(
                '{time}',
                formatLastSynced(
                  webhookSyncState.lastSyncedAt ?? data.settings.webhookLastSyncedAt ?? null
                ) || ''
              )}
            </div>
          )}

          {webhookSyncState.feedback && (
            <div
              className={`p-3 rounded-xl text-sm font-semibold ${
                webhookSyncState.feedback.type === 'ok'
                  ? 'bg-[#DCFCE7] text-[#15803D]'
                  : 'bg-[#FEE2E2] text-[#991B1B]'
              }`}
            >
              {webhookSyncState.feedback.text}
            </div>
          )}
        </div>

        {/* Demo Data Seeder */}
        <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-3">
          <div className="font-bold text-base text-[#102A1D]">{t.settingsModal.demoTitle}</div>
          <p className="text-sm text-[#476453]">{t.settingsModal.demoDesc}</p>
          <button
            type="button"
            onClick={handleLoadDemo}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-white hover:bg-[#EBF5EF] text-[#136F48] border-2 border-[#136F48] text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Database className="w-5 h-5" />
            <span>{t.settingsModal.loadDemoBtn}</span>
          </button>
        </div>

        {/* Backup & Restore */}
        <div className="space-y-3 pt-2 border-t border-[#E3ECE6]">
          <div className="font-bold text-base text-[#102A1D]">{t.settingsModal.backupTitle}</div>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={exportJsonData}
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#F7FAF8] hover:bg-[#EBF5EF] border border-[#DCE6DF] text-[#102A1D] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#136F48]" />
              <span>{t.settingsModal.exportBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#F7FAF8] hover:bg-[#EBF5EF] border border-[#DCE6DF] text-[#102A1D] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#136F48]" />
              <span>{t.settingsModal.importBtn}</span>
            </button>
          </div>
        </div>

        {/* About & Medical Safety */}
        <div className="p-4 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] space-y-2">
          <div className="font-bold text-base text-[#102A1D] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#136F48] shrink-0" />
            <span>{t.settingsModal.aboutTitle}</span>
          </div>
          <p className="text-sm text-[#134E34] leading-relaxed">{t.settingsModal.aboutText}</p>
        </div>

        {/* Delete All Data */}
        <div className="pt-2 border-t border-[#E3ECE6] space-y-3">
          {!confirmDeleteAll ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteAll(true)}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-5 h-5" />
              <span>{t.settingsModal.deleteAllBtn}</span>
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-[#FEE2E2] space-y-3">
              <p className="text-sm font-semibold text-[#991B1B]">
                {t.settingsModal.deleteConfirmText}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    deleteAllData();
                    setConfirmDeleteAll(false);
                    setNameInput('');
                    setMissedAfterInput('30');
                    setServiceId('');
                    setTemplateId('');
                    setPublicKey('');
                    setWebhookInput('');
                    setUserWhatsAppInput('');
                    setWebhookErr(null);
                    setUserWhatsAppErr(null);
                    onClose();
                  }}
                  className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-sm font-bold cursor-pointer"
                >
                  {t.settingsModal.confirmYes}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-white text-[#102A1D] text-sm font-semibold cursor-pointer"
                >
                  {t.medicines.form.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
