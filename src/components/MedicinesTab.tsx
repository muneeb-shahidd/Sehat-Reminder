import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Edit3,
  PauseCircle,
  Pill,
  PlayCircle,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildMedicineListShareText } from '../services/familyAlertService';
import type { Medicine } from '../types';
import {
  formatDisplayDate,
  formatDisplayTime,
  getLocalTodayStr,
  getMedicineEndDate,
  isMedicineCompleted,
} from '../utils/dateUtils';
import { MedicineFormModal } from './MedicineFormModal';
import { PrescriptionScanModal } from './PrescriptionScanModal';
import { ShareWithFamilyModal } from './ShareWithFamilyModal';

export const MedicinesTab: React.FC = () => {
  const { data, lang, t, togglePauseMedicine, deleteMedicine } = useApp();
  const [showManualModal, setShowManualModal] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<Medicine | null>(null);
  const [showScanModal, setShowScanModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const todayStr = getLocalTodayStr();
  const patientName = data.settings.name.trim() || t.common.userFallback;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <h2
          className={`text-2xl font-bold text-[#102A1D] ${
            lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
          }`}
        >
          {t.medicines.title}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => {
              setEditingMedicine(null);
              setShowManualModal(true);
            }}
            className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            <span>{t.medicines.addManual}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowScanModal(true)}
            className="min-h-[52px] px-5 py-3 rounded-2xl bg-white hover:bg-[#EBF5EF] text-[#136F48] border-2 border-[#136F48] text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Camera className="w-5 h-5" />
            <span>{t.medicines.scanRx}</span>
          </button>

          <button
            type="button"
            disabled={data.medicines.length === 0}
            onClick={() => setShowShareModal(true)}
            className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Share2 className="w-5 h-5" />
            <span>{t.medicines.shareListBtn}</span>
          </button>
        </div>
      </div>

      {data.medicines.length === 0 ? (
        <div className="bg-white border border-[#DCE6DF] rounded-3xl p-8 text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EBF5EF] text-[#136F48] flex items-center justify-center">
            <Pill className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold text-[#102A1D]">{t.medicines.emptyTitle}</h3>
          <p className="text-base text-[#476453] max-w-md mx-auto leading-relaxed">
            {t.medicines.emptyDesc}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.medicines.map((med) => {
            const completed = isMedicineCompleted(med, todayStr);
            const endDate = getMedicineEndDate(med.startDate, med.durationDays);

            return (
              <div
                key={med.id}
                className="bg-white border border-[#DCE6DF] rounded-3xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-bold text-[#102A1D]">{med.name}</h3>
                      <p className="text-base font-semibold text-[#136F48]">
                        {med.dose} · {t.medicines.food[med.foodTiming]}
                      </p>
                    </div>

                    {completed ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F1F5F9] text-[#334155] text-sm font-semibold shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{t.medicines.statusCompleted}</span>
                      </span>
                    ) : med.paused ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FEF3C7] text-[#9A5B13] text-sm font-semibold shrink-0">
                        <PauseCircle className="w-4 h-4" />
                        <span>{t.medicines.statusPaused}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#DCFCE7] text-[#15803D] text-sm font-semibold shrink-0">
                        <PlayCircle className="w-4 h-4" />
                        <span>{t.medicines.statusActive}</span>
                      </span>
                    )}
                  </div>

                  <div className="text-base text-[#1E3A2B] space-y-1">
                    <div className="tabular-nums">
                      {med.times.map((tm) => formatDisplayTime(tm, lang)).join(' · ')}
                    </div>
                    <div className="text-sm text-[#476453] tabular-nums">
                      {formatDisplayDate(med.startDate, lang)} — {formatDisplayDate(endDate, lang)} ({med.durationDays}{' '}
                      {t.medicines.daysUnit})
                    </div>
                    {med.note && <p className="text-sm text-[#476453] pt-1">{med.note}</p>}
                  </div>
                </div>

                {confirmDeleteId === med.id ? (
                  <div className="p-3 rounded-2xl bg-[#FEE2E2] space-y-2">
                    <p className="text-sm font-semibold text-[#991B1B]">{t.medicines.confirmDelete}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          deleteMedicine(med.id);
                          setConfirmDeleteId(null);
                        }}
                        className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-sm font-bold cursor-pointer"
                      >
                        {t.medicines.delete}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-white text-[#102A1D] text-sm font-semibold cursor-pointer"
                      >
                        {t.medicines.form.cancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E3ECE6]">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMedicine(med);
                        setShowManualModal(true);
                      }}
                      className="min-h-[48px] px-3 py-2 rounded-xl bg-[#F7FAF8] hover:bg-[#EBF5EF] text-[#102A1D] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4 text-[#136F48]" />
                      <span>{t.medicines.edit}</span>
                    </button>

                    {!completed ? (
                      <button
                        type="button"
                        onClick={() => togglePauseMedicine(med.id)}
                        className="min-h-[48px] px-3 py-2 rounded-xl bg-[#F7FAF8] hover:bg-[#FEF3C7] text-[#102A1D] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {med.paused ? (
                          <>
                            <PlayCircle className="w-4 h-4 text-[#136F48]" />
                            <span>{t.medicines.resume}</span>
                          </>
                        ) : (
                          <>
                            <PauseCircle className="w-4 h-4 text-[#9A5B13]" />
                            <span>{t.medicines.pause}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div />
                    )}

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(med.id)}
                      className="min-h-[48px] px-3 py-2 rounded-xl bg-[#F7FAF8] hover:bg-[#FEE2E2] text-[#B91C1C] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{t.medicines.delete}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showManualModal && (
        <MedicineFormModal
          existing={editingMedicine}
          onClose={() => {
            setShowManualModal(false);
            setEditingMedicine(null);
          }}
        />
      )}

      {showScanModal && <PrescriptionScanModal onClose={() => setShowScanModal(false)} />}

      {showShareModal && (
        <ShareWithFamilyModal
          type="medicine_list"
          title={t.share.dialogMedListTitle}
          subjectLabel={t.medicines.title}
          message={buildMedicineListShareText(data.medicines, patientName, lang)}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
};
