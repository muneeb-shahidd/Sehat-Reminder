import { tFor } from '../i18n/translations';
import type {
  AppDataState,
  Appointment,
  DoseLog,
  FamilyAlertLogEntry,
  FamilyContact,
  FoodTiming,
  LabFollowUp,
  LabReportExplanation,
  LabTestItem,
  Language,
  Medicine,
  PossibleCondition,
  ReportUrgency,
  UserSettings,
} from '../types';
import { addDaysLocal, getLocalTodayStr } from '../utils/dateUtils';

const LEGACY_STORAGE_KEY = 'sehat_reminder_state_v1';

export const STORAGE_KEYS = {
  medicines: 'sehat_v2_medicines',
  doseLogs: 'sehat_v2_dose_logs',
  appointments: 'sehat_v2_appointments',
  followUps: 'sehat_v2_followups',
  reports: 'sehat_v2_reports',
  familyContacts: 'sehat_v2_family_contacts',
  settings: 'sehat_v2_settings',
  language: 'sehat_v2_language',
  firedAlerts: 'sehat_v2_fired_alerts',
  sentFamilyAlerts: 'sehat_v2_sent_family_alerts',
} as const;

export function getDefaultSettings(language: Language = 'en'): UserSettings {
  return {
    name: '',
    language,
    privacyAccepted: false,
    notificationsAsked: false,
    defaultLangV2: true,
    missedAfterMinutes: 30,
    emailJs: {
      serviceId: '',
      templateId: '',
      publicKey: '',
    },
    webhookUrl: '',
    userWhatsApp: '',
    webhookLastSyncedAt: undefined,
    speakRemindersAloud: true,
    voiceLanguage: language,
  };
}

