import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { scanPrescriptionImage } from '../services/geminiService';
import type { FoodTiming, ScannedPrescriptionItem } from '../types';
import { defaultTimesForCount, getLocalTodayStr, getMedicineEndDate } from '../utils/dateUtils';

interface EditableScannedMedicine {
  localId: string;
  name: string;
  dose: string;
  timesPerDay: number;
  times: string[];
  startDate: string;
  durationDays: number;
  foodTiming: FoodTiming;
  hadUnclearName: boolean;
  hadUnclearDose: boolean;
}

interface PrescriptionScanModalProps {
  onClose: () => void;
}

export const PrescriptionScanModal: React.FC<PrescriptionScanModalProps> = ({ onClose }) => {
  const { lang, t, addMedicines } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [retryStatus, setRetryStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<EditableScannedMedicine[] | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const mapScannedToEditable = (rawList: ScannedPrescriptionItem[]): EditableScannedMedicine[] => {
    const todayStr = getLocalTodayStr();
    return rawList.map((raw, idx) => {
      const count = raw.times_per_day && raw.times_per_day > 0 ? Math.min(6, raw.times_per_day) : 2;
      return {
        localId: `scan-${Date.now()}-${idx}`,
        name: raw.name ?? '',
        dose: raw.dose ?? '',
        timesPerDay: count,
        times: defaultTimesForCount(count),
        startDate: todayStr,
        durationDays: raw.duration_days && raw.duration_days > 0 ? raw.duration_days : 7,
        foodTiming: raw.with_food ?? 'after',
        hadUnclearName: !raw.name,
        hadUnclearDose: !raw.dose,
      };
    });
  };

  const runScan = async (file: File) => {
    setError(null);
    setRetryStatus(null);
    setValidationError(null);
    setLoading(true);
    try {
      const scanned = await scanPrescriptionImage(file, lang, (status) => {
        setRetryStatus(status);
      });
      setItems(mapScannedToEditable(scanned));
      setPendingFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.ai.busyError);
      setItems(null);
    } finally {
      setLoading(false);
      setRetryStatus(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;
    setPendingFile(file);
    await runScan(file);
  };

  const updateRow = (localId: string, patch: Partial<EditableScannedMedicine>) => {
    setItems((prev) =>
      prev ? prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)) : null
    );
  };

  const updateRowTimesCount = (localId: string, count: number) => {
    const clamped = Math.max(1, Math.min(6, count));
    const defaults = defaultTimesForCount(clamped);
    setItems((prev) =>
      prev
        ? prev.map((row) => {
            if (row.localId !== localId) return row;
            const nextTimes: string[] = [];
            for (let i = 0; i < clamped; i++) {
              nextTimes.push(row.times[i] || defaults[i] || '09:00');
            }
            return { ...row, timesPerDay: clamped, times: nextTimes };
          })
        : null
    );
  };

  const removeRow = (localId: string) => {
    setItems((prev) => (prev ? prev.filter((row) => row.localId !== localId) : null));
  };

  const handleSaveAll = () => {
    if (!items || items.length === 0) return;
    setValidationError(null);
    const todayStr = getLocalTodayStr();

    for (const row of items) {
      if (!row.name.trim()) {
        setValidationError(t.medicines.form.errors.nameRequired);
        return;
      }
      if (!row.dose.trim()) {
        setValidationError(t.medicines.form.errors.doseRequired);
        return;
      }
      const validTimes = row.times.filter((tm) => /^\d{2}:\d{2}$/.test(tm));
      if (validTimes.length !== row.timesPerDay) {
        setValidationError(t.medicines.form.errors.timesRequired);
        return;
      }
      if (!Number.isFinite(row.durationDays) || row.durationDays < 1) {
        setValidationError(t.medicines.form.errors.daysInvalid);
        return;
      }
      if (getMedicineEndDate(row.startDate, row.durationDays) < todayStr) {
        setValidationError(t.medicines.form.errors.pastEndDate);
        return;
      }
    }

    addMedicines(
      items.map((row) => ({
        name: row.name.trim(),
        dose: row.dose.trim(),
        timesPerDay: row.timesPerDay,
        times: row.times,
        startDate: row.startDate,
        durationDays: Math.round(row.durationDays),
        foodTiming: row.foodTiming,
      }))
    );
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0D2318]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#DCE6DF] max-h-[92vh] overflow-y-auto p-5 sm:p-7">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E3ECE6] mb-5">
          <h2
            className={`text-xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {items === null ? t.medicines.scan.title : t.medicines.scan.verifyTitle}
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

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />

        {loading && (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
            <Loader2 className="w-12 h-12 text-[#136F48] animate-spin" />
            <p className="text-lg font-semibold text-[#102A1D]">
              {retryStatus ?? t.medicines.scan.scanning}
            </p>
          </div>
        )}

        {!loading && items === null && (
          <div className="space-y-5">
            {error && (
              <div className="p-4 rounded-2xl bg-[#FEE2E2] text-[#991B1B] space-y-3">
                <p className="text-base font-semibold">{error}</p>
                {pendingFile && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => runScan(pendingFile)}
                      className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-base font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>{t.ai.tryAgain}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="p-6 rounded-2xl bg-[#F7FAF8] border border-dashed border-[#9DB8A8] text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EBF5EF] text-[#136F48] flex items-center justify-center">
                <Camera className="w-8 h-8" />
              </div>
              <p className="text-base text-[#1E3A2B]">{t.medicines.scan.desc}</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto min-h-[52px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-lg font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Camera className="w-5 h-5" />
                <span>{t.medicines.scan.pickBtn}</span>
              </button>
            </div>
          </div>
        )}

        {!loading && items !== null && (
          <div className="space-y-5">
            {/* Mandatory verification warning */}
            <div className="p-4 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/40 flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-[#9A5B13] shrink-0 mt-0.5" />
              <p className="text-base font-semibold text-[#78350F] leading-relaxed">
                {t.medicines.scan.warning}
              </p>
            </div>

            {validationError && (
              <div className="p-4 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-base font-semibold">
                {validationError}
              </div>
            )}

            {items.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] text-center space-y-4">
                <p className="text-base text-[#1E3A2B]">{t.medicines.scan.noMedsFound}</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#136F48] text-white font-bold cursor-pointer"
                >
                  {t.medicines.scan.retake}
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {items.map((row, index) => (
                  <div
                    key={row.localId}
                    className="p-4 sm:p-5 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-bold text-[#136F48] tabular-nums">
                        #{index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeRow(row.localId)}
                        className="min-h-[48px] px-3 py-2 rounded-xl text-[#B91C1C] hover:bg-[#FEE2E2] font-semibold text-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>{t.medicines.scan.removeRow}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                          {t.medicines.form.name} *
                          {row.hadUnclearName && !row.name && (
                            <span className="ms-2 text-xs text-[#B45309]">
                              ({t.medicines.scan.unclearBadge})
                            </span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateRow(row.localId, { name: e.target.value })}
                          placeholder={t.medicines.form.namePlaceholder}
                          className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                          {t.medicines.form.dose} *
                          {row.hadUnclearDose && !row.dose && (
                            <span className="ms-2 text-xs text-[#B45309]">
                              ({t.medicines.scan.unclearBadge})
                            </span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={row.dose}
                          onChange={(e) => updateRow(row.localId, { dose: e.target.value })}
                          placeholder={t.medicines.form.dosePlaceholder}
                          className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                          {t.medicines.form.timesPerDay}
                        </label>
                        <select
                          value={row.timesPerDay}
                          onChange={(e) => updateRowTimesCount(row.localId, Number(e.target.value))}
                          className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
                        >
                          {[1, 2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                          {t.medicines.form.durationDays}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={row.durationDays}
                          onChange={(e) =>
                            updateRow(row.localId, { durationDays: Number(e.target.value) })
                          }
                          className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#CBD8CF] bg-white text-base tabular-nums text-[#102A1D]"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                          {t.medicines.form.foodTiming}
                        </label>
                        <select
                          value={row.foodTiming}
                          onChange={(e) =>
                            updateRow(row.localId, { foodTiming: e.target.value as FoodTiming })
                          }
                          className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
                        >
                          <option value="before">{t.medicines.food.before}</option>
                          <option value="after">{t.medicines.food.after}</option>
                          <option value="with">{t.medicines.food.with}</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-[#102A1D] mb-1">
                        {t.medicines.form.timesLabel}
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {row.times.map((tm, tIdx) => (
                          <input
                            key={tIdx}
                            type="time"
                            value={tm}
                            onChange={(e) => {
                              const updated = row.times.map((x, j) => (j === tIdx ? e.target.value : x));
                              updateRow(row.localId, { times: updated });
                            }}
                            className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#CBD8CF] bg-white text-base tabular-nums text-[#102A1D]"
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                ))}

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleSaveAll}
                    className="flex-1 min-h-[52px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-lg font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Check className="w-5 h-5" />
                    <span>{t.medicines.scan.saveSelected}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] text-base font-semibold cursor-pointer"
                  >
                    {t.medicines.scan.retake}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
