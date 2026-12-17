export type Language = 'ur' | 'en';

export type FoodTiming = 'before' | 'after' | 'with';

export type DoseStatus = 'upcoming' | 'due' | 'taken' | 'missed' | 'skipped';

export type TabId = 'today' | 'medicines' | 'reports' | 'family';

export interface EmailJsConfig {
  serviceId: string;
  templateId: string;
  publicKey: string;
}

export interface UserSettings {
  name: string;
  language: Language;
  privacyAccepted: boolean;
  notificationsAsked: boolean;
  defaultLangV2?: boolean;
  missedAfterMinutes: number;
  emailJs: EmailJsConfig;
  webhookUrl: string;
  userWhatsApp: string;
  webhookLastSyncedAt?: string;
  speakRemindersAloud: boolean;
  voiceLanguage: Language;
}

export interface Medicine {
  id: string;
  name: string;
  dose: string;
  timesPerDay: number;
  times: string[]; // "HH:MM" 24-hour local time
  startDate: string; // "YYYY-MM-DD" local date
  durationDays: number;
  foodTiming: FoodTiming;
  note?: string;
  paused: boolean;
  createdAt: string;
}

export interface DoseLog {
  id: string; // `${medicineId}_${date}_${scheduledTime}`
  medicineId: string;
  date: string; // "YYYY-MM-DD"
  scheduledTime: string; // "HH:MM"
  status: 'taken' | 'missed' | 'skipped' | 'snoozed';
  snoozedUntil?: number; // epoch ms
  actedAt?: string;
}

export interface Appointment {
  id: string;
  doctorName: string;
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM"
  note?: string;
  remindedDayBefore?: boolean;
  remindedTwoHoursBefore?: boolean;
  createdAt: string;
}

export interface LabFollowUp {
  id: string;
  reportId?: string;
  title: string;
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM"
  note?: string;
  remindedDayBefore?: boolean;
  remindedTwoHoursBefore?: boolean;
  createdAt: string;
}

export interface LabTestItem {
  name: string;
  value: string;
  unit: string;
  normalRange: string;
  status: 'normal' | 'low' | 'high' | 'unknown';
}

export type PossibleConditionLikelihood = 'low' | 'medium' | 'high';

export interface PossibleCondition {
  name: string;
  likelihood: PossibleConditionLikelihood;
  basedOn: string;
  explanation: string;
}

export type ReportUrgency = 'routine' | 'soon' | 'urgent';

export interface LabReportExplanation {
  id: string;
  title: string;
  date: string; // "YYYY-MM-DD"
  language: Language;
  tests: LabTestItem[];
  summary: string;
  disclaimer: string;
  possibleConditions?: PossibleCondition[];
  urgency?: ReportUrgency;
  urgencyReason?: string;
  specialist?: string;
  confirmatoryTests?: string[];
  generalCare?: string[];
  treatmentOverview?: string[];
  warningSigns?: string[];
  questionsForDoctor?: string[];
  overallNote?: string;
  createdAt: string;
}

export interface FamilyContact {
  id: string;
  name: string;
  email: string;
  phone: string; // International WhatsApp format, e.g. +923001234567
  notifyMissedEmail: boolean;
  notifyMissedWhatsApp: boolean;
  notifySummary: boolean;
}

export type FamilyAlertType =
  | 'missed_dose'
  | 'daily_summary'
  | 'lab_report'
  | 'medicine_list'
  | 'test';

export interface FamilyAlertLogEntry {
  key: string;
  doseId: string;
  type: FamilyAlertType;
  channel: 'email' | 'whatsapp' | 'webhook';
  contactName: string;
  recipient: string;
  medicineName: string;
  scheduledTime: string;
  sentAt: string;
  status: 'sent' | 'failed';
  error?: string;
}

export interface AwayMissedItem {
  id: string;
  medicineName: string;
  dose: string;
  date: string;
  scheduledTime: string;
}

export interface AppDataState {
  settings: UserSettings;
  medicines: Medicine[];
  doseLogs: DoseLog[];
  appointments: Appointment[];
  followUps: LabFollowUp[];
  reports: LabReportExplanation[];
  familyContacts: FamilyContact[];
  firedAlerts: Record<string, string>;
  sentFamilyAlerts: Record<string, FamilyAlertLogEntry>;
}

export interface ScannedPrescriptionItem {
  name: string | null;
  dose: string | null;
  times_per_day: number | null;
  duration_days: number | null;
  with_food: FoodTiming | null;
}

export interface TodayDoseInstance {
  id: string; // `${medicine.id}_${date}_${scheduledTime}`
  medicine: Medicine;
  date: string;
  scheduledTime: string;
  status: DoseStatus;
  snoozedUntil?: number;
  actedAt?: string;
}

export interface AppointmentReminderBanner {
  id: string;
  kind: 'appointment' | 'followup';
  title: string;
  date: string;
  time: string;
  type: 'day_before' | 'two_hours';
}
