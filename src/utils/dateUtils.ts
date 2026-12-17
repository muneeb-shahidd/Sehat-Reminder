import { tFor } from '../i18n/translations';
import type { Language, Medicine } from '../types';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getLocalTodayStr(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseLocalDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function addDaysLocal(dateStr: string, days: number): string {
  const dt = parseLocalDateStr(dateStr);
  dt.setDate(dt.getDate() + days);
  return getLocalTodayStr(dt);
}

export function getMedicineEndDate(startDate: string, durationDays: number): string {
  const safeDays = Math.max(1, Math.round(durationDays));
  return addDaysLocal(startDate, safeDays - 1);
}

export function isMedicineCompleted(medicine: Medicine, todayStr: string = getLocalTodayStr()): boolean {
  const endDate = getMedicineEndDate(medicine.startDate, medicine.durationDays);
  return todayStr > endDate;
}

export function isMedicineActiveOnDate(medicine: Medicine, dateStr: string): boolean {
  if (medicine.paused) return false;
  const endDate = getMedicineEndDate(medicine.startDate, medicine.durationDays);
  return dateStr >= medicine.startDate && dateStr <= endDate;
}

export function parseTimeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function getNowMinutes(date: Date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function formatDisplayTime(timeStr: string, lang: Language): string {
  const [hRaw, mRaw] = timeStr.split(':').map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 0;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const dict = tFor(lang);
  const period = h >= 12 ? dict.time.pm : dict.time.am;
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${pad2(m)} ${period}`;
}

export function formatDisplayDate(dateStr: string, lang: Language): string {
  if (!dateStr) return '';
  const dt = parseLocalDateStr(dateStr);
  try {
    return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-PK', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

export function getShortDayLabel(dateStr: string, lang: Language): string {
  const dt = parseLocalDateStr(dateStr);
  try {
    return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-US', {
      weekday: 'short',
    }).format(dt);
  } catch {
    return dateStr.slice(5);
  }
}

export function getLast7DaysLocal(todayStr: string = getLocalTodayStr()): string[] {
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    days.push(addDaysLocal(todayStr, -i));
  }
  return days;
}

export function defaultTimesForCount(count: number): string[] {
  if (count <= 1) return ['09:00'];
  if (count === 2) return ['09:00', '21:00'];
  if (count === 3) return ['08:00', '14:00', '20:00'];
  if (count === 4) return ['08:00', '13:00', '18:00', '22:00'];
  const result: string[] = [];
  const step = Math.floor(14 / Math.max(1, count - 1));
  for (let i = 0; i < count; i++) {
    const hour = Math.min(22, 8 + i * step);
    result.push(`${pad2(hour)}:00`);
  }
  return result;
}

export function formatWhatsAppPhone(phone: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return digits;
  // Convert Pakistani local format 03XXXXXXXXX -> 923XXXXXXXXX
  if (digits.startsWith('03') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  if (digits.startsWith('00')) {
    return digits.slice(2);
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const cleanPhone = formatWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message);
  if (!cleanPhone) {
    return `https://wa.me/?text=${encodedText}`;
  }
  return `https://wa.me/${cleanPhone}?text=${encodedText}`;
}