export function getDefaultState(): AppDataState {
  return {
    settings: getDefaultSettings('en'),
    medicines: [],
    doseLogs: [],
    appointments: [],
    followUps: [],
    reports: [],
    familyContacts: [],
    firedAlerts: {},
    sentFamilyAlerts: {},
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isValidDateStr(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isValidTimeStr(val: unknown): val is string {
  return typeof val === 'string' && /^\d{2}:\d{2}$/.test(val);
}

function sanitizeMedicine(raw: unknown): Medicine | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  if (typeof raw.dose !== 'string' || !raw.dose.trim()) return null;
  if (!isValidDateStr(raw.startDate)) return null;

  const times = Array.isArray(raw.times) ? raw.times.filter(isValidTimeStr) : [];
  if (times.length === 0) return null;

  const durationDays =
    typeof raw.durationDays === 'number' && Number.isFinite(raw.durationDays) && raw.durationDays >= 1
      ? Math.round(raw.durationDays)
      : 7;

  const foodTiming: FoodTiming =
    raw.foodTiming === 'before' || raw.foodTiming === 'with' ? raw.foodTiming : 'after';

  return {
    id: raw.id,
    name: raw.name.trim(),
    dose: raw.dose.trim(),
    timesPerDay:
      typeof raw.timesPerDay === 'number' && raw.timesPerDay >= 1
        ? Math.round(raw.timesPerDay)
        : times.length,
    times,
    startDate: raw.startDate,
    durationDays,
    foodTiming,
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : undefined,
    paused: Boolean(raw.paused),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function sanitizeDoseLog(raw: unknown): DoseLog | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.medicineId !== 'string' ||
    !isValidDateStr(raw.date) ||
    !isValidTimeStr(raw.scheduledTime)
  ) {
    return null;
  }
  const st = raw.status;
  if (st !== 'taken' && st !== 'missed' && st !== 'skipped' && st !== 'snoozed') {
    return null;
  }
  return {
    id: raw.id,
    medicineId: raw.medicineId,
    date: raw.date,
    scheduledTime: raw.scheduledTime,
    status: st,
    snoozedUntil:
      typeof raw.snoozedUntil === 'number' && Number.isFinite(raw.snoozedUntil)
        ? raw.snoozedUntil
        : undefined,
    actedAt: typeof raw.actedAt === 'string' ? raw.actedAt : undefined,
  };
}

function sanitizeAppointment(raw: unknown): Appointment | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.doctorName !== 'string' ||
    !raw.doctorName.trim() ||
    !isValidDateStr(raw.date) ||
    !isValidTimeStr(raw.time)
  ) {
    return null;
  }
  return {
    id: raw.id,
    doctorName: raw.doctorName.trim(),
    date: raw.date,
    time: raw.time,
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : undefined,
    remindedDayBefore: Boolean(raw.remindedDayBefore),
    remindedTwoHoursBefore: Boolean(raw.remindedTwoHoursBefore),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function sanitizeFollowUp(raw: unknown): LabFollowUp | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.title !== 'string' ||
    !raw.title.trim() ||
    !isValidDateStr(raw.date) ||
    !isValidTimeStr(raw.time)
  ) {
    return null;
  }
  return {
    id: raw.id,
    reportId: typeof raw.reportId === 'string' ? raw.reportId : undefined,
    title: raw.title.trim(),
    date: raw.date,
    time: raw.time,
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : undefined,
    remindedDayBefore: Boolean(raw.remindedDayBefore),
    remindedTwoHoursBefore: Boolean(raw.remindedTwoHoursBefore),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function sanitizeStringList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((s) => s.length > 0);
  return list;
}

function sanitizePossibleConditions(raw: unknown): PossibleCondition[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: PossibleCondition[] = [];
  for (const entry of raw) {
    if (!isPlainObject(entry)) continue;
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    const explanation = typeof entry.explanation === 'string' ? entry.explanation.trim() : '';
    if (!name || !explanation) continue;
    const lkRaw = String(entry.likelihood || '').toLowerCase().trim();
    const likelihood: PossibleCondition['likelihood'] =
      lkRaw === 'high' ? 'high' : lkRaw === 'medium' ? 'medium' : 'low';
    const basedOn = String(entry.basedOn ?? entry.based_on ?? '').trim();
    items.push({ name, likelihood, basedOn, explanation });
    if (items.length >= 4) break;
  }
  return items;
}

function sanitizeUrgency(raw: unknown): ReportUrgency | undefined {
  if (typeof raw !== 'string') return undefined;
  const low = raw.toLowerCase().trim();
  if (low === 'urgent') return 'urgent';
  if (low === 'soon' || low.includes('soon')) return 'soon';
  if (low === 'routine') return 'routine';
  return undefined;
}

function sanitizeReport(raw: unknown): LabReportExplanation | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || typeof raw.summary !== 'string') return null;

  const tests: LabTestItem[] = Array.isArray(raw.tests)
    ? raw.tests
        .filter(isPlainObject)
        .map((t) => {
          const st = String(t.status || '').toLowerCase();
          const status: LabTestItem['status'] =
            st === 'low' ? 'low' : st === 'high' ? 'high' : st === 'normal' ? 'normal' : 'unknown';
          return {
            name: String(t.name || 'Test'),
            value: String(t.value || ''),
            unit: String(t.unit || ''),
            normalRange: String(t.normalRange ?? t.normal_range ?? ''),
            status,
          };
        })
    : [];

  const possibleConditions = sanitizePossibleConditions(
    raw.possibleConditions ?? raw.possible_conditions
  );
  const urgency = sanitizeUrgency(raw.urgency);
  const urgencyReasonRaw = raw.urgencyReason ?? raw.urgency_reason;
  const specialistRaw = raw.specialist;
  const overallNoteRaw = raw.overallNote ?? raw.overall_note;

  // Explicitly keep text-only fields (never store any uploaded image/PDF base64)
  return {
    id: raw.id,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Lab Report',
    date: isValidDateStr(raw.date) ? raw.date : getLocalTodayStr(),
    language: raw.language === 'ur' ? 'ur' : 'en',
    tests,
    summary: raw.summary,
    disclaimer:
      typeof raw.disclaimer === 'string' && raw.disclaimer.trim()
        ? raw.disclaimer
        : tFor(raw.language === 'ur' ? 'ur' : 'en').reports.disclaimer,
    possibleConditions,
    urgency,
    urgencyReason: typeof urgencyReasonRaw === 'string' && urgencyReasonRaw.trim() ? urgencyReasonRaw.trim() : undefined,
    specialist: typeof specialistRaw === 'string' && specialistRaw.trim() ? specialistRaw.trim() : undefined,
    confirmatoryTests: sanitizeStringList(raw.confirmatoryTests ?? raw.confirmatory_tests),
    generalCare: sanitizeStringList(raw.generalCare ?? raw.general_care),
    treatmentOverview: sanitizeStringList(raw.treatmentOverview ?? raw.treatment_overview),
    warningSigns: sanitizeStringList(raw.warningSigns ?? raw.warning_signs),
    questionsForDoctor: sanitizeStringList(raw.questionsForDoctor ?? raw.questions_for_doctor),
    overallNote: typeof overallNoteRaw === 'string' && overallNoteRaw.trim() ? overallNoteRaw.trim() : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export function normalizeInternationalPhone(rawPhone: string): string {
  const cleaned = rawPhone.replace(/[\s\-()]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return `+${cleaned.slice(1).replace(/\D/g, '')}`;
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.startsWith('00') && digits.length > 4) {
    return `+${digits.slice(2)}`;
  }
  if (digits.startsWith('03') && digits.length === 11) {
    return `+92${digits.slice(1)}`;
  }
  if (digits.startsWith('92') && digits.length >= 11) {
    return `+${digits}`;
  }
  return `+${digits}`;
}

export function isValidInternationalPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]/g, '').trim();
  return /^\+[1-9]\d{8,14}$/.test(cleaned);
}

