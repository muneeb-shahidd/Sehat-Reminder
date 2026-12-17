import { tFor } from '../i18n/translations';
import type {
  AppDataState,
  EmailJsConfig,
  FamilyAlertLogEntry,
  FamilyContact,
  FoodTiming,
  LabReportExplanation,
  Language,
  Medicine,
  TodayDoseInstance,
} from '../types';
import {
  formatDisplayDate,
  formatDisplayTime,
  getLocalTodayStr,
  getMedicineEndDate,
  isMedicineCompleted,
} from '../utils/dateUtils';
import { isValidEmailAddress, isValidInternationalPhone } from './storageService';

const EMAILJS_ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';

/**
 * Unified EmailJS template parameters so ONE free EmailJS template
 * ({{to_email}}, {{to_name}}, {{patient_name}}, {{message}}) works for
 * missed doses, lab reports, daily summaries, medicine lists, and tests.
 */
export interface EmailJsTemplateParams {
  to_email: string;
  to_name: string;
  patient_name: string;
  message: string;
}

export function isEmailJsConfigured(config: EmailJsConfig): boolean {
  return Boolean(
    config.serviceId.trim() && config.templateId.trim() && config.publicKey.trim()
  );
}

export function isValidWebhookUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function fetchWithSingleRetry(
  url: string,
  init: RequestInit,
  fetchFn: typeof fetch = fetch
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetchFn(url, init);
      if (response.ok || (response.status >= 400 && response.status < 500)) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (err) {
      lastError = err;
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network failure');
}

export async function sendEmailViaEmailJs(
  config: EmailJsConfig,
  templateParams: EmailJsTemplateParams,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isEmailJsConfigured(config)) {
    return { ok: false, error: 'EMAILJS_NOT_CONFIGURED' };
  }
  if (!isValidEmailAddress(templateParams.to_email)) {
    return { ok: false, error: 'INVALID_RECIPIENT_EMAIL' };
  }

  try {
    const response = await fetchWithSingleRetry(
      EMAILJS_ENDPOINT,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: config.serviceId.trim(),
          template_id: config.templateId.trim(),
          user_id: config.publicKey.trim(),
          template_params: {
            to_email: templateParams.to_email,
            to_name: templateParams.to_name,
            patient_name: templateParams.patient_name,
            message: templateParams.message,
          },
        }),
      },
      fetchFn
    );

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error('[EmailJS] Failed response:', {
        status: response.status,
        text: text.slice(0, 300),
      });
      return { ok: false, error: `HTTP_${response.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error('[EmailJS] Network failure after retry:', err);
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export async function postWebhookEvent(
  webhookUrl: string,
  payload: Record<string, unknown>,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidWebhookUrl(webhookUrl)) {
    return { ok: false, error: 'INVALID_WEBHOOK_URL' };
  }

  try {
    const response = await fetchWithSingleRetry(
      webhookUrl.trim(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          timezone: 'Asia/Karachi',
        }),
      },
      fetchFn
    );
    if (!response.ok) {
      return { ok: false, error: `HTTP_${response.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[Webhook] POST failed after retry:', err);
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export interface ScheduleWebhookPayload {
  type: 'schedule';
  timezone: 'Asia/Karachi';
  patient_name: string;
  whatsapp: string;
  language: Language;
  medicines: Array<{
    id: string;
    name: string;
    dose: string;
    times: string[];
    start_date: string;
    end_date: string;
    with_food: FoodTiming;
    active: boolean;
  }>;
  appointments: Array<{
    id: string;
    title: string;
    date: string;
    time: string;
  }>;
  family: Array<{
    name: string;
    whatsapp: string;
    email: string;
  }>;
}

export function buildScheduleWebhookPayload(state: AppDataState): ScheduleWebhookPayload {
  const dict = tFor(state.settings.language);
  const todayStr = getLocalTodayStr();
  const patientName = state.settings.name.trim() || dict.common.userFallback;

  return {
    type: 'schedule',
    timezone: 'Asia/Karachi',
    patient_name: patientName,
    whatsapp: state.settings.userWhatsApp.trim(),
    language: state.settings.language,
    medicines: state.medicines.map((m) => ({
      id: m.id,
      name: m.name,
      dose: m.dose,
      times: [...m.times],
      start_date: m.startDate,
      end_date: getMedicineEndDate(m.startDate, m.durationDays),
      with_food: m.foodTiming,
      active: !m.paused && !isMedicineCompleted(m, todayStr),
    })),
    appointments: state.appointments.map((a) => ({
      id: a.id,
      title: a.doctorName,
      date: a.date,
      time: a.time,
    })),
    family: state.familyContacts.map((f) => ({
      name: f.name,
      whatsapp: f.phone,
      email: f.email,
    })),
  };
}

export async function syncScheduleToWebhook(
  webhookUrl: string,
  state: AppDataState,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: true; syncedAt: string } | { ok: false; error: string }> {
  if (!isValidWebhookUrl(webhookUrl)) {
    return { ok: false, error: 'INVALID_WEBHOOK_URL' };
  }

  const payload = buildScheduleWebhookPayload(state);
  try {
    const response = await fetchWithSingleRetry(
      webhookUrl.trim(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      fetchFn
    );
    if (!response.ok) {
      return { ok: false, error: `HTTP_${response.status}` };
    }
    return { ok: true, syncedAt: new Date().toISOString() };
  } catch (err) {
    console.warn('[Webhook] Schedule sync failed after retry:', err);
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export async function sendTestWhatsAppWebhookRequest(params: {
  webhookUrl: string;
  whatsapp: string;
  patientName: string;
  language: Language;
  fetchFn?: typeof fetch;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { webhookUrl, whatsapp, patientName, language, fetchFn = fetch } = params;
  if (!isValidWebhookUrl(webhookUrl)) {
    return { ok: false, error: 'INVALID_WEBHOOK_URL' };
  }
  const cleanPhone = whatsapp.replace(/[\s\-()]/g, '').trim();
  if (!isValidInternationalPhone(cleanPhone)) {
    return { ok: false, error: 'INVALID_WHATSAPP_NUMBER' };
  }

  const dict = tFor(language);
  const resolvedPatient = patientName.trim() || dict.common.userFallback;

  try {
    const response = await fetchWithSingleRetry(
      webhookUrl.trim(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'test',
          whatsapp: cleanPhone,
          patient_name: resolvedPatient,
        }),
      },
      fetchFn
    );
    if (!response.ok) {
      return { ok: false, error: `HTTP_${response.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[Webhook] Test WhatsApp failed after retry:', err);
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export function buildReportShareText(
  report: Pick<
    LabReportExplanation,
    | 'title'
    | 'date'
    | 'tests'
    | 'summary'
    | 'possibleConditions'
    | 'urgency'
    | 'urgencyReason'
    | 'specialist'
  >,
  patientName: string,
  language: Language
): string {
  const dict = tFor(language);
  const resolvedPatient = patientName.trim() || dict.common.userFallback;
  const dateDisplay = formatDisplayDate(report.date, language);
  const flaggedTests = report.tests.filter((t) => t.status === 'low' || t.status === 'high');

  const lines: string[] = [
    dict.share.reportShareHeader
      .replace('{name}', resolvedPatient)
      .replace('{title}', report.title)
      .replace('{date}', dateDisplay),
  ];

  if (flaggedTests.length > 0) {
    lines.push('');
    lines.push(dict.share.reportFlaggedHeading);
    for (const test of flaggedTests) {
      const statusText = dict.reports.statusLabels[test.status];
      const rangePart = test.normalRange ? ` (${dict.reports.normalRange}: ${test.normalRange})` : '';
      const unitPart = test.unit ? ` ${test.unit}` : '';
      lines.push(`- ${test.name}: ${test.value}${unitPart} [${statusText}]${rangePart}`);
    }
  } else {
    lines.push('');
    lines.push(dict.share.reportNoFlaggedTests);
  }

  const cleanSummary = report.summary
    .replace(dict.reports.disclaimer, '')
    .replace('This is only an explanation, not medical advice. Please consult your doctor.', '')
    .replace('This is not medical advice. Please consult a doctor.', '')
    .trim();

  if (cleanSummary) {
    lines.push('');
    lines.push(`${dict.reports.summaryHeading}: ${cleanSummary}`);
  }

  if (report.possibleConditions && report.possibleConditions.length > 0) {
    lines.push('');
    lines.push(`${dict.reports.conditionsHeading}:`);
    for (const cond of report.possibleConditions) {
      const lkLabel = dict.reports.likelihoodLabels[cond.likelihood];
      const basedOnPart = cond.basedOn ? ` (${dict.reports.basedOnLabel}: ${cond.basedOn})` : '';
      lines.push(`- ${cond.name} [${lkLabel}]${basedOnPart}`);
    }
  }

  if (report.urgency) {
    lines.push('');
    const urgencyLabel = dict.reports.urgencyLabels[report.urgency];
    lines.push(
      `${dict.reports.urgencyLabel}: ${urgencyLabel}${
        report.urgencyReason ? ` — ${report.urgencyReason}` : ''
      }`
    );
  }

  if (report.specialist) {
    lines.push(`${dict.reports.specialistSectionTitle}: ${report.specialist}`);
  }

  lines.push('');
  lines.push(dict.reports.conditionsShortDisclaimer);
  lines.push(dict.share.notMedicalAdviceLine);
  return lines.join('\n');
}

export function buildMedicineListShareText(
  medicines: Medicine[],
  patientName: string,
  language: Language
): string {
  const dict = tFor(language);
  const resolvedPatient = patientName.trim() || dict.common.userFallback;
  const lines: string[] = [dict.share.medListHeader.replace('{name}', resolvedPatient)];

  if (medicines.length === 0) {
    lines.push(dict.medicines.emptyTitle);
  } else {
    lines.push('');
    medicines.forEach((med, idx) => {
      const timesText = med.times.map((tm) => formatDisplayTime(tm, language)).join(', ');
      const foodText = dict.medicines.food[med.foodTiming];
      const statusNote = med.paused ? ` [${dict.medicines.statusPaused}]` : '';
      lines.push(
        `${idx + 1}. ${med.name} (${med.dose})${statusNote} — ${timesText} · ${foodText} · ${med.durationDays} ${dict.medicines.daysUnit}`
      );
    });
  }

  lines.push('');
  lines.push(dict.share.notMedicalAdviceLine);
  return lines.join('\n');
}

export function buildDailySummaryShareText(
  todayDoses: TodayDoseInstance[],
  patientName: string,
  language: Language
): string {
  const dict = tFor(language);
  const resolvedPatient = patientName.trim() || dict.common.userFallback;
  const takenDoses = todayDoses.filter((d) => d.status === 'taken');
  const missedDoses = todayDoses.filter((d) => d.status === 'missed');
  const sep = dict.whatsapp.listSeparator;

  const takenList =
    takenDoses.length > 0
      ? takenDoses
          .map((d) => `${d.medicine.name} (${formatDisplayTime(d.scheduledTime, language)})`)
          .join(sep)
      : dict.whatsapp.none;
  const missedList =
    missedDoses.length > 0
      ? missedDoses
          .map((d) => `${d.medicine.name} (${formatDisplayTime(d.scheduledTime, language)})`)
          .join(sep)
      : dict.whatsapp.none;

  return dict.whatsapp.summaryTemplate
    .replace('{name}', resolvedPatient)
    .replace('{takenCount}', String(takenDoses.length))
    .replace('{takenList}', takenList)
    .replace('{missedCount}', String(missedDoses.length))
    .replace('{missedList}', missedList);
}

export async function dispatchMissedDoseFamilyAlerts(params: {
  missedDoses: Array<{
    doseId: string;
    medicine: Medicine;
    date: string;
    scheduledTime: string;
  }>;
  todayDoses: TodayDoseInstance[];
  allMedicines: Medicine[];
  contacts: FamilyContact[];
  emailJs: EmailJsConfig;
  webhookUrl: string;
  patientName: string;
  language: Language;
  alreadySent: Record<string, FamilyAlertLogEntry>;
  fetchFn?: typeof fetch;
}): Promise<{
  newEntries: FamilyAlertLogEntry[];
  hadEmailError: boolean;
}> {
  const {
    missedDoses,
    todayDoses,
    allMedicines,
    contacts,
    emailJs,
    webhookUrl,
    patientName,
    language,
    alreadySent,
    fetchFn = fetch,
  } = params;

  const dict = tFor(language);
  const resolvedPatient = patientName.trim() || dict.common.userFallback;
  const newEntries: FamilyAlertLogEntry[] = [];
  let hadEmailError = false;

  const emailReady = isEmailJsConfigured(emailJs);
  const webhookReady = isValidWebhookUrl(webhookUrl);

  for (const missed of missedDoses) {
    const timeLabel = formatDisplayTime(missed.scheduledTime, language);
    const message = dict.whatsapp.missedDoseTemplate
      .replace('{name}', resolvedPatient)
      .replace('{med}', missed.medicine.name)
      .replace('{dose}', missed.medicine.dose)
      .replace('{time}', timeLabel);

    if (emailReady) {
      for (const contact of contacts) {
        if (!contact.notifyMissedEmail || !isValidEmailAddress(contact.email)) continue;
        const key = `email_${missed.doseId}_${contact.id}`;
        if (alreadySent[key]?.status === 'sent') continue;

        const res = await sendEmailViaEmailJs(
          emailJs,
          {
            to_email: contact.email.trim(),
            to_name: contact.name,
            patient_name: resolvedPatient,
            message,
          },
          fetchFn
        );

        if (!res.ok) hadEmailError = true;
        newEntries.push({
          key,
          doseId: missed.doseId,
          type: 'missed_dose',
          channel: 'email',
          contactName: contact.name,
          recipient: contact.email.trim(),
          medicineName: missed.medicine.name,
          scheduledTime: missed.scheduledTime,
          sentAt: new Date().toISOString(),
          status: res.ok ? 'sent' : 'failed',
          error: res.ok ? undefined : res.error,
        });
      }
    }

    if (webhookReady) {
      const whKey = `webhook_${missed.doseId}`;
      if (alreadySent[whKey]?.status !== 'sent') {
        const res = await postWebhookEvent(
          webhookUrl,
          {
            event: 'missed_dose',
            timezone: 'Asia/Karachi',
            timestamp: new Date().toISOString(),
            patient_name: resolvedPatient,
            missed_dose: {
              id: missed.doseId,
              medicine: missed.medicine.name,
              dose: missed.medicine.dose,
              date: missed.date,
              scheduled_time: missed.scheduledTime,
              message,
            },
            full_schedule: {
              medicines: allMedicines.map((m) => ({
                id: m.id,
                name: m.name,
                dose: m.dose,
                times: m.times,
                startDate: m.startDate,
                durationDays: m.durationDays,
                foodTiming: m.foodTiming,
                paused: m.paused,
              })),
              today_doses: todayDoses.map((d) => ({
                id: d.id,
                medicine: d.medicine.name,
                dose: d.medicine.dose,
                date: d.date,
                scheduled_time: d.scheduledTime,
                status: d.status,
              })),
            },
          },
          fetchFn
        );

        newEntries.push({
          key: whKey,
          doseId: missed.doseId,
          type: 'missed_dose',
          channel: 'webhook',
          contactName: 'Webhook',
          recipient: webhookUrl.trim(),
          medicineName: missed.medicine.name,
          scheduledTime: missed.scheduledTime,
          sentAt: new Date().toISOString(),
          status: res.ok ? 'sent' : 'failed',
          error: res.ok ? undefined : res.error,
        });
      }
    }
  }

  return { newEntries, hadEmailError };
}
