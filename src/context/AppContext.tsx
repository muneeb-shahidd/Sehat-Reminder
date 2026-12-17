import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isVerifiedAdminIdentity } from '../config/adminConfig';
import { tFor } from '../i18n/translations';
import {
  buildScheduleWebhookPayload,
  dispatchMissedDoseFamilyAlerts,
  isEmailJsConfigured,
  isValidWebhookUrl,
  sendEmailViaEmailJs,
  sendTestWhatsAppWebhookRequest,
  syncScheduleToWebhook,
  type EmailJsTemplateParams,
} from '../services/familyAlertService';
import {
  auth,
  clearCachedAuthProfile,
  clearPendingConsentFlag,
  createOwnUserProfile,
  deleteCurrentUserAccount,
  enqueueDailyActiveSync,
  enqueueUsageIncrement,
  enqueueUserLoginSync,
  enqueueUserMetaUpdate,
  fetchOwnUserProfile,
  getAuthProviderIds,
  getFirebaseQueueHandlers,
  hasPendingConsentForUid,
  isOfflineOrTransientError,
  mapAuthErrorMessage,
  readCachedAuthProfile,
  reauthenticateGoogleForDeletion,
  reloadCurrentUser,
  resendVerificationEmail,
  saveCachedAuthProfile,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  subscribeToAuthState,
  testConnection,
} from '../services/firebaseService';
import { enqueue, flushQueue, startQueue } from '../services/offlineQueueService';
import {
  buildAwayMissedItems,
  compute7DayAdherence,
  evaluateAppointments,
  evaluateDoseSchedule,
  evaluateFollowUps,
  isReminderAudioUnlocked,
  playGentleReminderBeep,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
  triggerGentleVibration,
  unlockReminderAudio,
} from '../services/reminderService';
import {
  buildDemoData,
  clearAppData,
  getDefaultState,
  isValidEmailAddress,
  isValidInternationalPhone,
  loadAppData,
  saveAppData,
  validateImportedJson,
} from '../services/storageService';
import {
  prepareTextForSpeech,
  voiceManager,
  type VoiceSpeed,
  type VoiceStateSnapshot,
} from '../services/voiceService';
import type {
  AppDataState,
  Appointment,
  AppointmentReminderBanner,
  AwayMissedItem,
  DoseLog,
  EmailJsConfig,
  FamilyAlertLogEntry,
  FamilyAlertType,
  FamilyContact,
  LabFollowUp,
  LabReportExplanation,
  Language,
  Medicine,
  TabId,
  TodayDoseInstance,
} from '../types';
import { formatDisplayTime, getLocalTodayStr } from '../utils/dateUtils';