export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function sanitizeFamilyContact(raw: unknown): FamilyContact | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !raw.name.trim()) return null;

  const rawPhone = typeof raw.phone === 'string' ? raw.phone : '';
  const phone = rawPhone.trim() ? normalizeInternationalPhone(rawPhone) : '';
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';

  if (!phone && !email) return null;

  return {
    id: raw.id,
    name: raw.name.trim(),
    email,
    phone,
    notifyMissedEmail: raw.notifyMissedEmail !== false,
    notifyMissedWhatsApp: raw.notifyMissedWhatsApp !== false,
    notifySummary: raw.notifySummary !== false,
  };
}

function sanitizeSettings(raw: unknown, langOverride?: unknown): UserSettings {
  const obj = isPlainObject(raw) ? raw : {};
  const langCandidate =
    langOverride === 'ur' || langOverride === 'en'
      ? langOverride
      : obj.defaultLangV2
      ? obj.language === 'ur'
        ? 'ur'
        : 'en'
      : 'en';

  const rawEmailJs = isPlainObject(obj.emailJs) ? obj.emailJs : {};

  const rawMissed = Number(obj.missedAfterMinutes);
  const missedAfterMinutes =
    Number.isFinite(rawMissed) && rawMissed >= 1 ? Math.round(rawMissed) : 30;

  return {
    name: typeof obj.name === 'string' ? obj.name : '',
    language: langCandidate,
    privacyAccepted: Boolean(obj.privacyAccepted),
    notificationsAsked: Boolean(obj.notificationsAsked),
    defaultLangV2: true,
    missedAfterMinutes,
    emailJs: {
      serviceId: typeof rawEmailJs.serviceId === 'string' ? rawEmailJs.serviceId.trim() : '',
      templateId: typeof rawEmailJs.templateId === 'string' ? rawEmailJs.templateId.trim() : '',
      publicKey: typeof rawEmailJs.publicKey === 'string' ? rawEmailJs.publicKey.trim() : '',
    },
    webhookUrl: typeof obj.webhookUrl === 'string' ? obj.webhookUrl.trim() : '',
    userWhatsApp: (() => {
      if (typeof obj.userWhatsApp !== 'string') return '';
      const cleaned = obj.userWhatsApp.replace(/[\s\-()]/g, '').trim();
      return isValidInternationalPhone(cleaned) ? cleaned : '';
    })(),
    webhookLastSyncedAt:
      typeof obj.webhookLastSyncedAt === 'string' &&
      !Number.isNaN(Date.parse(obj.webhookLastSyncedAt))
        ? obj.webhookLastSyncedAt
        : undefined,
    speakRemindersAloud: obj.speakRemindersAloud !== false,
    voiceLanguage:
      obj.voiceLanguage === 'ur' || obj.voiceLanguage === 'en'
        ? obj.voiceLanguage
        : langCandidate,
  };
}

