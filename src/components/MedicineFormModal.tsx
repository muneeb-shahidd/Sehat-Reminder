import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { FoodTiming, Medicine } from '../types';
import { defaultTimesForCount, getLocalTodayStr, getMedicineEndDate } from '../utils/dateUtils';

interface MedicineFormModalProps {
  existing?: Medicine | null;
  onClose: () => void;
}

export const MedicineFormModal: React.FC<MedicineFormModalProps> = ({ existing, onClose }) => {
  const { lang, t, addMedicines, updateMedicine } = useApp();
  const todayStr = getLocalTodayStr();

  const [name, setName] = useState(existing?.name ?? '');
  const [dose, setDose] = useState(existing?.dose ?? '');
  const [timesPerDay, setTimesPerDay] = useState(existing?.timesPerDay ?? 2);
  const [times, setTimes] = useState<string[]>(
    existing?.times?.length ? existing.times : defaultTimesForCount(2)
  );
  const [startDate, setStartDate] = useState(existing?.startDate ?? todayStr);
  const [durationDays, setDurationDays] = useState(existing?.durationDays ?? 7);
  const [foodTiming, setFoodTiming] = useState<FoodTiming>(existing?.foodTiming ?? 'after');
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const handleTimesPerDayChange = (count: number) => {
    const clamped = Math.max(1, Math.min(6, count));
    setTimesPerDay(clamped);
    const defaults = defaultTimesForCount(clamped);
    setTimes((prev) => {
      const next: string[] = [];
      for (let i = 0; i < clamped; i++) {
        next.push(prev[i] || defaults[i] || '09:00');
      }
      return next;
    });
  };

  const handleTimeAt = (idx: number, val: string) => {
    setTimes((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(t.medicines.form.errors.nameRequired);
      return;
    }
    if (!dose.trim()) {
      setError(t.medicines.form.errors.doseRequired);
      return;
    }
    const cleanTimes = times.map((tm) => tm.trim()).filter((tm) => /^\d{2}:\d{2}$/.test(tm));
    if (cleanTimes.length === 0 || cleanTimes.length !== timesPerDay) {
      setError(t.medicines.form.errors.timesRequired);
      return;
    }
    if (!Number.isFinite(durationDays) || durationDays < 1) {
      setError(t.medicines.form.errors.daysInvalid);
      return;
    }
    const endDate = getMedicineEndDate(startDate, durationDays);
    if (endDate < todayStr) {
      setError(t.medicines.form.errors.pastEndDate);
      return;
    }

    if (existing) {
      updateMedicine({
        ...existing,
        name: name.trim(),
        dose: dose.trim(),
        timesPerDay,
        times: cleanTimes,
        startDate,
        durationDays: Math.round(durationDays),
        foodTiming,
        note: note.trim() || undefined,
      });
    } else {
      addMedicines([
        {
          name: name.trim(),
          dose: dose.trim(),
          timesPerDay,
          times: cleanTimes,
          startDate,
          durationDays: Math.round(durationDays),
          foodTiming,
          note: note.trim() || undefined,
        },
      ]);
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0D2318]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#DCE6DF] max-h-[92vh] overflow-y-auto p-5 sm:p-7">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E3ECE6] mb-5">
          <h2
            className={`text-xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {existing ? t.medicines.form.editTitle : t.medicines.form.addTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.medicines.form.cancel}
            className="min-h-[48px] min-w-[48px] rounded-xl bg-[#F7FAF8] text-[#102A1D] flex items-center justify-center hover:bg-[#EBF5EF] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div className="p-4 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-base font-semibold">
              {error}
            </div>
          )}

          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.medicines.form.name} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.medicines.form.namePlaceholder}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-lg text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-2">
                {t.medicines.form.dose} *
              </label>
              <input
                type="text"
                value={dose}
                onChange={(e) => setDose(e.target.value)}
                placeholder={t.medicines.form.dosePlaceholder}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-lg text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
              />
            </div>

            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-2">
                {t.medicines.form.timesPerDay} *
              </label>
              <select
                value={timesPerDay}
                onChange={(e) => handleTimesPerDayChange(Number(e.target.value))}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] bg-white text-lg text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} {t.medicines.timesUnit}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.medicines.form.timesLabel} *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {times.map((tm, idx) => (
                <input
                  key={idx}
                  type="time"
                  value={tm}
                  onChange={(e) => handleTimeAt(idx, e.target.value)}
                  className="w-full min-h-[52px] px-3 py-2 rounded-2xl border border-[#CBD8CF] text-lg tabular-nums text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-2">
                {t.medicines.form.startDate} *
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-lg tabular-nums text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
              />
            </div>

            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-2">
                {t.medicines.form.durationDays} *
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-lg tabular-nums text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
              />
            </div>
          </div>

          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.medicines.form.foodTiming}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['before', 'after', 'with'] as FoodTiming[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFoodTiming(opt)}
                  className={`min-h-[48px] px-3 py-2 rounded-xl text-sm sm:text-base font-semibold border transition-colors cursor-pointer ${
                    foodTiming === opt
                      ? 'bg-[#136F48] text-white border-[#136F48]'
                      : 'bg-[#F7FAF8] text-[#102A1D] border-[#DCE6DF] hover:bg-[#EBF5EF]'
                  }`}
                >
                  {t.medicines.food[opt]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.medicines.form.note}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.medicines.form.notePlaceholder}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-base text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              className="flex-1 min-h-[52px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-lg font-bold transition-colors cursor-pointer"
            >
              {t.medicines.form.save}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[52px] px-6 py-3 rounded-2xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] text-base font-semibold transition-colors cursor-pointer"
            >
              {t.medicines.form.cancel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
