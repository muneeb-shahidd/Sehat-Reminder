import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  HeartHandshake,
  Loader2,
  LogOut,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isValidEmailAddress } from '../services/storageService';

type AuthMode = 'signin' | 'signup' | 'forgot';

export const AuthScreen: React.FC = () => {
  const {
    lang,
    setLanguage,
    t,
    authStatus,
    authUserEmail,
    authNotice,
    dismissAuthNotice,
    signInWithEmailAction,
    signUpWithEmailAction,
    signInWithGoogleAction,
    sendPasswordResetAction,
    resendVerificationAction,
    checkEmailVerifiedAction,
    confirmGoogleConsentAction,
    signOutAction,
  } = useApp();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [googleConsentChecked, setGoogleConsentChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    setLocalSuccess(null);
    dismissAuthNotice();
  };

  const renderHeader = () => (
    <div className="flex items-center justify-between gap-3 mb-5">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-12 h-12 rounded-2xl bg-[#136F48] text-white flex items-center justify-center shrink-0">
          <HeartHandshake className="w-6 h-6" />
        </div>
        <div className="min-w-0">
          <h1
            className={`text-xl sm:text-2xl font-bold text-[#102A1D] truncate ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.appName}
          </h1>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setLanguage(lang === 'ur' ? 'en' : 'ur')}
        className="min-h-[48px] px-3.5 py-2 rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] text-[#102A1D] font-semibold text-sm flex items-center gap-2 hover:bg-[#EBF5EF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Globe className="w-4 h-4 text-[#136F48]" />
        <span>{t.switchLang}</span>
      </button>
    </div>
  );

  // 1. Blocked / Disabled Account Screen
  if (authStatus === 'blocked') {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#DCE6DF] rounded-3xl shadow-sm p-6 sm:p-8 space-y-5">
          {renderHeader()}
          <div className="p-5 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[#B91C1C] shrink-0 mt-0.5" />
            <p className="text-base font-bold text-[#991B1B] leading-relaxed">
              {t.auth.accountDisabledMsg}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutAction()}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            <span>{t.auth.backToSignIn}</span>
          </button>
        </div>
      </div>
    );
  }

  // 2. Verify Email Screen (Email/Password unverified)
  if (authStatus === 'verify_email') {
    const handleResend = async () => {
      setLocalError(null);
      setLocalSuccess(null);
      setBusy(true);
      try {
        const res = await resendVerificationAction();
        if (res.ok) {
          setLocalSuccess(t.auth.resendSentMsg);
        } else {
          setLocalError(res.message);
        }
      } finally {
        setBusy(false);
      }
    };

    const handleCheckVerified = async () => {
      setLocalError(null);
      setLocalSuccess(null);
      setBusy(true);
      try {
        const res = await checkEmailVerifiedAction();
        if (!res.ok) {
          setLocalError(res.message);
        }
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#DCE6DF] rounded-3xl shadow-sm p-6 sm:p-8 space-y-5">
          {renderHeader()}

          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EBF5EF] text-[#136F48] flex items-center justify-center">
            <MailCheck className="w-8 h-8" />
          </div>

          <div className="text-center space-y-2">
            <h2
              className={`text-xl font-bold text-[#102A1D] ${
                lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
              }`}
            >
              {t.auth.verifyTitle}
            </h2>
            <p className="text-base text-[#1E3A2B] leading-relaxed">
              {t.auth.verifyDesc.replace('{email}', authUserEmail || '')}
            </p>
          </div>

          {localSuccess && (
            <div className="p-3.5 rounded-2xl bg-[#DCFCE7] text-[#15803D] text-sm sm:text-base font-semibold">
              {localSuccess}
            </div>
          )}

          {localError && (
            <div className="p-3.5 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-sm sm:text-base font-semibold">
              {localError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckVerified}
              className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] disabled:opacity-60 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
              <span>{t.auth.iVerifiedBtn}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleResend}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#F7FAF8] hover:bg-[#EBF5EF] disabled:opacity-60 border border-[#DCE6DF] text-[#102A1D] text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-[#136F48]" />
              <span>{t.auth.resendBtn}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void signOutAction()}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-white hover:bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-base font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.auth.signOutBtn}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. First-time Google Consent Screen
  if (authStatus === 'needs_consent') {
    const handleConfirmGoogleConsent = async (e: React.FormEvent) => {
      e.preventDefault();
      setLocalError(null);
      if (!googleConsentChecked) {
        setLocalError(t.auth.errConsentRequired);
        return;
      }
      setBusy(true);
      try {
        const res = await confirmGoogleConsentAction();
        if (!res.ok) {
          setLocalError(res.message);
        }
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#DCE6DF] rounded-3xl shadow-sm p-6 sm:p-8 space-y-5">
          {renderHeader()}

          <div className="space-y-2">
            <h2
              className={`text-xl font-bold text-[#102A1D] ${
                lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
              }`}
            >
              {t.auth.googleConsentTitle}
            </h2>
            <p className="text-sm sm:text-base text-[#476453]">
              {t.auth.googleConsentDesc.replace('{email}', authUserEmail || '')}
            </p>
          </div>

          <form onSubmit={handleConfirmGoogleConsent} className="space-y-4">
            <label className="min-h-[48px] p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={googleConsentChecked}
                onChange={(e) => setGoogleConsentChecked(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-[#136F48] shrink-0"
              />
              <span className="text-sm text-[#1E3A2B] leading-relaxed">{t.auth.consentLabel}</span>
            </label>

            {localError && (
              <div className="p-3.5 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-sm font-semibold">
                {localError}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] disabled:opacity-60 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 className="w-5 h-5 animate-spin" />}
              <span>{t.auth.googleConsentBtn}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void signOutAction()}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-white hover:bg-[#F7FAF8] border border-[#DCE6DF] text-[#476453] text-base font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.auth.signOutBtn}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 4. Sign In / Sign Up / Forgot Password Screen
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    dismissAuthNotice();

    if (!isValidEmailAddress(email)) {
      setLocalError(t.auth.errEmailRequired);
      return;
    }
    if (!password) {
      setLocalError(t.auth.errPasswordMin8);
      return;
    }

    setBusy(true);
    try {
      const res = await signInWithEmailAction(email, password);
      if (!res.ok) setLocalError(res.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    dismissAuthNotice();

    if (!name.trim()) {
      setLocalError(t.auth.errNameRequired);
      return;
    }
    if (!isValidEmailAddress(email)) {
      setLocalError(t.auth.errEmailRequired);
      return;
    }
    if (password.length < 8) {
      setLocalError(t.auth.errPasswordMin8);
      return;
    }
    if (!consentChecked) {
      setLocalError(t.auth.errConsentRequired);
      return;
    }

    setBusy(true);
    try {
      const res = await signUpWithEmailAction({ name, email, password });
      if (!res.ok) setLocalError(res.message);
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    dismissAuthNotice();

    if (!isValidEmailAddress(email)) {
      setLocalError(t.auth.errEmailRequired);
      return;
    }

    setBusy(true);
    try {
      const res = await sendPasswordResetAction(email);
      if (res.ok) {
        setLocalSuccess(t.auth.resetSentMsg);
      } else {
        setLocalError(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setLocalError(null);
    setLocalSuccess(null);
    dismissAuthNotice();
    setBusy(true);
    try {
      const res = await signInWithGoogleAction();
      if (!res.ok) setLocalError(res.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-[#DCE6DF] rounded-3xl shadow-sm p-5 sm:p-8 space-y-5">
        {renderHeader()}

        <div className="space-y-1">
          <h2
            className={`text-lg sm:text-xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.auth.welcomeTitle}
          </h2>
          <p className="text-sm sm:text-base text-[#476453] leading-relaxed">
            {t.auth.welcomeSubtitle}
          </p>
        </div>

        {/* Mode Switcher */}
        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF]">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`min-h-[48px] px-3 py-2 rounded-xl text-base font-bold transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-[#136F48] text-white'
                  : 'text-[#476453] hover:text-[#102A1D]'
              }`}
            >
              {t.auth.signInTab}
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`min-h-[48px] px-3 py-2 rounded-xl text-base font-bold transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#136F48] text-white'
                  : 'text-[#476453] hover:text-[#102A1D]'
              }`}
            >
              {t.auth.signUpTab}
            </button>
          </div>
        )}

        {(authNotice || localError) && (
          <div className="p-3.5 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-sm sm:text-base font-semibold">
            {localError || authNotice}
          </div>
        )}

        {localSuccess && (
          <div className="p-3.5 rounded-2xl bg-[#DCFCE7] text-[#15803D] text-sm sm:text-base font-semibold">
            {localSuccess}
          </div>
        )}

        {mode === 'forgot' ? (
          <form onSubmit={handleForgot} className="space-y-4">
            <h3 className="text-lg font-bold text-[#102A1D]">{t.auth.forgotTab}</h3>
            <div>
              <label htmlFor="auth-forgot-email" className="block text-sm font-semibold text-[#102A1D] mb-1.5">
                {t.auth.emailLabel}
              </label>
              <input
                id="auth-forgot-email"
                type="email"
                dir="ltr"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.auth.emailPlaceholder}
                className="w-full min-h-[50px] px-4 py-3 rounded-2xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] disabled:opacity-60 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 className="w-5 h-5 animate-spin" />}
              <span>{busy ? t.auth.working : t.auth.resetPasswordBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#F7FAF8] hover:bg-[#EBF5EF] border border-[#DCE6DF] text-[#102A1D] text-base font-semibold cursor-pointer"
            >
              {t.auth.backToSignIn}
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={mode === 'signin' ? handleSignIn : handleSignUp} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="block text-sm font-semibold text-[#102A1D] mb-1.5">
                    {t.auth.fullNameLabel} *
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t.auth.fullNamePlaceholder}
                    className="w-full min-h-[50px] px-4 py-3 rounded-2xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-sm font-semibold text-[#102A1D] mb-1.5">
                  {t.auth.emailLabel} *
                </label>
                <input
                  id="auth-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.auth.emailPlaceholder}
                  className="w-full min-h-[50px] px-4 py-3 rounded-2xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-sm font-semibold text-[#102A1D] mb-1.5">
                  {t.auth.passwordLabel} *
                </label>
                <div className="relative flex items-center">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t.auth.passwordPlaceholder}
                    className="w-full min-h-[50px] ps-4 pe-14 py-3 rounded-2xl border border-[#CBD8CF] bg-white text-base text-[#102A1D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                    className="absolute end-1 min-h-[48px] min-w-[48px] rounded-xl text-[#476453] hover:text-[#102A1D] flex items-center justify-center cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              {mode === 'signin' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="min-h-[48px] px-2 text-sm font-bold text-[#136F48] hover:underline cursor-pointer"
                  >
                    {t.auth.forgotPasswordLink}
                  </button>
                </div>
              )}

              {mode === 'signup' && (
                <label className="min-h-[48px] p-3.5 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="w-5 h-5 mt-0.5 accent-[#136F48] shrink-0"
                  />
                  <span className="text-sm text-[#1E3A2B] leading-relaxed">
                    {t.auth.consentLabel}
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] disabled:opacity-60 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 className="w-5 h-5 animate-spin" />}
                <span>
                  {busy
                    ? t.auth.working
                    : mode === 'signin'
                    ? t.auth.signInBtn
                    : t.auth.signUpBtn}
                </span>
              </button>
            </form>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-[#DCE6DF]" />
              <span className="text-xs font-bold uppercase text-[#476453]">
                {t.auth.orDivider}
              </span>
              <div className="flex-1 h-px bg-[#DCE6DF]" />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-white hover:bg-[#F7FAF8] disabled:opacity-60 border-2 border-[#DCE6DF] text-[#102A1D] text-base font-bold flex items-center justify-center gap-3 cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.14H1.02v3.14C3.05 21.2 7.24 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.03 14.03c-.25-.74-.39-1.54-.39-2.36s.14-1.62.39-2.36V6.17H1.02C.37 7.47 0 8.95 0 10.5s.37 3.03 1.02 4.33l4.01-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.79 0 3.4.62 4.67 1.82l3.5-3.5C18.07 1.19 15.3 0 12 0 7.24 0 3.05 2.8 1.02 6.83l4.01 3.14C6.01 6.94 8.76 4.75 12 4.75z"
                />
              </svg>
              <span>{t.auth.continueGoogleBtn}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