function sanitizeFiredAlerts(raw: unknown): Record<string, string> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && typeof v === 'string') {
      result[k] = v;
    }
  }
  return result;
}

function sanitizeSentFamilyAlerts(raw: unknown): Record<string, FamilyAlertLogEntry> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, FamilyAlertLogEntry> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isPlainObject(v)) continue;
    if (
      typeof v.key === 'string' &&
      typeof v.doseId === 'string' &&
      (v.channel === 'email' || v.channel === 'whatsapp' || v.channel === 'webhook') &&
      typeof v.recipient === 'string' &&
      typeof v.sentAt === 'string'
    ) {
      const validType =
        v.type === 'missed_dose' ||
        v.type === 'daily_summary' ||
        v.type === 'lab_report' ||
        v.type === 'medicine_list' ||
        v.type === 'test'
          ? v.type
          : 'missed_dose';
      result[k] = {
        key: v.key,
        doseId: v.doseId,
        type: validType,
        channel: v.channel,
        contactName: typeof v.contactName === 'string' && v.contactName.trim() ? v.contactName : v.recipient,
        recipient: v.recipient,
        medicineName: typeof v.medicineName === 'string' ? v.medicineName : '',
        scheduledTime: typeof v.scheduledTime === 'string' ? v.scheduledTime : '',
        sentAt: v.sentAt,
        status: v.status === 'failed' ? 'failed' : 'sent',
        error: typeof v.error === 'string' ? v.error : undefined,
      };
    }
  }
  return result;
}

function readJsonSlice(key: string): { present: boolean; value: unknown; corrupted: boolean } {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { present: false, value: null, corrupted: false };
    return { present: true, value: JSON.parse(raw), corrupted: false };
  } catch {
    return { present: true, value: null, corrupted: true };
  }
}

