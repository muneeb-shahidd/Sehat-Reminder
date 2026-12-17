import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getLocalTodayStr } from '../utils/dateUtils';

interface AppointmentModalProps {
  onClose: () => void;
}

export const AppointmentModal: React.FC<AppointmentModalProps> = ({ onClose }) => {
  const { lang, t, addAppointment } = useApp();
  const todayStr = getLocalTodayStr();

  const [doctorName, setDoctorName] = useState('');
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState('11:00');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!doctorName.trim()) {
      setError(t.appointments.errDoctor);
      return;
    }
    if (!date || date < todayStr) {
      setError(t.appointments.errPast);
      return;
    }
    if (!time) {
      setError(t.medicines.form.errors.timesRequired);
      return;
    }

    addAppointment({
      doctorName: doctorName.trim(),
      date,
      time,
      note: note.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0D2318]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-[#DCE6DF] p-5 sm:p-7">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E3ECE6] mb-5">
          <h2
            className={`text-xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.appointments.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.appointments.cancel}
            className="min-h-[48px] min-w-[48px] rounded-xl bg-[#F7FAF8] text-[#102A1D] flex items-center justify-center hover:bg-[#EBF5EF] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-4 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-base font-semibold">
              {error}
            </div>
          )}

          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.appointments.doctorLabel} *
            </label>
            <input
              type="text"
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder={t.appointments.doctorPlaceholder}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-lg text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-2">
                {t.appointments.dateLabel} *
              </label>
              <input
                type="date"
                min={todayStr}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-lg tabular-nums text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
              />
            </div>

            <div>
              <label className="block text-base font-semibold text-[#102A1D] mb-2">
                {t.appointments.timeLabel} *
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-lg tabular-nums text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
              />
            </div>
          </div>

          <div>
            <label className="block text-base font-semibold text-[#102A1D] mb-2">
              {t.appointments.noteLabel}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.appointments.notePlaceholder}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#CBD8CF] text-base text-[#102A1D] focus:outline-none focus:ring-2 focus:ring-[#136F48]"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              className="flex-1 min-h-[52px] px-6 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-lg font-bold transition-colors cursor-pointer"
            >
              {t.appointments.save}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[52px] px-6 py-3 rounded-2xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] text-base font-semibold cursor-pointer"
            >
              {t.appointments.cancel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