interface AppContextValue {
  data: AppDataState;
  lang: Language;
  t: ReturnType<typeof tFor>;
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  showSettings: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  storageError: string | null;
  dismissStorageError: () => void;
  familyAlertNotice: { type: 'ok' | 'err'; text: string } | null;
  dismissFamilyAlertNotice: () => void;
  todayDoses: TodayDoseInstance[];
  activeDoseAlert: TodayDoseInstance | null;
  awayMissedItems: AwayMissedItem[];
  dismissAwaySummary: () => void;
  appointmentBanners: AppointmentReminderBanner[];
  dismissAppointmentBanner: (id: string) => void;
  adherence7Days: Array<{ date: string; taken: number; total: number; percent: number }>;
  notificationStatus: NotificationPermission | 'unsupported';
  requestNotifications: () => Promise<void>;
  dismissNotificationPrompt: () => void;
  triggerTestReminderIn5Seconds: (onFired?: () => void) => void;
  setLanguage: (lang: Language) => void;
  acceptPrivacy: (name: string) => void;
  updateUserName: (name: string) => void;
  updateMissedAfterMinutes: (minutes: number) => void;
  updateEmailJsConfig: (config: EmailJsConfig) => void;
  updateWebhookUrl: (url: string) => void;
  updateUserWhatsApp: (phone: string) => void;
  webhookSyncState: {
    syncing: boolean;
    testingWhatsApp: boolean;
    lastSyncedAt: string | null;
    feedback: { type: 'ok' | 'err'; text: string } | null;
  };
  syncWebhookNow: (overrides?: {
    webhookUrl?: string;
    userWhatsApp?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  sendTestWhatsAppWebhook: (overrides?: {
    webhookUrl?: string;
    userWhatsApp?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  sendTestFamilyEmail: () => Promise<{ ok: boolean; message: string }>;
  sendTodaySummaryEmail: () => Promise<{ ok: boolean; message: string }>;
  sendShareEmails: (params: {
    contacts: FamilyContact[];
    type: FamilyAlertType;
    subjectLabel: string;
    message: string;
  }) => Promise<{ sentCount: number; failedCount: number }>;
  logWhatsAppShare: (params: {
    contact?: FamilyContact | null;
    type: FamilyAlertType;
    subjectLabel: string;
  }) => void;
  addMedicines: (meds: Omit<Medicine, 'id' | 'createdAt' | 'paused'>[]) => void;
  updateMedicine: (med: Medicine) => void;
  togglePauseMedicine: (id: string) => void;
  deleteMedicine: (id: string) => void;
  markDoseTaken: (dose: TodayDoseInstance) => void;
  snoozeDose10Min: (dose: TodayDoseInstance) => void;
  skipDose: (dose: TodayDoseInstance) => void;
  addAppointment: (appt: Omit<Appointment, 'id' | 'createdAt'>) => void;
  deleteAppointment: (id: string) => void;
  addFollowUp: (fu: Omit<LabFollowUp, 'id' | 'createdAt'>) => void;
  deleteFollowUp: (id: string) => void;
  saveReport: (report: Omit<LabReportExplanation, 'id' | 'createdAt'>) => void;
  deleteReport: (id: string) => void;
  addFamilyContact: (contact: Omit<FamilyContact, 'id'>) => void;
  deleteFamilyContact: (id: string) => void;
  loadDemoData: () => void;
  exportJsonData: () => void;
  importJsonData: (jsonText: string) => boolean;
  deleteAllData: () => void;
  voiceState: VoiceStateSnapshot;
  voiceLanguage: Language;
  speakRemindersAloud: boolean;
  updateVoiceLanguage: (voiceLang: Language) => void;
  updateSpeakRemindersAloud: (enabled: boolean) => void;
  playSpeech: (params: {
    id: string;
    text: string;
    sourceLang: Language;
    voiceLangOverride?: Language;
  }) => Promise<void>;
  pauseSpeech: () => void;
  resumeSpeech: () => void;
  stopSpeech: () => void;
  setVoiceSpeed: (speed: VoiceSpeed) => void;
  authStatus: 'loading' | 'signed_out' | 'verify_email' | 'needs_consent' | 'blocked' | 'authenticated';
  authUid: string | null;
  authUserEmail: string | null;
  authUserName: string | null;
  authEmailVerified: boolean;
  isAdmin: boolean;
  isOfflineSession: boolean;
  authProviderIds: string[];
  authNotice: string | null;
  dismissAuthNotice: () => void;
  showPrivacyModal: boolean;
  openPrivacyModal: () => void;
  closePrivacyModal: () => void;
  signInWithEmailAction: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  signUpWithEmailAction: (params: {
    name: string;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; message: string }>;
  signInWithGoogleAction: () => Promise<{ ok: boolean; message: string }>;
  sendPasswordResetAction: (email: string) => Promise<{ ok: boolean; message: string }>;
  resendVerificationAction: () => Promise<{ ok: boolean; message: string }>;
  checkEmailVerifiedAction: () => Promise<{ ok: boolean; message: string }>;
  confirmGoogleConsentAction: () => Promise<{ ok: boolean; message: string }>;
  signOutAction: () => Promise<void>;
  deleteAccountAction: (
    reauthPassword?: string
  ) => Promise<{ ok: boolean; requiresReauth?: boolean; message: string }>;
  reauthGoogleDeleteAction: () => Promise<{ ok: boolean; message: string }>;
  syncUserNameToCloud: (name: string) => void;
  recordReportAnalyzed: (eventKey: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoad = useMemo(() => loadAppData(), []);
  const [data, setData] = useState<AppDataState>(initialLoad.data);
  const [storageError, setStorageError] = useState<string | null>(initialLoad.error);
  const [familyAlertNotice, setFamilyAlertNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [activeTabState, setActiveTabState] = useState<TabId>('today');
  const [showSettings, setShowSettings] = useState(false);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [activeDoseAlert, setActiveDoseAlert] = useState<TodayDoseInstance | null>(null);
  const [awayMissedItems, setAwayMissedItems] = useState<AwayMissedItem[]>([]);
  const [appointmentBanners, setAppointmentBanners] = useState<AppointmentReminderBanner[]>([]);
  const [voiceState, setVoiceState] = useState<VoiceStateSnapshot>(() => voiceManager.getSnapshot());
  const [notificationStatus, setNotificationStatus] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });
  const [webhookSyncState, setWebhookSyncState] = useState<{
    syncing: boolean;
    testingWhatsApp: boolean;
    lastSyncedAt: string | null;
    feedback: { type: 'ok' | 'err'; text: string } | null;
  }>(() => ({
    syncing: false,
    testingWhatsApp: false,
    lastSyncedAt: initialLoad.data.settings.webhookLastSyncedAt ?? null,
    feedback: null,
  }));

  const dataRef = useRef<AppDataState>(data);
  dataRef.current = data;

  const firedAlertsRef = useRef<Record<string, string>>({ ...initialLoad.data.firedAlerts });
  const inFlightFamilyKeysRef = useRef<Set<string>>(new Set());
  const lastCheckAtRef = useRef<number>(0);
  const testTimerRef = useRef<number | null>(null);
  const voiceReminderTimerRef = useRef<number | null>(null);
  const debounceSyncTimerRef = useRef<number | null>(null);
  const skipInitialDebounceRef = useRef<boolean>(true);

  const initialCachedAuth = useMemo(() => readCachedAuthProfile(), []);
  const offlineAtBoot = typeof navigator !== 'undefined' && !navigator.onLine;
  const canStartOfflineAuthenticated =
    offlineAtBoot &&
    Boolean(
      initialCachedAuth &&
        initialCachedAuth.emailVerified &&
        initialCachedAuth.consentAccepted &&
        !initialCachedAuth.blocked
    );

  const [authStatus, setAuthStatus] = useState<
    'loading' | 'signed_out' | 'verify_email' | 'needs_consent' | 'blocked' | 'authenticated'
  >(() => (canStartOfflineAuthenticated ? 'authenticated' : 'loading'));
  const [authUid, setAuthUid] = useState<string | null>(() =>
    canStartOfflineAuthenticated ? initialCachedAuth?.uid ?? null : null
  );
  const [authUserEmail, setAuthUserEmail] = useState<string | null>(() =>
    canStartOfflineAuthenticated ? initialCachedAuth?.email ?? null : null
  );
  const [authUserName, setAuthUserName] = useState<string | null>(() =>
    canStartOfflineAuthenticated ? initialCachedAuth?.name ?? null : null
  );
  const [authEmailVerified, setAuthEmailVerified] = useState<boolean>(() =>
    canStartOfflineAuthenticated ? Boolean(initialCachedAuth?.emailVerified) : false
  );
  const [isOfflineSession, setIsOfflineSession] = useState<boolean>(canStartOfflineAuthenticated);
  const [authProviderIds, setAuthProviderIds] = useState<string[]>([]);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const authUidRef = useRef<string | null>(authUid);
  authUidRef.current = authUid;
  const explicitSignOutRef = useRef<boolean>(false);
  const sessionIdRef = useRef<string>(
    `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const loginRecordedForUidRef = useRef<string | null>(null);

  const lang = data.settings.language;
  const voiceLanguage: Language = data.settings.voiceLanguage ?? lang;
  const speakRemindersAloud = data.settings.speakRemindersAloud ?? true;
  const t = useMemo(() => tFor(lang), [lang]);

  useEffect(() => {
    const unsub = voiceManager.subscribe(setVoiceState);
    return () => {
      unsub();
      voiceManager.stop();
    };
  }, []);

  const setActiveTab = useCallback((tab: TabId) => {
    setActiveTabState((prev) => {
      if (prev !== tab) {
        voiceManager.stop();
      }
      return tab;
    });
  }, []);
  const activeTab = activeTabState;

  // Keep HTML dir and lang attributes synchronized with selected language
  useEffect(() => {
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  // Unlock Web Audio API on first user tap/keypress
  useEffect(() => {
    const handleFirstTap = () => {
      unlockReminderAudio();
    };
    window.addEventListener('pointerdown', handleFirstTap, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstTap, { once: true, passive: true });
    window.addEventListener('touchstart', handleFirstTap, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstTap);
      window.removeEventListener('keydown', handleFirstTap);
      window.removeEventListener('touchstart', handleFirstTap);
    };
  }, []);

  // Persist to versioned localStorage keys on every state change
  useEffect(() => {
    const res = saveAppData(data);
    if (!res.ok) {
      setStorageError(t.common.storageError);
    }
  }, [data, t.common.storageError]);

  // Startup connection check + offline sync queue (EmailJS, webhook, and minimal Firebase counts)
  useEffect(() => {
    void testConnection();
    const firebaseHandlers = getFirebaseQueueHandlers();
    const stopQueue = startQueue({
      ...firebaseHandlers,
      emailjs_send: async (payload) => {
        const templateParams = payload.templateParams as EmailJsTemplateParams | undefined;
        if (!templateParams) return 'drop';
        const res = await sendEmailViaEmailJs(dataRef.current.settings.emailJs, templateParams);
        if (res.ok) return 'ok';
        return res.error === 'NETWORK_ERROR' ? 'retry' : 'drop';
      },
      webhook_sync: async (payload) => {
        const url = typeof payload.webhookUrl === 'string' ? payload.webhookUrl : '';
        if (!isValidWebhookUrl(url)) return 'drop';
        const res = await syncScheduleToWebhook(url, dataRef.current);
        if (res.ok) return 'ok';
        return res.error === 'NETWORK_ERROR' ? 'retry' : 'drop';
      },
    });
    return stopQueue;
  }, []);

  // Firebase Auth listener with offline cached startup & blocked-user enforcement
  const reconcileAuthenticatedUser = useCallback(
    async (user: NonNullable<typeof auth.currentUser>) => {
      const displayName = (user.displayName || dataRef.current.settings.name || '').trim();
      const email = (user.email || '').trim();
      setAuthUid(user.uid);
      setAuthUserEmail(email || null);
      setAuthUserName(displayName || email.split('@')[0] || null);
      setAuthEmailVerified(user.emailVerified);
      setAuthProviderIds(getAuthProviderIds(user));

      if (!user.emailVerified) {
        setIsOfflineSession(false);
        setAuthStatus('verify_email');
        return;
      }

      const cached = readCachedAuthProfile();
      const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      if (offlineNow) {
        if (cached && cached.uid === user.uid && cached.consentAccepted && !cached.blocked) {
          setIsOfflineSession(true);
          setAuthStatus('authenticated');
          enqueueDailyActiveSync(user.uid);
          return;
        }
        if (hasPendingConsentForUid(user.uid)) {
          saveCachedAuthProfile({
            uid: user.uid,
            name: displayName || email.split('@')[0] || 'Patient',
            email,
            emailVerified: true,
            consentAccepted: true,
            blocked: false,
            cachedAt: new Date().toISOString(),
          });
          setData((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              privacyAccepted: true,
              name: prev.settings.name || displayName,
            },
          }));
          setIsOfflineSession(true);
          setAuthStatus('authenticated');
          enqueueUserLoginSync(
            user.uid,
            displayName || email.split('@')[0] || 'Patient',
            dataRef.current.settings.language,
            sessionIdRef.current
          );
          enqueueDailyActiveSync(user.uid);
          return;
        }
        setIsOfflineSession(true);
        setAuthStatus('needs_consent');
        return;
      }

      setIsOfflineSession(false);
      try {
        const profile = await fetchOwnUserProfile(user.uid);
        if (profile.blocked) {
          clearCachedAuthProfile();
          setAuthNotice(tFor(dataRef.current.settings.language).auth.accountDisabledMsg);
          setAuthStatus('blocked');
          await signOutUser().catch(() => {});
          return;
        }

        if (!profile.exists) {
          const hasConsent =
            hasPendingConsentForUid(user.uid) ||
            (cached?.uid === user.uid && cached.consentAccepted);
          if (!hasConsent) {
            setAuthStatus('needs_consent');
            return;
          }
          await createOwnUserProfile({
            uid: user.uid,
            name: displayName || email.split('@')[0] || 'Patient',
            email,
            language: dataRef.current.settings.language,
          });
          clearPendingConsentFlag();
          loginRecordedForUidRef.current = user.uid;
        } else if (loginRecordedForUidRef.current !== user.uid) {
          loginRecordedForUidRef.current = user.uid;
          enqueueUserLoginSync(
            user.uid,
            profile.record?.name || displayName || email.split('@')[0] || 'Patient',
            dataRef.current.settings.language,
            sessionIdRef.current
          );
        }

        const resolvedName =
          profile.record?.name || displayName || dataRef.current.settings.name || '';
        saveCachedAuthProfile({
          uid: user.uid,
          name: resolvedName,
          email,
          emailVerified: true,
          consentAccepted: true,
          blocked: false,
          cachedAt: new Date().toISOString(),
        });
        setAuthUserName(resolvedName || null);
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            privacyAccepted: true,
            name: prev.settings.name || resolvedName,
          },
        }));
        setAuthStatus('authenticated');
        enqueueDailyActiveSync(user.uid);
        void flushQueue(true);
      } catch (err) {
        if (isOfflineOrTransientError(err)) {
          if (
            (cached && cached.uid === user.uid && cached.consentAccepted && !cached.blocked) ||
            hasPendingConsentForUid(user.uid)
          ) {
            setIsOfflineSession(true);
            setAuthStatus('authenticated');
            enqueueDailyActiveSync(user.uid);
            return;
          }
        }
        console.error('[Auth] Error checking profile on startup:', err);
        setAuthStatus('authenticated');
      }
    },
    []
  );

  useEffect(() => {
    const unsub = subscribeToAuthState((user) => {
      if (!user) {
        const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
        const cached = readCachedAuthProfile();
        if (
          !explicitSignOutRef.current &&
          offlineNow &&
          cached &&
          cached.emailVerified &&
          cached.consentAccepted &&
          !cached.blocked
        ) {
          setAuthUid(cached.uid);
          setAuthUserEmail(cached.email);
          setAuthUserName(cached.name || null);
          setAuthEmailVerified(true);
          setIsOfflineSession(true);
          setAuthStatus('authenticated');
          return;
        }
        setAuthUid(null);
        setAuthUserEmail(null);
        setAuthUserName(null);
        setAuthEmailVerified(false);
        setAuthProviderIds([]);
        setIsOfflineSession(false);
        setAuthStatus((curr) => (curr === 'blocked' ? 'blocked' : 'signed_out'));
        return;
      }

      explicitSignOutRef.current = false;
      void reconcileAuthenticatedUser(user);
    });

    const handleOnline = () => {
      setIsOfflineSession(false);
      if (auth.currentUser) {
        void reconcileAuthenticatedUser(auth.currentUser);
      }
      void flushQueue(true);
    };
    window.addEventListener('online', handleOnline);

    return () => {
      unsub();
      window.removeEventListener('online', handleOnline);
    };
  }, [reconcileAuthenticatedUser]);

  const upsertDoseLog = useCallback((log: DoseLog) => {
    setData((prev) => {
      const idx = prev.doseLogs.findIndex((l) => l.id === log.id);
      const nextLogs = [...prev.doseLogs];
      if (idx >= 0) {
        nextLogs[idx] = log;
      } else {
        nextLogs.push(log);
      }
      return { ...prev, doseLogs: nextLogs };
    });
  }, []);

  const markDoseTaken = useCallback(
    (dose: TodayDoseInstance) => {
      if (voiceManager.getSnapshot().activeId === `reminder-${dose.id}`) {
        voiceManager.stop();
      }
      const alreadyTaken = dataRef.current.doseLogs.some(
        (l) => l.id === dose.id && l.status === 'taken'
      );
      upsertDoseLog({
        id: dose.id,
        medicineId: dose.medicine.id,
        date: dose.date,
        scheduledTime: dose.scheduledTime,
        status: 'taken',
        actedAt: new Date().toISOString(),
      });
      if (!alreadyTaken) {
        enqueueUsageIncrement(authUidRef.current, `taken_${dose.id}`, { dosesTaken: 1 });
      }
      setActiveDoseAlert((curr) => (curr?.id === dose.id ? null : curr));
    },
    [upsertDoseLog]
  );

  const snoozeDose10Min = useCallback(
    (dose: TodayDoseInstance) => {
      if (voiceManager.getSnapshot().activeId === `reminder-${dose.id}`) {
        voiceManager.stop();
      }
      const snoozedUntil = Date.now() + 10 * 60 * 1000;
      upsertDoseLog({
        id: dose.id,
        medicineId: dose.medicine.id,
        date: dose.date,
        scheduledTime: dose.scheduledTime,
        status: 'snoozed',
        snoozedUntil,
        actedAt: new Date().toISOString(),
      });
      setActiveDoseAlert((curr) => (curr?.id === dose.id ? null : curr));
    },
    [upsertDoseLog]
  );

  const skipDose = useCallback(
    (dose: TodayDoseInstance) => {
      if (voiceManager.getSnapshot().activeId === `reminder-${dose.id}`) {
        voiceManager.stop();
      }
      upsertDoseLog({
        id: dose.id,
        medicineId: dose.medicine.id,
        date: dose.date,
        scheduledTime: dose.scheduledTime,
        status: 'skipped',
        actedAt: new Date().toISOString(),
      });
      setActiveDoseAlert((curr) => (curr?.id === dose.id ? null : curr));
    },
    [upsertDoseLog]
  );

  const handleDoseActionById = useCallback(
    (action: string, doseId: string) => {
      const current = dataRef.current;
      const evaluation = evaluateDoseSchedule(
        current.medicines,
        current.doseLogs,
        new Date(),
        current.settings.missedAfterMinutes
      );
      const target = evaluation.todayDoses.find((d) => d.id === doseId);
      if (!target) return;
      if (action === 'taken') {
        markDoseTaken(target);
      } else if (action === 'snooze') {
        snoozeDose10Min(target);
      }
    },
    [markDoseTaken, snoozeDose10Min]
  );

  // Handle Service Worker notification click actions & URL action query fallback
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const notifAction = params.get('notifAction');
      const doseId = params.get('doseId');
      if (notifAction && doseId) {
        handleDoseActionById(notifAction, doseId);
        params.delete('notifAction');
        params.delete('doseId');
        const nextUrl =
          window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore invalid URLSearchParams
    }

    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; action?: string; doseId?: string } | null;
      if (msg?.type === 'DOSE_NOTIFICATION_ACTION' && msg.action && msg.doseId) {
        handleDoseActionById(msg.action, msg.doseId);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [handleDoseActionById]);

  const dispatchMissedAlertsAsync = useCallback(
    async (
      missedList: Array<{ log: DoseLog; medicine: Medicine }>,
      snapshot: AppDataState,
      todayDoses: TodayDoseInstance[]
    ) => {
      const todayStr = getLocalTodayStr();
      const eligible = missedList.filter((m) => m.log.date === todayStr);
      if (eligible.length === 0) return;

      const toSend: Array<{
        doseId: string;
        medicine: Medicine;
        date: string;
        scheduledTime: string;
      }> = [];

      for (const item of eligible) {
        const emailKeys = snapshot.familyContacts
          .filter((c) => c.notifyMissedEmail && isValidEmailAddress(c.email))
          .map((c) => `email_${item.log.id}_${c.id}`);
        const whKey = `webhook_${item.log.id}`;
        const candidateKeys = [...emailKeys, whKey];

        const needsDispatch = candidateKeys.some(
          (k) =>
            snapshot.sentFamilyAlerts[k]?.status !== 'sent' &&
            !inFlightFamilyKeysRef.current.has(k)
        );
        if (needsDispatch) {
          for (const k of candidateKeys) inFlightFamilyKeysRef.current.add(k);
          toSend.push({
            doseId: item.log.id,
            medicine: item.medicine,
            date: item.log.date,
            scheduledTime: item.log.scheduledTime,
          });
        }
      }

      if (toSend.length === 0) return;

      try {
        const { newEntries, hadEmailError } = await dispatchMissedDoseFamilyAlerts({
          missedDoses: toSend,
          todayDoses,
          allMedicines: snapshot.medicines,
          contacts: snapshot.familyContacts,
          emailJs: snapshot.settings.emailJs,
          webhookUrl: snapshot.settings.webhookUrl,
          patientName: snapshot.settings.name,
          language: snapshot.settings.language,
          alreadySent: snapshot.sentFamilyAlerts,
        });

        if (newEntries.length > 0) {
          setData((prev) => {
            const nextLog = { ...prev.sentFamilyAlerts };
            for (const entry of newEntries) {
              nextLog[entry.key] = entry;
            }
            return { ...prev, sentFamilyAlerts: nextLog };
          });

          for (const entry of newEntries) {
            if (entry.status === 'sent') {
              enqueueUsageIncrement(authUidRef.current, `fam_${entry.key}`, {
                familyAlertsSent: 1,
              });
            }
          }
        }

        if (hadEmailError) {
          setFamilyAlertNotice({
            type: 'err',
            text: tFor(snapshot.settings.language).family.emailSendError,
          });
        }
      } finally {
        for (const item of toSend) {
          for (const c of snapshot.familyContacts) {
            inFlightFamilyKeysRef.current.delete(`email_${item.doseId}_${c.id}`);
          }
          inFlightFamilyKeysRef.current.delete(`webhook_${item.doseId}`);
        }
      }
    },
    []
  );

  // Reminder engine: runs every 15 seconds, on visibilitychange, and on window focus
  const runReminderCheck = useCallback(
    (isStartupOrResume = false) => {
      const now = new Date();
      const nowMs = now.getTime();
      const gapSinceLastMs = lastCheckAtRef.current ? nowMs - lastCheckAtRef.current : 0;
      const treatAsAwayResume =
        isStartupOrResume && (lastCheckAtRef.current === 0 || gapSinceLastMs > 90 * 1000);
      lastCheckAtRef.current = nowMs;

      setNowTick(now);
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setNotificationStatus(Notification.permission);
      }

      const current = dataRef.current;
      if (!current.settings.privacyAccepted) return;

      const dict = tFor(current.settings.language);
      const missedAfterMins = current.settings.missedAfterMinutes ?? 30;
      const { todayDoses, newlyMissedLogs, newlyMissedWithMed, dueNowDoses } =
        evaluateDoseSchedule(current.medicines, current.doseLogs, now, missedAfterMins);
      const apptEval = evaluateAppointments(current.appointments, current.settings.language, now);
      const followEval = evaluateFollowUps(current.followUps, current.settings.language, now);

      // Build "While you were away" summary instead of flooding alerts
      if (newlyMissedWithMed.length > 0) {
        const awayItems = buildAwayMissedItems(
          newlyMissedWithMed,
          treatAsAwayResume,
          missedAfterMins
        );
        if (awayItems.length > 0) {
          setAwayMissedItems((prevAway) => {
            const seen = new Set(prevAway.map((a) => a.id));
            const merged = [...prevAway];
            for (const item of awayItems) {
              if (!seen.has(item.id)) merged.push(item);
            }
            return merged;
          });
        }
      }

      // Fire alert at most once per due window using persisted firedAlerts keys
      const newFiredAlerts: Record<string, string> = {};
      for (const due of dueNowDoses) {
        const alertKey = `${due.id}_${due.snoozedUntil ?? 0}`;
        if (!current.firedAlerts[alertKey] && !firedAlertsRef.current[alertKey]) {
          const firedAt = now.toISOString();
          firedAlertsRef.current[alertKey] = firedAt;
          newFiredAlerts[alertKey] = firedAt;

          setActiveDoseAlert((curr) => curr ?? due);
          playGentleReminderBeep();
          triggerGentleVibration();
          const title = dict.notifications.doseDueTitle;
          const body = `${due.medicine.name} — ${due.medicine.dose}`;
          void sendBrowserNotification(title, body, alertKey, {
            doseId: due.id,
            actions: [
              { action: 'taken', title: dict.notifications.actionTaken },
              { action: 'snooze', title: dict.notifications.actionSnooze },
            ],
          });

          if (
            (current.settings.speakRemindersAloud ?? true) &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            isReminderAudioUnlocked()
          ) {
            const targetVoiceLang = current.settings.voiceLanguage ?? current.settings.language;
            const voiceDict = tFor(targetVoiceLang);
            const spokenDose = prepareTextForSpeech(due.medicine.dose, targetVoiceLang);
            const phrase = voiceDict.voice.reminderPhrase
              .replace('{name}', due.medicine.name)
              .replace('{dose}', spokenDose);

            if (voiceReminderTimerRef.current !== null) {
              window.clearTimeout(voiceReminderTimerRef.current);
            }
            voiceReminderTimerRef.current = window.setTimeout(() => {
              voiceReminderTimerRef.current = null;
              if (document.visibilityState !== 'visible') return;
              void voiceManager.play({
                id: `reminder-${due.id}`,
                text: phrase,
                sourceLang: targetVoiceLang,
                voiceLang: targetVoiceLang,
                speed: voiceManager.getSnapshot().speed,
                uiLang: dataRef.current.settings.language,
              });
            }, 750);
          }
          break;
        }
      }

      const combinedBanners = [...apptEval.triggeredBanners, ...followEval.triggeredBanners];
      if (combinedBanners.length > 0) {
        playGentleReminderBeep();
        triggerGentleVibration();
        setAppointmentBanners((existing) => {
          const seen = new Set(existing.map((b) => b.id));
          const merged = [...existing];
          for (const b of combinedBanners) {
            if (!seen.has(b.id)) merged.push(b);
          }
          return merged;
        });
      }

      // Automatically dispatch family email & optional webhook for today's newly missed doses
      if (newlyMissedWithMed.length > 0) {
        void dispatchMissedAlertsAsync(newlyMissedWithMed, current, todayDoses);
        for (const m of newlyMissedLogs) {
          enqueueUsageIncrement(authUidRef.current, `missed_${m.id}`, { dosesMissed: 1 });
        }
      }

      const hasStateUpdates =
        newlyMissedLogs.length > 0 ||
        apptEval.updatedIds.length > 0 ||
        followEval.updatedIds.length > 0 ||
        Object.keys(newFiredAlerts).length > 0;

      if (!hasStateUpdates) return;

      setData((prev) => {
        const logMap = new Map(prev.doseLogs.map((l) => [l.id, l]));
        for (const m of newlyMissedLogs) {
          logMap.set(m.id, m);
        }

        const updatedAppointments =
          apptEval.updatedIds.length > 0
            ? prev.appointments.map((appt) => {
                const hit = apptEval.updatedIds.filter((u) => u.id === appt.id);
                if (hit.length === 0) return appt;
                const next = { ...appt };
                for (const h of hit) next[h.field] = true;
                return next;
              })
            : prev.appointments;

        const updatedFollowUps =
          followEval.updatedIds.length > 0
            ? prev.followUps.map((fu) => {
                const hit = followEval.updatedIds.filter((u) => u.id === fu.id);
                if (hit.length === 0) return fu;
                const next = { ...fu };
                for (const h of hit) next[h.field] = true;
                return next;
              })
            : prev.followUps;

        return {
          ...prev,
          doseLogs: Array.from(logMap.values()),
          appointments: updatedAppointments,
          followUps: updatedFollowUps,
          firedAlerts:
            Object.keys(newFiredAlerts).length > 0
              ? { ...prev.firedAlerts, ...newFiredAlerts }
              : prev.firedAlerts,
        };
      });
    },
    [dispatchMissedAlertsAsync]
  );

  useEffect(() => {
    runReminderCheck(true);
    const timer = window.setInterval(() => runReminderCheck(false), 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runReminderCheck(true);
      }
    };
    const onFocus = () => {
      runReminderCheck(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [runReminderCheck]);

  // Also re-check when medicines/missedAfterMinutes/privacyAccepted changes so newly added due doses trigger promptly
  useEffect(() => {
    if (data.settings.privacyAccepted) {
      runReminderCheck(false);
    }
  }, [
    data.medicines,
    data.appointments,
    data.followUps,
    data.settings.missedAfterMinutes,
    data.settings.privacyAccepted,
    runReminderCheck,
  ]);

  useEffect(() => {
    return () => {
      if (testTimerRef.current !== null) {
        window.clearTimeout(testTimerRef.current);
      }
      if (voiceReminderTimerRef.current !== null) {
        window.clearTimeout(voiceReminderTimerRef.current);
      }
    };
  }, []);

  const scheduleEvaluation = useMemo(
    () =>
      evaluateDoseSchedule(
        data.medicines,
        data.doseLogs,
        nowTick,
        data.settings.missedAfterMinutes
      ),
    [data.medicines, data.doseLogs, nowTick, data.settings.missedAfterMinutes]
  );

  const adherence7Days = useMemo(
    () => compute7DayAdherence(data.medicines, data.doseLogs, getLocalTodayStr(nowTick)),
    [data.medicines, data.doseLogs, nowTick]
  );

  const setLanguage = useCallback((language: Language) => {
    voiceManager.stop();
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        language,
        voiceLanguage: language,
      },
    }));
    enqueueUserMetaUpdate(authUidRef.current, { language });
  }, []);

  const updateVoiceLanguage = useCallback((nextVoiceLang: Language) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, voiceLanguage: nextVoiceLang },
    }));
  }, []);

  const updateSpeakRemindersAloud = useCallback((enabled: boolean) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, speakRemindersAloud: enabled },
    }));
  }, []);

  const playSpeech = useCallback(
    async ({
      id,
      text,
      sourceLang,
      voiceLangOverride,
    }: {
      id: string;
      text: string;
      sourceLang: Language;
      voiceLangOverride?: Language;
    }) => {
      const targetVoiceLang =
        voiceLangOverride ?? dataRef.current.settings.voiceLanguage ?? dataRef.current.settings.language;
      await voiceManager.play({
        id,
        text,
        sourceLang,
        voiceLang: targetVoiceLang,
        speed: voiceManager.getSnapshot().speed,
        uiLang: dataRef.current.settings.language,
      });
    },
    []
  );

  const pauseSpeech = useCallback(() => voiceManager.pause(), []);
  const resumeSpeech = useCallback(() => voiceManager.resume(), []);
  const stopSpeech = useCallback(() => voiceManager.stop(), []);
  const setVoiceSpeed = useCallback((speed: VoiceSpeed) => voiceManager.setSpeed(speed), []);

  const acceptPrivacy = useCallback((name: string) => {
    unlockReminderAudio();
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        name: name.trim(),
        privacyAccepted: true,
      },
    }));
  }, []);

  const updateUserName = useCallback((name: string) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, name: name.trim() },
    }));
  }, []);

  const updateMissedAfterMinutes = useCallback((minutes: number) => {
    const clean = Number.isFinite(minutes) && minutes >= 1 ? Math.round(minutes) : 1;
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, missedAfterMinutes: clean },
    }));
  }, []);

  const updateEmailJsConfig = useCallback((emailJs: EmailJsConfig) => {
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        emailJs: {
          serviceId: emailJs.serviceId.trim(),
          templateId: emailJs.templateId.trim(),
          publicKey: emailJs.publicKey.trim(),
        },
      },
    }));
  }, []);

  const updateWebhookUrl = useCallback((webhookUrl: string) => {
    const trimmed = webhookUrl.trim();
    setData((prev) => {
      if (prev.settings.webhookUrl === trimmed) return prev;
      return {
        ...prev,
        settings: { ...prev.settings, webhookUrl: trimmed },
      };
    });
  }, []);

  const updateUserWhatsApp = useCallback((phone: string) => {
    const cleaned = phone.replace(/[\s\-()]/g, '').trim();
    const safe = cleaned && isValidInternationalPhone(cleaned) ? cleaned : '';
    setData((prev) => {
      if (prev.settings.userWhatsApp === safe) return prev;
      return {
        ...prev,
        settings: { ...prev.settings, userWhatsApp: safe },
      };
    });
  }, []);

  const syncWebhookNow = useCallback(
    async (overrides?: {
      webhookUrl?: string;
      userWhatsApp?: string;
    }): Promise<{ ok: boolean; message: string }> => {
      if (debounceSyncTimerRef.current !== null) {
        window.clearTimeout(debounceSyncTimerRef.current);
        debounceSyncTimerRef.current = null;
      }

      const current = dataRef.current;
      const dict = tFor(current.settings.language);
      const targetUrl = (overrides?.webhookUrl ?? current.settings.webhookUrl).trim();
      const targetWhatsAppRaw = (overrides?.userWhatsApp ?? current.settings.userWhatsApp)
        .replace(/[\s\-()]/g, '')
        .trim();
      const targetWhatsApp =
        targetWhatsAppRaw && isValidInternationalPhone(targetWhatsAppRaw) ? targetWhatsAppRaw : '';

      if (!isValidWebhookUrl(targetUrl)) {
        const msg = dict.settingsModal.webhookNeedUrl;
        setWebhookSyncState((prev) => ({
          ...prev,
          syncing: false,
          feedback: { type: 'err', text: msg },
        }));
        return { ok: false, message: msg };
      }

      setWebhookSyncState((prev) => ({
        ...prev,
        syncing: true,
        feedback: null,
      }));

      const snapshot: AppDataState = {
        ...current,
        settings: {
          ...current.settings,
          webhookUrl: targetUrl,
          userWhatsApp: targetWhatsApp,
        },
      };

      const res = await syncScheduleToWebhook(targetUrl, snapshot);
      if (res.ok) {
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            webhookLastSyncedAt: res.syncedAt,
          },
        }));
        setWebhookSyncState((prev) => ({
          ...prev,
          syncing: false,
          lastSyncedAt: res.syncedAt,
          feedback: { type: 'ok', text: dict.settingsModal.syncSuccess },
        }));
        return { ok: true, message: dict.settingsModal.syncSuccess };
      }

      setWebhookSyncState((prev) => ({
        ...prev,
        syncing: false,
        feedback: { type: 'err', text: dict.settingsModal.syncError },
      }));
      if (res.error === 'NETWORK_ERROR') {
        enqueue(`webhook_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'webhook_sync', {
          webhookUrl: targetUrl,
        });
      }
      return { ok: false, message: dict.settingsModal.syncError };
    },
    []
  );

  const sendTestWhatsAppWebhook = useCallback(
    async (overrides?: {
      webhookUrl?: string;
      userWhatsApp?: string;
    }): Promise<{ ok: boolean; message: string }> => {
      const current = dataRef.current;
      const dict = tFor(current.settings.language);
      const targetUrl = (overrides?.webhookUrl ?? current.settings.webhookUrl).trim();
      const targetWhatsApp = (overrides?.userWhatsApp ?? current.settings.userWhatsApp)
        .replace(/[\s\-()]/g, '')
        .trim();

      if (!isValidWebhookUrl(targetUrl)) {
        const msg = dict.settingsModal.webhookNeedUrl;
        setWebhookSyncState((prev) => ({
          ...prev,
          testingWhatsApp: false,
          feedback: { type: 'err', text: msg },
        }));
        return { ok: false, message: msg };
      }

      if (!isValidInternationalPhone(targetWhatsApp)) {
        const msg = dict.settingsModal.testWhatsAppNeedPhone;
        setWebhookSyncState((prev) => ({
          ...prev,
          testingWhatsApp: false,
          feedback: { type: 'err', text: msg },
        }));
        return { ok: false, message: msg };
      }

      setWebhookSyncState((prev) => ({
        ...prev,
        testingWhatsApp: true,
        feedback: null,
      }));

      const res = await sendTestWhatsAppWebhookRequest({
        webhookUrl: targetUrl,
        whatsapp: targetWhatsApp,
        patientName: current.settings.name,
        language: current.settings.language,
      });

      if (res.ok) {
        setWebhookSyncState((prev) => ({
          ...prev,
          testingWhatsApp: false,
          feedback: { type: 'ok', text: dict.settingsModal.testWhatsAppSuccess },
        }));
        return { ok: true, message: dict.settingsModal.testWhatsAppSuccess };
      }

      setWebhookSyncState((prev) => ({
        ...prev,
        testingWhatsApp: false,
        feedback: { type: 'err', text: dict.settingsModal.testWhatsAppError },
      }));
      return { ok: false, message: dict.settingsModal.testWhatsAppError };
    },
    []
  );

  // Build deterministic fingerprint for complete schedule webhook sync
  const scheduleSyncPayload = useMemo(
    () => buildScheduleWebhookPayload(data),
    [
      data.medicines,
      data.appointments,
      data.familyContacts,
      data.settings.name,
      data.settings.language,
      data.settings.userWhatsApp,
    ]
  );

  const scheduleSyncFingerprint = useMemo(
    () =>
      JSON.stringify({
        url: data.settings.webhookUrl.trim(),
        payload: scheduleSyncPayload,
      }),
    [data.settings.webhookUrl, scheduleSyncPayload]
  );

  const initialSyncFingerprintRef = useRef<string>(scheduleSyncFingerprint);

  // Sync once automatically when the app starts (if a valid webhook URL is configured)
  useEffect(() => {
    if (isValidWebhookUrl(dataRef.current.settings.webhookUrl)) {
      void syncWebhookNow();
    }
  }, [syncWebhookNow]);

  // Debounced 1-second sync whenever medicines, appointments, family contacts, or webhook/WhatsApp settings change
  useEffect(() => {
    if (skipInitialDebounceRef.current) {
      skipInitialDebounceRef.current = false;
      if (scheduleSyncFingerprint === initialSyncFingerprintRef.current) {
        return;
      }
    }

    if (debounceSyncTimerRef.current !== null) {
      window.clearTimeout(debounceSyncTimerRef.current);
      debounceSyncTimerRef.current = null;
    }

    if (!isValidWebhookUrl(dataRef.current.settings.webhookUrl)) {
      return;
    }

    debounceSyncTimerRef.current = window.setTimeout(() => {
      debounceSyncTimerRef.current = null;
      void syncWebhookNow();
    }, 1000);

    return () => {
      if (debounceSyncTimerRef.current !== null) {
        window.clearTimeout(debounceSyncTimerRef.current);
        debounceSyncTimerRef.current = null;
      }
    };
  }, [scheduleSyncFingerprint, syncWebhookNow]);

  const requestNotifications = useCallback(async () => {
    unlockReminderAudio();
    const res = await requestBrowserNotificationPermission();
    setNotificationStatus(res);
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, notificationsAsked: true },
    }));
  }, []);

  const dismissNotificationPrompt = useCallback(() => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, notificationsAsked: true },
    }));
  }, []);

  const triggerTestReminderIn5Seconds = useCallback(
    (onFired?: () => void) => {
      unlockReminderAudio();
      if (testTimerRef.current !== null) {
        window.clearTimeout(testTimerRef.current);
      }
      const snapshotLang = dataRef.current.settings.language;
      testTimerRef.current = window.setTimeout(() => {
        const dict = tFor(snapshotLang);
        playGentleReminderBeep();
        triggerGentleVibration();
        void sendBrowserNotification(
          dict.notifications.testTitle,
          dict.notifications.testBody,
          `test-reminder-${Date.now()}`
        );
        onFired?.();
      }, 5000);
    },
    []
  );

  const appendAlertLogEntries = useCallback((entries: FamilyAlertLogEntry[]) => {
    if (entries.length === 0) return;
    setData((prev) => {
      const nextLog = { ...prev.sentFamilyAlerts };
      for (const e of entries) {
        nextLog[e.key] = e;
      }
      return { ...prev, sentFamilyAlerts: nextLog };
    });
  }, []);

  const sendTestFamilyEmail = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const current = dataRef.current;
    const dict = tFor(current.settings.language);
    if (!isEmailJsConfigured(current.settings.emailJs)) {
      return { ok: false, message: dict.settingsModal.testEmailNoConfig };
    }
    const targetContact = current.familyContacts.find((c) => isValidEmailAddress(c.email));
    if (!targetContact) {
      return { ok: false, message: dict.settingsModal.testEmailNoContact };
    }
    const patient = current.settings.name.trim() || dict.common.userFallback;
    const res = await sendEmailViaEmailJs(current.settings.emailJs, {
      to_email: targetContact.email,
      to_name: targetContact.name,
      patient_name: patient,
      message: `${dict.notifications.testTitle}: ${dict.notifications.testBody}`,
    });

    const nowIso = new Date().toISOString();
    appendAlertLogEntries([
      {
        key: `test_${Date.now()}_${targetContact.id}`,
        doseId: 'test',
        type: 'test',
        channel: 'email',
        contactName: targetContact.name,
        recipient: targetContact.email,
        medicineName: dict.family.alertTypes.test,
        scheduledTime: '',
        sentAt: nowIso,
        status: res.ok ? 'sent' : 'failed',
        error: res.ok ? undefined : res.error,
      },
    ]);

    if (res.ok) {
      return { ok: true, message: dict.settingsModal.testEmailSent };
    }
    return { ok: false, message: dict.settingsModal.testEmailError };
  }, [appendAlertLogEntries]);

  const sendTodaySummaryEmail = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const current = dataRef.current;
    const dict = tFor(current.settings.language);
    if (!isEmailJsConfigured(current.settings.emailJs)) {
      return { ok: false, message: dict.family.summaryEmailNoConfig };
    }

    const recipients = current.familyContacts.filter(
      (c) => c.notifySummary && isValidEmailAddress(c.email)
    );
    if (recipients.length === 0) {
      return { ok: false, message: dict.family.summaryEmailNoRecipient };
    }

    const evalRes = evaluateDoseSchedule(
      current.medicines,
      current.doseLogs,
      new Date(),
      current.settings.missedAfterMinutes
    );
    const takenDoses = evalRes.todayDoses.filter((d) => d.status === 'taken');
    const missedDoses = evalRes.todayDoses.filter((d) => d.status === 'missed');
    const patient = current.settings.name.trim() || dict.common.userFallback;
    const sep = dict.whatsapp.listSeparator;

    const takenList =
      takenDoses.length > 0
        ? takenDoses
            .map((d) => `${d.medicine.name} (${formatDisplayTime(d.scheduledTime, current.settings.language)})`)
            .join(sep)
        : dict.whatsapp.none;
    const missedList =
      missedDoses.length > 0
        ? missedDoses
            .map((d) => `${d.medicine.name} (${formatDisplayTime(d.scheduledTime, current.settings.language)})`)
            .join(sep)
        : dict.whatsapp.none;

    const summaryMsg = dict.whatsapp.summaryTemplate
      .replace('{name}', patient)
      .replace('{takenCount}', String(takenDoses.length))
      .replace('{takenList}', takenList)
      .replace('{missedCount}', String(missedDoses.length))
      .replace('{missedList}', missedList);

    let allOk = true;
    const logEntries: FamilyAlertLogEntry[] = [];
    for (const contact of recipients) {
      const templateParams = {
        to_email: contact.email,
        to_name: contact.name,
        patient_name: patient,
        message: summaryMsg,
      };
      const res = await sendEmailViaEmailJs(current.settings.emailJs, templateParams);
      const entryKey = `summary_email_${Date.now()}_${contact.id}`;
      if (!res.ok) {
        allOk = false;
        if (res.error === 'NETWORK_ERROR') {
          enqueue(`email_summary_${Date.now()}_${contact.id}`, 'emailjs_send', { templateParams });
        }
      } else {
        enqueueUsageIncrement(authUidRef.current, `fam_${entryKey}`, { familyAlertsSent: 1 });
      }
      logEntries.push({
        key: entryKey,
        doseId: `summary_${getLocalTodayStr()}`,
        type: 'daily_summary',
        channel: 'email',
        contactName: contact.name,
        recipient: contact.email,
        medicineName: dict.family.alertTypes.daily_summary,
        scheduledTime: '',
        sentAt: new Date().toISOString(),
        status: res.ok ? 'sent' : 'failed',
        error: res.ok ? undefined : res.error,
      });
    }
    appendAlertLogEntries(logEntries);

    if (allOk) {
      return { ok: true, message: dict.family.summaryEmailSent };
    }
    return { ok: false, message: dict.family.emailSendError };
  }, [appendAlertLogEntries]);

  const sendShareEmails = useCallback(
    async ({
      contacts,
      type,
      subjectLabel,
      message,
    }: {
      contacts: FamilyContact[];
      type: FamilyAlertType;
      subjectLabel: string;
      message: string;
    }): Promise<{ sentCount: number; failedCount: number }> => {
      const current = dataRef.current;
      const dict = tFor(current.settings.language);
      const patient = current.settings.name.trim() || dict.common.userFallback;
      let sentCount = 0;
      let failedCount = 0;
      const entries: FamilyAlertLogEntry[] = [];

      for (const contact of contacts) {
        if (!isValidEmailAddress(contact.email)) continue;
        const templateParams = {
          to_email: contact.email.trim(),
          to_name: contact.name,
          patient_name: patient,
          message,
        };
        const res = await sendEmailViaEmailJs(current.settings.emailJs, templateParams);
        if (res.ok) sentCount++;
        else {
          failedCount++;
          if (res.error === 'NETWORK_ERROR') {
            enqueue(
              `email_share_${type}_${Date.now()}_${contact.id}`,
              'emailjs_send',
              { templateParams }
            );
          }
        }

        const entryKey = `share_email_${type}_${Date.now()}_${contact.id}_${Math.random().toString(36).slice(2, 5)}`;
        entries.push({
          key: entryKey,
          doseId: `${type}_${getLocalTodayStr()}`,
          type,
          channel: 'email',
          contactName: contact.name,
          recipient: contact.email.trim(),
          medicineName: subjectLabel,
          scheduledTime: '',
          sentAt: new Date().toISOString(),
          status: res.ok ? 'sent' : 'failed',
          error: res.ok ? undefined : res.error,
        });

        if (res.ok) {
          enqueueUsageIncrement(authUidRef.current, `fam_${entryKey}`, { familyAlertsSent: 1 });
        }
      }

      appendAlertLogEntries(entries);
      return { sentCount, failedCount };
    },
    [appendAlertLogEntries]
  );

  const logWhatsAppShare = useCallback(
    ({
      contact,
      type,
      subjectLabel,
    }: {
      contact?: FamilyContact | null;
      type: FamilyAlertType;
      subjectLabel: string;
    }) => {
      const dict = tFor(dataRef.current.settings.language);
      const entryKey = `share_wa_${type}_${Date.now()}_${contact?.id ?? 'direct'}_${Math.random().toString(36).slice(2, 5)}`;
      appendAlertLogEntries([
        {
          key: entryKey,
          doseId: `${type}_${getLocalTodayStr()}`,
          type,
          channel: 'whatsapp',
          contactName: contact?.name || dict.family.alertTypes[type],
          recipient: contact?.phone || 'WhatsApp',
          medicineName: subjectLabel,
          scheduledTime: '',
          sentAt: new Date().toISOString(),
          status: 'sent',
        },
      ]);
      enqueueUsageIncrement(authUidRef.current, `fam_${entryKey}`, { familyAlertsSent: 1 });
    },
    [appendAlertLogEntries]
  );

  const addMedicines = useCallback((meds: Omit<Medicine, 'id' | 'createdAt' | 'paused'>[]) => {
    const nowIso = new Date().toISOString();
    const created: Medicine[] = meds.map((m, idx) => ({
      ...m,
      id: `med-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      paused: false,
      createdAt: nowIso,
    }));
    setData((prev) => ({
      ...prev,
      medicines: [...created, ...prev.medicines],
    }));
    if (created.length > 0) {
      enqueueUsageIncrement(authUidRef.current, `meds_${created[0].id}`, {
        medicinesAdded: created.length,
      });
    }
  }, []);

  const updateMedicine = useCallback((med: Medicine) => {
    setData((prev) => ({
      ...prev,
      medicines: prev.medicines.map((item) => (item.id === med.id ? med : item)),
    }));
  }, []);

  const togglePauseMedicine = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      medicines: prev.medicines.map((item) =>
        item.id === id ? { ...item, paused: !item.paused } : item
      ),
    }));
  }, []);

  const deleteMedicine = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      medicines: prev.medicines.filter((item) => item.id !== id),
      doseLogs: prev.doseLogs.filter((log) => log.medicineId !== id),
    }));
  }, []);

  const addAppointment = useCallback((appt: Omit<Appointment, 'id' | 'createdAt'>) => {
    const newAppt: Appointment = {
      ...appt,
      id: `appt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      remindedDayBefore: false,
      remindedTwoHoursBefore: false,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      appointments: [...prev.appointments, newAppt].sort((a, b) =>
        `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
      ),
    }));
  }, []);

  const deleteAppointment = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      appointments: prev.appointments.filter((a) => a.id !== id),
    }));
  }, []);

  const addFollowUp = useCallback((fu: Omit<LabFollowUp, 'id' | 'createdAt'>) => {
    const created: LabFollowUp = {
      ...fu,
      id: `fu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      remindedDayBefore: false,
      remindedTwoHoursBefore: false,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      followUps: [...prev.followUps, created].sort((a, b) =>
        `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
      ),
    }));
  }, []);

  const deleteFollowUp = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      followUps: prev.followUps.filter((f) => f.id !== id),
    }));
  }, []);

  const saveReport = useCallback((report: Omit<LabReportExplanation, 'id' | 'createdAt'>) => {
    const newRep: LabReportExplanation = {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: report.title,
      date: report.date,
      language: report.language,
      tests: report.tests,
      summary: report.summary,
      disclaimer: report.disclaimer,
      possibleConditions: report.possibleConditions,
      urgency: report.urgency,
      urgencyReason: report.urgencyReason,
      specialist: report.specialist,
      confirmatoryTests: report.confirmatoryTests,
      generalCare: report.generalCare,
      treatmentOverview: report.treatmentOverview,
      warningSigns: report.warningSigns,
      questionsForDoctor: report.questionsForDoctor,
      overallNote: report.overallNote,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      reports: [newRep, ...prev.reports],
    }));
  }, []);

  const deleteReport = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      reports: prev.reports.filter((r) => r.id !== id),
    }));
  }, []);

  const addFamilyContact = useCallback((contact: Omit<FamilyContact, 'id'>) => {
    setData((prev) => {
      if (prev.familyContacts.length >= 3) return prev;
      const created: FamilyContact = {
        ...contact,
        id: `fam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      return {
        ...prev,
        familyContacts: [...prev.familyContacts, created],
      };
    });
  }, []);

  const deleteFamilyContact = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      familyContacts: prev.familyContacts.filter((f) => f.id !== id),
    }));
  }, []);

  const loadDemoData = useCallback(() => {
    setData((prev) => {
      const demo = buildDemoData(prev.settings.language);
      const existingMedIds = new Set(prev.medicines.map((m) => m.id));
      const existingApptIds = new Set(prev.appointments.map((a) => a.id));
      const existingFollowIds = new Set(prev.followUps.map((f) => f.id));
      const existingRepIds = new Set(prev.reports.map((r) => r.id));
      const mergedLogs = new Map(prev.doseLogs.map((l) => [l.id, l]));
      for (const l of demo.doseLogs) {
        if (!mergedLogs.has(l.id)) mergedLogs.set(l.id, l);
      }

      const nextFamily =
        prev.familyContacts.length === 0 ? demo.familyContacts : prev.familyContacts;

      return {
        ...prev,
        medicines: [
          ...demo.medicines.filter((m) => !existingMedIds.has(m.id)),
          ...prev.medicines,
        ],
        doseLogs: Array.from(mergedLogs.values()),
        appointments: [
          ...demo.appointments.filter((a) => !existingApptIds.has(a.id)),
          ...prev.appointments,
        ],
        followUps: [
          ...demo.followUps.filter((f) => !existingFollowIds.has(f.id)),
          ...prev.followUps,
        ],
        reports: [
          ...demo.reports.filter((r) => !existingRepIds.has(r.id)),
          ...prev.reports,
        ],
        familyContacts: nextFamily.slice(0, 3),
      };
    });
  }, []);

  const exportJsonData = useCallback(() => {
    try {
      const jsonStr = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sehat-reminder-backup-${getLocalTodayStr()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setStorageError(t.common.errorGeneric);
    }
  }, [data, t.common.errorGeneric]);

  const importJsonData = useCallback((jsonText: string): boolean => {
    const validated = validateImportedJson(jsonText);
    if (!validated) return false;
    firedAlertsRef.current = { ...validated.firedAlerts };
    setWebhookSyncState({
      syncing: false,
      testingWhatsApp: false,
      lastSyncedAt: validated.settings.webhookLastSyncedAt ?? null,
      feedback: null,
    });
    setData(validated);
    return true;
  }, []);

  const deleteAllData = useCallback(() => {
    voiceManager.stop();
    const res = clearAppData();
    if (!res.ok) {
      setStorageError(t.common.storageError);
    }
    firedAlertsRef.current = {};
    inFlightFamilyKeysRef.current.clear();
    if (debounceSyncTimerRef.current !== null) {
      window.clearTimeout(debounceSyncTimerRef.current);
      debounceSyncTimerRef.current = null;
    }
    if (voiceReminderTimerRef.current !== null) {
      window.clearTimeout(voiceReminderTimerRef.current);
      voiceReminderTimerRef.current = null;
    }
    setActiveDoseAlert(null);
    setAwayMissedItems([]);
    setAppointmentBanners([]);
    setFamilyAlertNotice(null);
    setWebhookSyncState({
      syncing: false,
      testingWhatsApp: false,
      lastSyncedAt: null,
      feedback: null,
    });
    const fresh = getDefaultState();
    setData({
      ...fresh,
      settings: {
        ...fresh.settings,
        language: lang,
        privacyAccepted: true,
      },
    });
  }, [lang, t.common.storageError]);

  const dismissAppointmentBanner = useCallback((id: string) => {
    setAppointmentBanners((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const dismissAwaySummary = useCallback(() => setAwayMissedItems([]), []);
  const dismissStorageError = useCallback(() => setStorageError(null), []);
  const dismissFamilyAlertNotice = useCallback(() => setFamilyAlertNotice(null), []);

  const openSettings = useCallback(() => setShowSettings(true), []);
  const closeSettings = useCallback(() => setShowSettings(false), []);
  const openPrivacyModal = useCallback(() => setShowPrivacyModal(true), []);
  const closePrivacyModal = useCallback(() => setShowPrivacyModal(false), []);
  const dismissAuthNotice = useCallback(() => setAuthNotice(null), []);

  const syncUserNameToCloud = useCallback((name: string) => {
    const trimmed = name.trim();
    if (trimmed) {
      enqueueUserMetaUpdate(authUidRef.current, { name: trimmed });
    }
  }, []);

  const recordReportAnalyzed = useCallback((eventKey: string) => {
    enqueueUsageIncrement(authUidRef.current, `rep_${eventKey}`, { reportsAnalyzed: 1 });
  }, []);

  const signInWithEmailAction = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; message: string }> => {
      const currentLang = dataRef.current.settings.language;
      const dict = tFor(currentLang);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { ok: false, message: dict.auth.errOfflineAuth };
      }
      try {
        setAuthNotice(null);
        explicitSignOutRef.current = false;
        await signInWithEmail(email, password);
        return { ok: true, message: '' };
      } catch (err) {
        return { ok: false, message: mapAuthErrorMessage(err, currentLang) };
      }
    },
    []
  );

  const signUpWithEmailAction = useCallback(
    async (params: {
      name: string;
      email: string;
      password: string;
    }): Promise<{ ok: boolean; message: string }> => {
      const currentLang = dataRef.current.settings.language;
      const dict = tFor(currentLang);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { ok: false, message: dict.auth.errOfflineAuth };
      }
      try {
        setAuthNotice(null);
        explicitSignOutRef.current = false;
        await signUpWithEmail(params);
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            name: prev.settings.name || params.name.trim(),
          },
        }));
        return { ok: true, message: '' };
      } catch (err) {
        return { ok: false, message: mapAuthErrorMessage(err, currentLang) };
      }
    },
    []
  );

  const signInWithGoogleAction = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const currentLang = dataRef.current.settings.language;
    const dict = tFor(currentLang);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, message: dict.auth.errOfflineAuth };
    }
    try {
      setAuthNotice(null);
      explicitSignOutRef.current = false;
      await signInWithGoogle();
      return { ok: true, message: '' };
    } catch (err) {
      return { ok: false, message: mapAuthErrorMessage(err, currentLang) };
    }
  }, []);

  const sendPasswordResetAction = useCallback(
    async (email: string): Promise<{ ok: boolean; message: string }> => {
      const currentLang = dataRef.current.settings.language;
      const dict = tFor(currentLang);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { ok: false, message: dict.auth.errOfflineAuth };
      }
      try {
        await sendPasswordReset(email);
        return { ok: true, message: dict.auth.resetSentMsg };
      } catch (err) {
        return { ok: false, message: mapAuthErrorMessage(err, currentLang) };
      }
    },
    []
  );

  const resendVerificationAction = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const currentLang = dataRef.current.settings.language;
    const dict = tFor(currentLang);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, message: dict.auth.errOfflineAuth };
    }
    try {
      await resendVerificationEmail();
      return { ok: true, message: dict.auth.resendSentMsg };
    } catch (err) {
      return { ok: false, message: mapAuthErrorMessage(err, currentLang) };
    }
  }, []);

  const checkEmailVerifiedAction = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const currentLang = dataRef.current.settings.language;
    const dict = tFor(currentLang);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, message: dict.auth.errOfflineAuth };
    }
    try {
      const refreshed = await reloadCurrentUser();
      if (!refreshed) {
        return { ok: false, message: dict.auth.notVerifiedYetErr };
      }
      if (!refreshed.emailVerified) {
        return { ok: false, message: dict.auth.notVerifiedYetErr };
      }
      await reconcileAuthenticatedUser(refreshed);
      return { ok: true, message: '' };
    } catch (err) {
      return { ok: false, message: mapAuthErrorMessage(err, currentLang) };
    }
  }, [reconcileAuthenticatedUser]);

  const confirmGoogleConsentAction = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const currentLang = dataRef.current.settings.language;
    const dict = tFor(currentLang);
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, message: dict.common.errorGeneric };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, message: dict.auth.errOfflineAuth };
    }
    try {
      const email = (user.email || '').trim();
      const displayName = (user.displayName || dataRef.current.settings.name || '').trim();
      await createOwnUserProfile({
        uid: user.uid,
        name: displayName || email.split('@')[0] || 'Patient',
        email,
        language: currentLang,
      });
      clearPendingConsentFlag();
      loginRecordedForUidRef.current = user.uid;
      saveCachedAuthProfile({
        uid: user.uid,
        name: displayName || email.split('@')[0] || 'Patient',
        email,
        emailVerified: true,
        consentAccepted: true,
        blocked: false,
        cachedAt: new Date().toISOString(),
      });
      setData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          privacyAccepted: true,
          name: prev.settings.name || displayName,
        },
      }));
      setAuthStatus('authenticated');
      enqueueDailyActiveSync(user.uid);
      return { ok: true, message: '' };
    } catch (err) {
      return { ok: false, message: mapAuthErrorMessage(err, currentLang) };
    }
  }, []);

  const signOutAction = useCallback(async () => {
    explicitSignOutRef.current = true;
    loginRecordedForUidRef.current = null;
    setShowSettings(false);
    setAuthNotice(null);
    await signOutUser().catch(() => {});
    setAuthUid(null);
    setAuthUserEmail(null);
    setAuthUserName(null);
    setAuthEmailVerified(false);
    setAuthProviderIds([]);
    setIsOfflineSession(false);
    setAuthStatus('signed_out');
  }, []);

  const deleteAccountAction = useCallback(
    async (
      reauthPassword?: string
    ): Promise<{ ok: boolean; requiresReauth?: boolean; message: string }> => {
      const currentLang = dataRef.current.settings.language;
      const dict = tFor(currentLang);
      const res = await deleteCurrentUserAccount(reauthPassword);
      if (res.ok) {
        explicitSignOutRef.current = true;
        loginRecordedForUidRef.current = null;
        setShowSettings(false);
        setAuthUid(null);
        setAuthUserEmail(null);
        setAuthUserName(null);
        setAuthEmailVerified(false);
        setAuthProviderIds([]);
        setIsOfflineSession(false);
        setAuthStatus('signed_out');
        return { ok: true, message: '' };
      }
      if (res.requiresReauth) {
        return { ok: false, requiresReauth: true, message: dict.account.reauthDesc };
      }
      return {
        ok: false,
        message: res.error ? mapAuthErrorMessage(res.error, currentLang) : dict.account.deleteAccountErr,
      };
    },
    []
  );

  const reauthGoogleDeleteAction = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const currentLang = dataRef.current.settings.language;
    const dict = tFor(currentLang);
    const res = await reauthenticateGoogleForDeletion();
    if (res.ok) {
      explicitSignOutRef.current = true;
      loginRecordedForUidRef.current = null;
      setShowSettings(false);
      setAuthUid(null);
      setAuthUserEmail(null);
      setAuthUserName(null);
      setAuthEmailVerified(false);
      setAuthProviderIds([]);
      setIsOfflineSession(false);
      setAuthStatus('signed_out');
      return { ok: true, message: '' };
    }
    return {
      ok: false,
      message: res.error ? mapAuthErrorMessage(res.error, currentLang) : dict.account.deleteAccountErr,
    };
  }, []);

  const isAdmin = isVerifiedAdminIdentity({
    email: authUserEmail,
    emailVerified: authEmailVerified,
  });

  const value: AppContextValue = {
    data,
    lang,
    t,
    activeTab,
    setActiveTab,
    showSettings,
    openSettings,
    closeSettings,
    storageError,
    dismissStorageError,
    familyAlertNotice,
    dismissFamilyAlertNotice,
    todayDoses: scheduleEvaluation.todayDoses,
    activeDoseAlert,
    awayMissedItems,
    dismissAwaySummary,
    appointmentBanners,
    dismissAppointmentBanner,
    adherence7Days,
    notificationStatus,
    requestNotifications,
    dismissNotificationPrompt,
    triggerTestReminderIn5Seconds,
    setLanguage,
    acceptPrivacy,
    updateUserName,
    updateMissedAfterMinutes,
    updateEmailJsConfig,
    updateWebhookUrl,
    updateUserWhatsApp,
    webhookSyncState,
    syncWebhookNow,
    sendTestWhatsAppWebhook,
    sendTestFamilyEmail,
    sendTodaySummaryEmail,
    sendShareEmails,
    logWhatsAppShare,
    addMedicines,
    updateMedicine,
    togglePauseMedicine,
    deleteMedicine,
    markDoseTaken,
    snoozeDose10Min,
    skipDose,
    addAppointment,
    deleteAppointment,
    addFollowUp,
    deleteFollowUp,
    saveReport,
    deleteReport,
    addFamilyContact,
    deleteFamilyContact,
    loadDemoData,
    exportJsonData,
    importJsonData,
    deleteAllData,
    voiceState,
    voiceLanguage,
    speakRemindersAloud,
    updateVoiceLanguage,
    updateSpeakRemindersAloud,
    playSpeech,
    pauseSpeech,
    resumeSpeech,
    stopSpeech,
    setVoiceSpeed,
    authStatus,
    authUid,
    authUserEmail,
    authUserName,
    authEmailVerified,
    isAdmin,
    isOfflineSession,
    authProviderIds,
    authNotice,
    dismissAuthNotice,
    showPrivacyModal,
    openPrivacyModal,
    closePrivacyModal,
    signInWithEmailAction,
    signUpWithEmailAction,
    signInWithGoogleAction,
    sendPasswordResetAction,
    resendVerificationAction,
    checkEmailVerifiedAction,
    confirmGoogleConsentAction,
    signOutAction,
    deleteAccountAction,
    reauthGoogleDeleteAction,
    syncUserNameToCloud,
    recordReportAnalyzed,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