export function loadAppData(): { data: AppDataState; error: string | null } {
  try {
    const hasAnyV2 = Object.values(STORAGE_KEYS).some(
      (k) => window.localStorage.getItem(k) !== null
    );

    if (!hasAnyV2) {
      const legacy = readJsonSlice(LEGACY_STORAGE_KEY);
      if (legacy.present && !legacy.corrupted && isPlainObject(legacy.value)) {
        const legacyObj = legacy.value;
        const migrated: AppDataState = {
          settings: sanitizeSettings(legacyObj.settings),
          medicines: Array.isArray(legacyObj.medicines)
            ? legacyObj.medicines.map(sanitizeMedicine).filter((x): x is Medicine => x !== null)
            : [],
          doseLogs: Array.isArray(legacyObj.doseLogs)
            ? legacyObj.doseLogs.map(sanitizeDoseLog).filter((x): x is DoseLog => x !== null)
            : [],
          appointments: Array.isArray(legacyObj.appointments)
            ? legacyObj.appointments.map(sanitizeAppointment).filter((x): x is Appointment => x !== null)
            : [],
          followUps: [],
          reports: Array.isArray(legacyObj.reports)
            ? legacyObj.reports.map(sanitizeReport).filter((x): x is LabReportExplanation => x !== null)
            : [],
          familyContacts: Array.isArray(legacyObj.familyContacts)
            ? legacyObj.familyContacts
                .map(sanitizeFamilyContact)
                .filter((x): x is FamilyContact => x !== null)
                .slice(0, 3)
            : [],
          firedAlerts: {},
          sentFamilyAlerts: {},
        };
        saveAppData(migrated);
        return { data: migrated, error: null };
      }
      if (legacy.corrupted) {
        return { data: getDefaultState(), error: tFor('en').common.readStorageError };
      }
      return { data: getDefaultState(), error: null };
    }

    const medsSlice = readJsonSlice(STORAGE_KEYS.medicines);
    const logsSlice = readJsonSlice(STORAGE_KEYS.doseLogs);
    const apptsSlice = readJsonSlice(STORAGE_KEYS.appointments);
    const followSlice = readJsonSlice(STORAGE_KEYS.followUps);
    const reportsSlice = readJsonSlice(STORAGE_KEYS.reports);
    const familySlice = readJsonSlice(STORAGE_KEYS.familyContacts);
    const settingsSlice = readJsonSlice(STORAGE_KEYS.settings);
    const langSlice = readJsonSlice(STORAGE_KEYS.language);
    const firedSlice = readJsonSlice(STORAGE_KEYS.firedAlerts);
    const sentSlice = readJsonSlice(STORAGE_KEYS.sentFamilyAlerts);

    const anyCorrupted = [
      medsSlice,
      logsSlice,
      apptsSlice,
      followSlice,
      reportsSlice,
      familySlice,
      settingsSlice,
      langSlice,
      firedSlice,
      sentSlice,
    ].some((s) => s.corrupted);

    const data: AppDataState = {
      settings: sanitizeSettings(settingsSlice.value, langSlice.value),
      medicines: Array.isArray(medsSlice.value)
        ? medsSlice.value.map(sanitizeMedicine).filter((x): x is Medicine => x !== null)
        : [],
      doseLogs: Array.isArray(logsSlice.value)
        ? logsSlice.value.map(sanitizeDoseLog).filter((x): x is DoseLog => x !== null)
        : [],
      appointments: Array.isArray(apptsSlice.value)
        ? apptsSlice.value.map(sanitizeAppointment).filter((x): x is Appointment => x !== null)
        : [],
      followUps: Array.isArray(followSlice.value)
        ? followSlice.value.map(sanitizeFollowUp).filter((x): x is LabFollowUp => x !== null)
        : [],
      reports: Array.isArray(reportsSlice.value)
        ? reportsSlice.value.map(sanitizeReport).filter((x): x is LabReportExplanation => x !== null)
        : [],
      familyContacts: Array.isArray(familySlice.value)
        ? familySlice.value
            .map(sanitizeFamilyContact)
            .filter((x): x is FamilyContact => x !== null)
            .slice(0, 3)
        : [],
      firedAlerts: sanitizeFiredAlerts(firedSlice.value),
      sentFamilyAlerts: sanitizeSentFamilyAlerts(sentSlice.value),
    };

    return {
      data,
      error: anyCorrupted ? tFor(data.settings.language).common.readStorageError : null,
    };
  } catch {
    return {
      data: getDefaultState(),
      error: tFor('en').common.readStorageError,
    };
  }
}

export function saveAppData(data: AppDataState): { ok: boolean; error: string | null } {
  try {
    // Strip any non-text fields defensively before saving reports
    const textOnlyReports = data.reports.map((r) => ({
      id: r.id,
      title: r.title,
      date: r.date,
      language: r.language,
      tests: r.tests,
      summary: r.summary,
      disclaimer: r.disclaimer,
      possibleConditions: r.possibleConditions,
      urgency: r.urgency,
      urgencyReason: r.urgencyReason,
      specialist: r.specialist,
      confirmatoryTests: r.confirmatoryTests,
      generalCare: r.generalCare,
      treatmentOverview: r.treatmentOverview,
      warningSigns: r.warningSigns,
      questionsForDoctor: r.questionsForDoctor,
      overallNote: r.overallNote,
      createdAt: r.createdAt,
    }));

    window.localStorage.setItem(STORAGE_KEYS.medicines, JSON.stringify(data.medicines));
    window.localStorage.setItem(STORAGE_KEYS.doseLogs, JSON.stringify(data.doseLogs));
    window.localStorage.setItem(STORAGE_KEYS.appointments, JSON.stringify(data.appointments));
    window.localStorage.setItem(STORAGE_KEYS.followUps, JSON.stringify(data.followUps));
    window.localStorage.setItem(STORAGE_KEYS.reports, JSON.stringify(textOnlyReports));
    window.localStorage.setItem(
      STORAGE_KEYS.familyContacts,
      JSON.stringify(data.familyContacts.slice(0, 3))
    );
    window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(data.settings));
    window.localStorage.setItem(STORAGE_KEYS.language, JSON.stringify(data.settings.language));
    window.localStorage.setItem(STORAGE_KEYS.firedAlerts, JSON.stringify(data.firedAlerts));
    window.localStorage.setItem(
      STORAGE_KEYS.sentFamilyAlerts,
      JSON.stringify(data.sentFamilyAlerts)
    );
    return { ok: true, error: null };
  } catch {
    return {
      ok: false,
      error: tFor(data.settings.language).common.storageError,
    };
  }
}

