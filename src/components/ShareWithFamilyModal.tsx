import React, { useMemo, useState } from 'react';
import { Loader2, Mail, MessageCircle, Settings, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isEmailJsConfigured } from '../services/familyAlertService';
import { isValidEmailAddress } from '../services/storageService';
import type { FamilyAlertType } from '../types';
import { buildWhatsAppUrl } from '../utils/dateUtils';

interface ShareWithFamilyModalProps {
  type: FamilyAlertType;
  title: string;
  subjectLabel: string;
  message: string;
  onClose: () => void;
}

export const ShareWithFamilyModal: React.FC<ShareWithFamilyModalProps> = ({
  type,
  title,
  subjectLabel,
  message,
  onClose,
}) => {
  const {
    data,
    lang,
    t,
    setActiveTab,
    openSettings,
    sendShareEmails,
    logWhatsAppShare,
  } = useApp();

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    data.familyContacts.map((c) => c.id)
  );
  const [sendingEmail, setSendingEmail] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showWaPicker, setShowWaPicker] = useState(false);

  const selectedContacts = useMemo(
    () => data.familyContacts.filter((c) => selectedIds.includes(c.id)),
    [data.familyContacts, selectedIds]
  );

  const emailReady = isEmailJsConfigured(data.settings.emailJs);
  const selectedEmailContacts = selectedContacts.filter((c) => isValidEmailAddress(c.email));
  const selectedWaContacts = selectedContacts.filter((c) => Boolean(c.phone));

  const toggleContact = (id: string) => {
    setFeedback(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSendByEmail = async () => {
    setFeedback(null);
    if (!emailReady) {
      setFeedback({ type: 'err', text: t.family.emailNotConfiguredHint });
      return;
    }
    if (selectedEmailContacts.length === 0) {
      setFeedback({ type: 'err', text: t.share.noEmailSelectedErr });
      return;
    }

    setSendingEmail(true);
    try {
      const { sentCount, failedCount } = await sendShareEmails({
        contacts: selectedEmailContacts,
        type,
        subjectLabel,
        message,
      });
      if (sentCount > 0 && failedCount === 0) {
        setFeedback({
          type: 'ok',
          text: t.share.emailSentSuccess.replace('{count}', String(sentCount)),
        });
      } else {
        setFeedback({ type: 'err', text: t.share.emailPartialErr });
      }
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0D2318]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-[#DCE6DF] max-h-[92vh] overflow-y-auto p-5 sm:p-6 pb-safe space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E3ECE6]">
          <h2
            className={`text-xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.share.close}
            className="min-h-[48px] min-w-[48px] rounded-xl bg-[#F7FAF8] text-[#102A1D] flex items-center justify-center hover:bg-[#EBF5EF] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!emailReady && (
          <div className="p-3.5 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-[#134E34]">
            <span className="font-medium">{t.family.emailNotConfiguredHint}</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                openSettings();
              }}
              className="min-h-[48px] px-3.5 py-2 rounded-xl bg-white border border-[#136F48] text-[#136F48] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              <span>{t.family.openSettingsLink}</span>
            </button>
          </div>
        )}

        {/* Contact Checkboxes */}
        <div className="space-y-2.5">
          <div className="text-base font-bold text-[#102A1D]">{t.share.selectContactsLabel}</div>
          {data.familyContacts.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-3">
              <p className="text-sm text-[#476453]">{t.share.noContactsHint}</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setActiveTab('family');
                }}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#136F48] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Users className="w-4 h-4" />
                <span>{t.share.goToFamilyBtn}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {data.familyContacts.map((contact) => (
                <label
                  key={contact.id}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] flex items-center gap-3 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(contact.id)}
                    onChange={() => toggleContact(contact.id)}
                    className="w-5 h-5 accent-[#136F48] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-bold text-[#102A1D] truncate">
                      {contact.name}
                    </div>
                    <div className="text-xs text-[#476453] truncate" dir="ltr">
                      {[contact.email, contact.phone].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Text-Only Message Preview */}
        <div className="space-y-1.5">
          <div className="text-sm font-bold text-[#102A1D]">{t.share.messagePreviewLabel}</div>
          <div className="p-3.5 rounded-2xl bg-[#F7FAF8] border border-[#E3ECE6] text-sm text-[#1E3A2B] whitespace-pre-line max-h-40 overflow-y-auto leading-relaxed">
            {message}
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-2xl text-sm sm:text-base font-semibold ${
              feedback.type === 'ok'
                ? 'bg-[#DCFCE7] text-[#15803D]'
                : 'bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Primary Share Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={sendingEmail || !emailReady || selectedEmailContacts.length === 0}
            onClick={handleSendByEmail}
            className="min-h-[52px] px-4 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] disabled:opacity-50 text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {sendingEmail ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Mail className="w-5 h-5" />
            )}
            <span>{sendingEmail ? t.share.sendingEmailBtn : t.share.sendEmailBtn}</span>
          </button>

          {selectedWaContacts.length === 1 ? (
            <a
              href={buildWhatsAppUrl(selectedWaContacts[0].phone, message)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                logWhatsAppShare({
                  contact: selectedWaContacts[0],
                  type,
                  subjectLabel,
                });
                setFeedback({
                  type: 'ok',
                  text: t.share.whatsappLoggedNote.replace('{name}', selectedWaContacts[0].name),
                });
              }}
              className="min-h-[52px] px-4 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              <span>{t.share.sendWhatsAppBtn}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                if (selectedWaContacts.length === 0) {
                  setFeedback({ type: 'err', text: t.share.noPhoneSelectedErr });
                  return;
                }
                setShowWaPicker((v) => !v);
              }}
              className="min-h-[52px] px-4 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <MessageCircle className="w-5 h-5" />
              <span>{t.share.sendWhatsAppBtn}</span>
            </button>
          )}
        </div>

        {/* Per-Contact WhatsApp links when multiple contacts are selected */}
        {showWaPicker && selectedWaContacts.length > 1 && (
          <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-2.5">
            <div className="text-sm font-bold text-[#102A1D]">{t.share.whatsappPerContactLabel}</div>
            <div className="space-y-2">
              {selectedWaContacts.map((contact) => (
                <a
                  key={contact.id}
                  href={buildWhatsAppUrl(contact.phone, message)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    logWhatsAppShare({
                      contact,
                      type,
                      subjectLabel,
                    });
                    setFeedback({
                      type: 'ok',
                      text: t.share.whatsappLoggedNote.replace('{name}', contact.name),
                    });
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold flex items-center justify-between gap-2"
                >
                  <span>
                    {contact.name} ({contact.phone})
                  </span>
                  <MessageCircle className="w-4 h-4 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
