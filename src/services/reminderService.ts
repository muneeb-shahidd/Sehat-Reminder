import { tFor } from '../i18n/translations';
import type {
  Appointment,
  AppointmentReminderBanner,
  AwayMissedItem,
  DoseLog,
  DoseStatus,
  LabFollowUp,
  Language,
  Medicine,
  TodayDoseInstance,
} from '../types';
import {
  addDaysLocal,
  getLocalTodayStr,
  getNowMinutes,
  isMedicineActiveOnDate,
  parseLocalDateStr,
  parseTimeToMinutes,
} from '../utils/dateUtils';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockedFlag = false;

export function isReminderAudioUnlocked(): boolean {
  return audioUnlockedFlag;
}

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks Web Audio API on the first user tap/gesture so later
 * timer-driven reminders play reliably on mobile & desktop browsers.
 */
export function unlockReminderAudio(): void {
  audioUnlockedFlag = true;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.01);
  } catch {
    // Ignore audio unlock errors in unsupported environments
  }
}

export function playGentleReminderBeep(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.2, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(587.33, now, 0.25); // D5
    playTone(880.0, now + 0.28, 0.35); // A5
  } catch {
    // Browser autoplay policy may block audio before user gesture; fail silently
  }
}

export function triggerGentleVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([220, 120, 220]);
    }
  } catch {
    // Ignore unsupported vibration
  }
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
      return Notification.permission;
    }
    return await Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}

export interface BrowserNotificationOptions {
  doseId?: string;
  actions?: Array<{ action: string; title: string }>;
}

/**
 * Displays notifications via ServiceWorkerRegistration.showNotification()
 * so alerts work reliably on mobile, installed PWAs, and desktop.
 */