export function clearAppData(): { ok: boolean; error: string | null } {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    for (const key of Object.values(STORAGE_KEYS)) {
      window.localStorage.removeItem(key);
    }
    return { ok: true, error: null };
  } catch {
    return {
      ok: false,
      error: tFor('en').common.clearStorageError,
    };
  }
}

export function validateImportedJson(rawJson: string): AppDataState | null {
  try {
    const parsed = JSON.parse(rawJson);
    if (!isPlainObject(parsed)) return null;
    if (!Array.isArray(parsed.medicines) || !Array.isArray(parsed.doseLogs)) return null;

    return {
      settings: sanitizeSettings(parsed.settings),
      medicines: parsed.medicines.map(sanitizeMedicine).filter((x): x is Medicine => x !== null),
      doseLogs: parsed.doseLogs.map(sanitizeDoseLog).filter((x): x is DoseLog => x !== null),
      appointments: Array.isArray(parsed.appointments)
        ? parsed.appointments.map(sanitizeAppointment).filter((x): x is Appointment => x !== null)
        : [],
      followUps: Array.isArray(parsed.followUps)
        ? parsed.followUps.map(sanitizeFollowUp).filter((x): x is LabFollowUp => x !== null)
        : [],
      reports: Array.isArray(parsed.reports)
        ? parsed.reports.map(sanitizeReport).filter((x): x is LabReportExplanation => x !== null)
        : [],
      familyContacts: Array.isArray(parsed.familyContacts)
        ? parsed.familyContacts
            .map(sanitizeFamilyContact)
            .filter((x): x is FamilyContact => x !== null)
            .slice(0, 3)
        : [],
      firedAlerts: sanitizeFiredAlerts(parsed.firedAlerts),
      sentFamilyAlerts: sanitizeSentFamilyAlerts(parsed.sentFamilyAlerts),
    };
  } catch {
    return null;
  }
}

export function buildDemoData(language: Language): {
  medicines: Medicine[];
  doseLogs: DoseLog[];
  appointments: Appointment[];
  followUps: LabFollowUp[];
  reports: LabReportExplanation[];
  familyContacts: FamilyContact[];
} {
  const dict = tFor(language);
  const today = getLocalTodayStr();
  const fourDaysAgo = addDaysLocal(today, -4);
  const tomorrow = addDaysLocal(today, 1);

  const now = new Date();
  const currentH = String(now.getHours()).padStart(2, '0');
  const currentM = String(now.getMinutes()).padStart(2, '0');
  const dueNowTime = `${currentH}:${currentM}`;

  const med1Id = 'demo-med-glucophage';
  const med2Id = 'demo-med-concor';
  const med3Id = 'demo-med-panadol';

  const medicines: Medicine[] = [
    {
      id: med1Id,
      name: dict.demoData.med1Name,
      dose: '500mg',
      timesPerDay: 2,
      times: ['08:00', '20:00'],
      startDate: fourDaysAgo,
      durationDays: 30,
      foodTiming: 'after',
      note: dict.demoData.med1Note,
      paused: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: med2Id,
      name: dict.demoData.med2Name,
      dose: '5mg',
      timesPerDay: 1,
      times: ['09:00'],
      startDate: fourDaysAgo,
      durationDays: 30,
      foodTiming: 'before',
      note: dict.demoData.med2Note,
      paused: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: med3Id,
      name: dict.demoData.med3Name,
      dose: '500mg',
      timesPerDay: 2,
      times: [dueNowTime, '22:00'],
      startDate: fourDaysAgo,
      durationDays: 10,
      foodTiming: 'after',
      note: dict.demoData.med3Note,
      paused: false,
      createdAt: new Date().toISOString(),
    },
  ];

  const doseLogs: DoseLog[] = [];
  for (let offset = -4; offset <= -1; offset++) {
    const d = addDaysLocal(today, offset);
    doseLogs.push(
      {
        id: `${med1Id}_${d}_08:00`,
        medicineId: med1Id,
        date: d,
        scheduledTime: '08:00',
        status: 'taken',
        actedAt: `${d}T08:10:00`,
      },
      {
        id: `${med1Id}_${d}_20:00`,
        medicineId: med1Id,
        date: d,
        scheduledTime: '20:00',
        status: offset === -2 ? 'missed' : 'taken',
        actedAt: `${d}T20:15:00`,
      },
      {
        id: `${med2Id}_${d}_09:00`,
        medicineId: med2Id,
        date: d,
        scheduledTime: '09:00',
        status: 'taken',
        actedAt: `${d}T09:05:00`,
      },
      {
        id: `${med3Id}_${d}_${dueNowTime}`,
        medicineId: med3Id,
        date: d,
        scheduledTime: dueNowTime,
        status: offset === -3 ? 'missed' : 'taken',
      },
      {
        id: `${med3Id}_${d}_22:00`,
        medicineId: med3Id,
        date: d,
        scheduledTime: '22:00',
        status: 'taken',
      }
    );
  }

  const appointments: Appointment[] = [
    {
      id: 'demo-appt-1',
      doctorName: dict.demoData.apptDoctor,
      date: tomorrow,
      time: '11:30',
      note: dict.demoData.apptNote,
      remindedDayBefore: false,
      remindedTwoHoursBefore: false,
      createdAt: new Date().toISOString(),
    },
  ];

  const followUps: LabFollowUp[] = [
    {
      id: 'demo-followup-1',
      reportId: 'demo-report-1',
      title: dict.demoData.followUpTitle,
      date: tomorrow,
      time: '10:00',
      note: dict.demoData.followUpNote,
      remindedDayBefore: false,
      remindedTwoHoursBefore: false,
      createdAt: new Date().toISOString(),
    },
  ];

  const reports: LabReportExplanation[] = [
    {
      id: 'demo-report-1',
      title: dict.demoData.reportTitle,
      date: today,
      language,
      tests: [
        {
          name: dict.demoData.test1Name,
          value: '11.2',
          unit: 'g/dL',
          normalRange: '12.0 - 15.5',
          status: 'low',
        },
        {
          name: dict.demoData.test2Name,
          value: '7.4',
          unit: '10^9/L',
          normalRange: '4.0 - 11.0',
          status: 'normal',
        },
        {
          name: dict.demoData.test3Name,
          value: '138',
          unit: 'mg/dL',
          normalRange: '70 - 99',
          status: 'high',
        },
      ],
      summary: dict.demoData.reportSummary,
      disclaimer: dict.reports.disclaimer,
      possibleConditions:
        language === 'ur'
          ? [
              {
                name: 'خون میں شکر کی زیادتی / ذیابیطس کا امکان',
                likelihood: 'high',
                basedOn: 'خالی پیٹ شوگر: 138 mg/dL (نارمل: 70 - 99)',
                explanation: 'خالی پیٹ شوگر کی مقدار نارمل حد سے زیادہ ہونا خون میں گلوکوز کے بڑھنے کی نشاندہی کر سکتا ہے۔',
              },
              {
                name: 'خون کی کمی (انیمیا) کا امکان',
                likelihood: 'medium',
                basedOn: 'ہیموگلوبن: 11.2 g/dL (نارمل: 12.0 - 15.5)',
                explanation: 'ہیموگلوبن کی قدر نارمل حد سے کم ہونا خون میں سرخ خلیوں یا آئرن کی کمی سے جڑا ہو سکتا ہے۔',
              },
            ]
          : [
              {
                name: 'Elevated fasting blood sugar / prediabetes or diabetes',
                likelihood: 'high',
                basedOn: 'Fasting Blood Glucose: 138 mg/dL (Normal: 70 - 99)',
                explanation: 'A fasting glucose level above the normal range may indicate impaired blood sugar control.',
              },
              {
                name: 'Mild anemia',
                likelihood: 'medium',
                basedOn: 'Hemoglobin: 11.2 g/dL (Normal: 12.0 - 15.5)',
                explanation: 'A hemoglobin value slightly below the normal range is commonly seen with mild anemia or low iron stores.',
              },
            ],
      urgency: 'soon',
      urgencyReason:
        language === 'ur'
          ? 'خالی پیٹ شوگر نارمل حد سے زیادہ اور ہیموگلوبن قدرے کم ہے، اس لیے جلد ڈاکٹر کو رپورٹ دکھانا مناسب ہے۔'
          : 'Fasting glucose is above the normal range and hemoglobin is slightly low, so prompt medical review is helpful.',
      specialist:
        language === 'ur'
          ? 'جنرل فزیشن یا میڈیکل سپیشلسٹ (انٹرنل میڈیسن)'
          : 'General Physician or Internal Medicine Specialist',
      confirmatoryTests:
        language === 'ur'
          ? ['HbA1c (تین ماہ کی شوگر کا ٹیسٹ)', 'سیرم فیریٹن اور آئرن پروفائل']
          : ['HbA1c (3-month average blood sugar)', 'Serum ferritin and iron studies'],
      generalCare:
        language === 'ur'
          ? ['میٹھے مشروبات اور زیادہ چینی والی غذا کم کریں', 'روزانہ ہلکی چہل قدمی اور کافی پانی پینا جاری رکھیں', 'آئرن سے بھرپور سادہ غذا جیسے پالک اور دالیں استعمال کریں']
          : ['Limit sugary drinks and refined sweets', 'Maintain regular gentle walking and stay well hydrated', 'Include balanced whole foods and leafy greens'],
      treatmentOverview:
        language === 'ur'
          ? ['ڈاکٹر عام طور پر خوراک اور طرزِ زندگی میں تبدیلی، باقاعدہ شوگر مانیٹرنگ، اور ضرورت کے مطابق سپلیمنٹس یا علاج تجویز کرتے ہیں']
          : ['Doctors typically manage these findings through dietary and lifestyle adjustments, repeat lab monitoring, and targeted supplements or therapy only if confirmed necessary'],
      warningSigns:
        language === 'ur'
          ? ['شدید چکر آنا، بے ہوشی، یا سانس پھولنا', 'بہت زیادہ پیاس، بار بار پیشاب، یا اچانک کمزوری']
          : ['Severe dizziness, fainting, or shortness of breath', 'Extreme thirst, confusion, or sudden weakness'],
      questionsForDoctor:
        language === 'ur'
          ? ['کیا مجھے تین ماہ کی شوگر (HbA1c) کا ٹیسٹ کروانا چاہیے؟', 'ہیموگلوبن بہتر کرنے کے لیے خوراک میں کیا تبدیلی بہتر رہے گی؟']
          : ['Should I get an HbA1c test to confirm my average blood sugar?', 'What follow-up testing schedule do you recommend for my hemoglobin?'],
      overallNote:
        language === 'ur'
          ? 'یہ نتائج حتمی تشخیص نہیں ہیں۔ تصدیق اور رہنمائی کے لیے اپنے ڈاکٹر سے مشورہ کریں۔'
          : 'These possibilities are based only on the listed lab values. Please review them with your doctor.',
      createdAt: new Date().toISOString(),
    },
  ];

  const familyContacts: FamilyContact[] = [
    {
      id: 'demo-family-1',
      name: dict.demoData.familyName,
      email: 'family@example.com',
      phone: '+923001234567',
      notifyMissedEmail: true,
      notifyMissedWhatsApp: true,
      notifySummary: true,
    },
  ];

  return { medicines, doseLogs, appointments, followUps, reports, familyContacts };
}