export async function sendBrowserNotification(
  title: string,
  body: string,
  tag: string,
  options?: BrowserNotificationOptions
): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission !== 'granted') return false;

    if ('serviceWorker' in navigator) {
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500)),
        ]);
      }

      if (reg && typeof reg.showNotification === 'function') {
        const notifOpts: NotificationOptions & {
          actions?: Array<{ action: string; title: string }>;
          renotify?: boolean;
          vibrate?: number[];
        } = {
          body,
          tag,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          renotify: true,
          vibrate: [220, 120, 220],
          data: {
            doseId: options?.doseId,
            url: '/',
          },
        };
        if (options?.actions && options.actions.length > 0) {
          notifOpts.actions = options.actions;
        }
        await reg.showNotification(title, notifOpts);
        return true;
      }
    }

    // Fallback if service worker registration is not ready in this environment
    new Notification(title, {
      body,
      tag,
      icon: '/pwa-192x192.png',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes today's dose timeline and returns any past-due unhandled doses
 * (both from prior days and >= 30m past on today) to be marked Missed.
 */
export function evaluateDoseSchedule(
  medicines: Medicine[],
  doseLogs: DoseLog[],
  now: Date = new Date(),
  missedAfterMinutes: number = 30
): {
  todayDoses: TodayDoseInstance[];
  newlyMissedLogs: DoseLog[];
  newlyMissedWithMed: Array<{
    log: DoseLog;
    medicine: Medicine;
    missedByMinutes: number;
  }>;
  dueNowDoses: TodayDoseInstance[];
} {
  const missedThresholdMins =
    Number.isFinite(missedAfterMinutes) && missedAfterMinutes >= 1
      ? Math.round(missedAfterMinutes)
      : 30;
  const todayStr = getLocalTodayStr(now);
  const nowMinutes = getNowMinutes(now);
  const nowMs = now.getTime();

  const logMap = new Map<string, DoseLog>();
  for (const log of doseLogs) {
    logMap.set(log.id, log);
  }

  const newlyMissedLogs: DoseLog[] = [];
  const newlyMissedWithMed: Array<{
    log: DoseLog;
    medicine: Medicine;
    missedByMinutes: number;
  }> = [];

  // 1. Mark unhandled doses from the past 6 days as 'missed' (never fire alerts for past days)
  for (let offset = -6; offset <= -1; offset++) {
    const pastDate = addDaysLocal(todayStr, offset);
    for (const med of medicines) {
      if (!isMedicineActiveOnDate(med, pastDate)) continue;
      for (const scheduledTime of med.times) {
        const id = `${med.id}_${pastDate}_${scheduledTime}`;
        const existing = logMap.get(id);
        if (!existing || existing.status === 'snoozed') {
          const missedLog: DoseLog = {
            id,
            medicineId: med.id,
            date: pastDate,
            scheduledTime,
            status: 'missed',
            actedAt: now.toISOString(),
          };
          newlyMissedLogs.push(missedLog);
          newlyMissedWithMed.push({
            log: missedLog,
            medicine: med,
            missedByMinutes: Math.abs(offset) * 24 * 60,
          });
          logMap.set(id, missedLog);
        }
      }
    }
  }

  // 2. Evaluate today's doses
  const todayDoses: TodayDoseInstance[] = [];
  const dueNowDoses: TodayDoseInstance[] = [];

  for (const med of medicines) {
    if (!isMedicineActiveOnDate(med, todayStr)) continue;

    for (const scheduledTime of med.times) {
      const id = `${med.id}_${todayStr}_${scheduledTime}`;
      const existing = logMap.get(id);
      let status: DoseStatus = 'upcoming';

      if (existing) {
        if (existing.status === 'taken') {
          status = 'taken';
        } else if (existing.status === 'skipped') {
          status = 'skipped';
        } else if (existing.status === 'missed') {
          status = 'missed';
        } else if (existing.status === 'snoozed') {
          const snoozedUntil = existing.snoozedUntil ?? 0;
          if (nowMs < snoozedUntil) {
            status = 'upcoming';
          } else if (nowMs - snoozedUntil < missedThresholdMins * 60 * 1000) {
            status = 'due';
          } else {
            status = 'missed';
            const missedLog: DoseLog = {
              id,
              medicineId: med.id,
              date: todayStr,
              scheduledTime,
              status: 'missed',
              actedAt: now.toISOString(),
            };
            newlyMissedLogs.push(missedLog);
            newlyMissedWithMed.push({
              log: missedLog,
              medicine: med,
              missedByMinutes: Math.round((nowMs - snoozedUntil) / 60000),
            });
            logMap.set(id, missedLog);
          }
        }
      } else {
        const schedMinutes = parseTimeToMinutes(scheduledTime);
        const diff = nowMinutes - schedMinutes;
        if (diff < 0) {
          status = 'upcoming';
        } else if (diff < missedThresholdMins) {
          status = 'due';
        } else {
          status = 'missed';
          const missedLog: DoseLog = {
            id,
            medicineId: med.id,
            date: todayStr,
            scheduledTime,
            status: 'missed',
            actedAt: now.toISOString(),
          };
          newlyMissedLogs.push(missedLog);
          newlyMissedWithMed.push({
            log: missedLog,
            medicine: med,
            missedByMinutes: diff,
          });
          logMap.set(id, missedLog);
        }
      }

      const instance: TodayDoseInstance = {
        id,
        medicine: med,
        date: todayStr,
        scheduledTime,
        status,
        snoozedUntil: existing?.snoozedUntil,
        actedAt: existing?.actedAt,
      };
      todayDoses.push(instance);
      if (status === 'due') {
        dueNowDoses.push(instance);
      }
    }
  }

  todayDoses.sort((a, b) => parseTimeToMinutes(a.scheduledTime) - parseTimeToMinutes(b.scheduledTime));

  return { todayDoses, newlyMissedLogs, newlyMissedWithMed, dueNowDoses };
}

export function buildAwayMissedItems(
  newlyMissedWithMed: Array<{ log: DoseLog; medicine: Medicine; missedByMinutes: number }>,
  isStartupOrResume: boolean,
  missedAfterMinutes: number = 30
): AwayMissedItem[] {
  const minAwayGap = Math.max(2, missedAfterMinutes + 5);
  return newlyMissedWithMed
    .filter((entry) => isStartupOrResume || entry.missedByMinutes >= minAwayGap)
    .map((entry) => ({
      id: entry.log.id,
      medicineName: entry.medicine.name,
      dose: entry.medicine.dose,
      date: entry.log.date,
      scheduledTime: entry.log.scheduledTime,
    }));
}

export function evaluateAppointments(
  appointments: Appointment[],
  lang: Language,
  now: Date = new Date()
): {
  triggeredBanners: AppointmentReminderBanner[];
  updatedIds: Array<{ id: string; field: 'remindedDayBefore' | 'remindedTwoHoursBefore' }>;
} {
  const triggeredBanners: AppointmentReminderBanner[] = [];
  const updatedIds: Array<{ id: string; field: 'remindedDayBefore' | 'remindedTwoHoursBefore' }> = [];
  const nowMs = now.getTime();
  const dict = tFor(lang);

  for (const appt of appointments) {
    const dt = parseLocalDateStr(appt.date);
    const [h, m] = appt.time.split(':').map(Number);
    dt.setHours(h || 0, m || 0, 0, 0);
    const diffMs = dt.getTime() - nowMs;
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffMs > 0 && diffHours <= 2.1 && !appt.remindedTwoHoursBefore) {
      triggeredBanners.push({
        id: `${appt.id}_2h`,
        kind: 'appointment',
        title: appt.doctorName,
        date: appt.date,
        time: appt.time,
        type: 'two_hours',
      });
      updatedIds.push({ id: appt.id, field: 'remindedTwoHoursBefore' });
      void sendBrowserNotification(
        dict.notifications.appointmentSoonTitle,
        `${appt.doctorName} — ${appt.time}`,
        `appt-2h-${appt.id}`
      );
    } else if (diffHours > 2.1 && diffHours <= 25 && !appt.remindedDayBefore) {
      triggeredBanners.push({
        id: `${appt.id}_1d`,
        kind: 'appointment',
        title: appt.doctorName,
        date: appt.date,
        time: appt.time,
        type: 'day_before',
      });
      updatedIds.push({ id: appt.id, field: 'remindedDayBefore' });
      void sendBrowserNotification(
        dict.notifications.appointmentTomorrowTitle,
        `${appt.doctorName} — ${appt.date} ${appt.time}`,
        `appt-1d-${appt.id}`
      );
    }
  }

  return { triggeredBanners, updatedIds };
}

export function evaluateFollowUps(
  followUps: LabFollowUp[],
  lang: Language,
  now: Date = new Date()
): {
  triggeredBanners: AppointmentReminderBanner[];
  updatedIds: Array<{ id: string; field: 'remindedDayBefore' | 'remindedTwoHoursBefore' }>;
} {
  const triggeredBanners: AppointmentReminderBanner[] = [];
  const updatedIds: Array<{ id: string; field: 'remindedDayBefore' | 'remindedTwoHoursBefore' }> = [];
  const nowMs = now.getTime();
  const dict = tFor(lang);

  for (const fu of followUps) {
    const dt = parseLocalDateStr(fu.date);
    const [h, m] = fu.time.split(':').map(Number);
    dt.setHours(h || 0, m || 0, 0, 0);
    const diffMs = dt.getTime() - nowMs;
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffMs > 0 && diffHours <= 2.1 && !fu.remindedTwoHoursBefore) {
      triggeredBanners.push({
        id: `${fu.id}_2h`,
        kind: 'followup',
        title: fu.title,
        date: fu.date,
        time: fu.time,
        type: 'two_hours',
      });
      updatedIds.push({ id: fu.id, field: 'remindedTwoHoursBefore' });
      void sendBrowserNotification(
        dict.notifications.followUpSoonTitle,
        `${fu.title} — ${fu.time}`,
        `followup-2h-${fu.id}`
      );
    } else if (diffHours > 2.1 && diffHours <= 25 && !fu.remindedDayBefore) {
      triggeredBanners.push({
        id: `${fu.id}_1d`,
        kind: 'followup',
        title: fu.title,
        date: fu.date,
        time: fu.time,
        type: 'day_before',
      });
      updatedIds.push({ id: fu.id, field: 'remindedDayBefore' });
      void sendBrowserNotification(
        dict.notifications.followUpTomorrowTitle,
        `${fu.title} — ${fu.date} ${fu.time}`,
        `followup-1d-${fu.id}`
      );
    }
  }

  return { triggeredBanners, updatedIds };
}

export function compute7DayAdherence(
  medicines: Medicine[],
  doseLogs: DoseLog[],
  todayStr: string = getLocalTodayStr()
): Array<{ date: string; taken: number; total: number; percent: number }> {
  const logMap = new Map<string, DoseLog>();
  for (const log of doseLogs) {
    logMap.set(log.id, log);
  }

  const days: Array<{ date: string; taken: number; total: number; percent: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDaysLocal(todayStr, -i);
    let total = 0;
    let taken = 0;
    for (const med of medicines) {
      if (!isMedicineActiveOnDate(med, d)) continue;
      for (const time of med.times) {
        total++;
        const log = logMap.get(`${med.id}_${d}_${time}`);
        if (log?.status === 'taken') {
          taken++;
        }
      }
    }
    const percent = total > 0 ? Math.round((taken / total) * 100) : 0;
    days.push({ date: d, taken, total, percent });
  }
  return days;
}
