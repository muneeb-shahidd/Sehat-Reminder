import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Language } from '../types';
import { addDaysLocal, getLocalTodayStr } from '../utils/dateUtils';
import { clearOfflineQueue, enqueue, type QueueHandlerResult } from './offlineQueueService';

export const APP_VERSION = '2.4.0';

export type ClientPlatform = 'android' | 'ios' | 'desktop';

export interface UserUsageCounts {
  medicinesAdded: number;
  reportsAnalyzed: number;
  dosesTaken: number;
  dosesMissed: number;
  familyAlertsSent: number;
}

export interface FirestoreUserRecord {
  uid: string;
  name: string;
  email: string;
  createdAt: Date | null;
  lastLoginAt: Date | null;
  lastActiveAt: Date | null;
  loginCount: number;
  language: Language;
  platform: ClientPlatform;
  installedPwa: boolean;
  appVersion: string;
  consentAt: Date | null;
  blocked: boolean;
  counts: UserUsageCounts;
}

export interface CachedAuthProfile {
  uid: string;
  name: string;
  email: string;
  emailVerified: boolean;
  consentAccepted: boolean;
  blocked: boolean;
  cachedAt: string;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const AUTH_CACHE_KEY = 'sehat_v2_auth_cache';
const PENDING_CONSENT_KEY = 'sehat_v2_pending_consent';
const LAST_ACTIVE_DAY_PREFIX = 'sehat_v2_last_active_';

const app: FirebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);

void setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[Firebase] Failed to set browserLocalPersistence:', err);
});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function isOfflineOrTransientError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const code = (error as { code?: string })?.code ?? '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'auth/network-request-failed' ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('unavailable') ||
    msg.includes('failed to fetch')
  );
}

export function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'permission-denied' ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

export function detectPlatform(): ClientPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  return 'desktop';
}

export function isInstalledPwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function safeFirestoreName(rawName: string | null | undefined, email: string | null | undefined): string {
  const trimmed = (rawName ?? '').trim();
  if (trimmed.length >= 1) return trimmed.slice(0, 100);
  const localPart = (email ?? '').split('@')[0]?.trim();
  if (localPart && localPart.length >= 1) return localPart.slice(0, 100);
  return 'Patient';
}

function parseTimestamp(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: unknown }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate();
    } catch {
      return null;
    }
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const dt = new Date(val);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

function mapUserDoc(uid: string, raw: DocumentData): FirestoreUserRecord {
  const countsRaw = (raw.counts && typeof raw.counts === 'object' ? raw.counts : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return {
    uid,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Patient',
    email: typeof raw.email === 'string' ? raw.email : '',
    createdAt: parseTimestamp(raw.createdAt),
    lastLoginAt: parseTimestamp(raw.lastLoginAt),
    lastActiveAt: parseTimestamp(raw.lastActiveAt),
    loginCount: Math.max(1, num(raw.loginCount)),
    language: raw.language === 'ur' ? 'ur' : 'en',
    platform: raw.platform === 'android' || raw.platform === 'ios' ? raw.platform : 'desktop',
    installedPwa: Boolean(raw.installedPwa),
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : APP_VERSION,
    consentAt: parseTimestamp(raw.consentAt),
    blocked: Boolean(raw.blocked),
    counts: {
      medicinesAdded: num(countsRaw.medicinesAdded),
      reportsAnalyzed: num(countsRaw.reportsAnalyzed),
      dosesTaken: num(countsRaw.dosesTaken),
      dosesMissed: num(countsRaw.dosesMissed),
      familyAlertsSent: num(countsRaw.familyAlertsSent),
    },
  };
}

// ---------- Local Offline Auth Cache & Consent Helpers ----------

export function readCachedAuthProfile(): CachedAuthProfile | null {
  try {
    const raw = window.localStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAuthProfile>;
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.email !== 'string') return null;
    return {
      uid: parsed.uid,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      email: parsed.email,
      emailVerified: Boolean(parsed.emailVerified),
      consentAccepted: Boolean(parsed.consentAccepted),
      blocked: Boolean(parsed.blocked),
      cachedAt: typeof parsed.cachedAt === 'string' ? parsed.cachedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveCachedAuthProfile(profile: CachedAuthProfile): void {
  try {
    window.localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function clearCachedAuthProfile(): void {
  try {
    window.localStorage.removeItem(AUTH_CACHE_KEY);
  } catch {
    // Ignore
  }
}

export function savePendingConsentFlag(uid: string): void {
  try {
    window.localStorage.setItem(PENDING_CONSENT_KEY, JSON.stringify({ uid, at: new Date().toISOString() }));
  } catch {
    // Ignore
  }
}

export function hasPendingConsentForUid(uid: string): boolean {
  try {
    const raw = window.localStorage.getItem(PENDING_CONSENT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { uid?: string };
    return parsed?.uid === uid;
  } catch {
    return false;
  }
}

export function clearPendingConsentFlag(): void {
  try {
    window.localStorage.removeItem(PENDING_CONSENT_KEY);
  } catch {
    // Ignore
  }
}

function getLastActiveDayLocal(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${LAST_ACTIVE_DAY_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

function setLastActiveDayLocal(uid: string, dateStr: string): void {
  try {
    window.localStorage.setItem(`${LAST_ACTIVE_DAY_PREFIX}${uid}`, dateStr);
  } catch {
    // Ignore
  }
}

// ---------- Firebase Auth Operations & Friendly Errors ----------

export function subscribeToAuthState(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signUpWithEmail(params: {
  name: string;
  email: string;
  password: string;
}): Promise<User> {
  const cleanName = params.name.trim();
  const cleanEmail = params.email.trim();
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
  }
  savePendingConsentFlag(cred.user.uid);
  await sendEmailVerification(cred.user);
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('auth/user-not-found');
  await sendEmailVerification(user);
}

export async function reloadCurrentUser(): Promise<User | null> {
  const user = auth.currentUser;
  if (!user) return null;
  await reload(user);
  return auth.currentUser;
}

export async function signOutUser(): Promise<void> {
  clearCachedAuthProfile();
  await signOut(auth);
}

export function getAuthProviderIds(user: User | null): string[] {
  if (!user) return [];
  return user.providerData.map((p) => p.providerId);
}

export async function deleteCurrentUserAccount(reauthPassword?: string): Promise<{
  ok: boolean;
  requiresReauth?: boolean;
  error?: unknown;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, error: new Error('No signed-in user') };
  }

  try {
    if (reauthPassword !== undefined) {
      if (!user.email) throw new Error('Missing email for reauthentication');
      const credential = EmailAuthProvider.credential(user.email, reauthPassword);
      await reauthenticateWithCredential(user, credential);
    }

    // Delete Firestore metadata & activity before deleting Auth user so security rules still authorize owner
    await deleteUserFirestoreData(user.uid);
    await deleteUser(user);
    clearCachedAuthProfile();
    clearPendingConsentFlag();
    clearOfflineQueue();
    return { ok: true };
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/requires-recent-login') {
      return { ok: false, requiresReauth: true, error: err };
    }
    return { ok: false, error: err };
  }
}

export async function reauthenticateGoogleForDeletion(): Promise<{
  ok: boolean;
  error?: unknown;
}> {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: new Error('No signed-in user') };
  try {
    await reauthenticateWithPopup(user, googleProvider);
    await deleteUserFirestoreData(user.uid);
    await deleteUser(user);
    clearCachedAuthProfile();
    clearPendingConsentFlag();
    clearOfflineQueue();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
}

export function mapAuthErrorMessage(err: unknown, lang: Language): string {
  const code = (err as { code?: string })?.code ?? '';
  const msg = err instanceof Error ? err.message : String(err);

  if (lang === 'ur') {
    switch (code) {
      case 'auth/invalid-email':
        return 'براہ کرم درست ای میل ایڈریس درج کریں۔';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'ای میل یا پاس ورڈ غلط ہے۔ براہ کرم دوبارہ چیک کریں۔';
      case 'auth/email-already-in-use':
        return 'اس ای میل پر پہلے سے اکاؤنٹ موجود ہے۔ براہ کرم سائن ان کریں۔';
      case 'auth/weak-password':
        return 'پاس ورڈ کم از کم 8 حروف کا ہونا چاہیے۔';
      case 'auth/network-request-failed':
        return 'انٹرنیٹ دستیاب نہیں ہے۔ براہ کرم کنکشن چیک کریں۔';
      case 'auth/popup-closed-by-user':
        return 'گوگل سائن ان مکمل ہونے سے پہلے بند کر دیا گیا۔';
      case 'auth/popup-blocked':
        return 'براؤزر نے سائن ان ونڈو روک دی ہے۔ براہ کرم پاپ اپ کی اجازت دیں۔';
      case 'auth/too-many-requests':
        return 'بہت زیادہ کوششیں کی گئیں۔ براہ کرم تھوڑی دیر بعد دوبارہ کوشش کریں۔';
      case 'auth/operation-not-allowed':
        return 'ای میل/پاس ورڈ سائن ان Firebase Console میں فعال نہیں ہے۔ براہ کرم گوگل سے جاری رکھیں یا Firebase Console میں Email/Password فعال کریں۔';
      case 'auth/requires-recent-login':
        return 'حفاظت کے لیے براہ کرم اپنا اکاؤنٹ حذف کرنے سے پہلے دوبارہ تصدیق کریں۔';
      default:
        if (msg.toLowerCase().includes('network')) {
          return 'انٹرنیٹ دستیاب نہیں ہے۔ براہ کرم کنکشن چیک کریں۔';
        }
        return 'سائن ان میں مسئلہ آیا۔ براہ کرم دوبارہ کوشش کریں۔';
    }
  }

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 8 characters long.';
    case 'auth/network-request-failed':
      return 'No internet connection. Please check your network and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in Firebase Console yet. Enable Email/Password in Firebase Authentication or continue with Google.';
    case 'auth/requires-recent-login':
      return 'For your security, please verify your login again before deleting your account.';
    default:
      if (msg.toLowerCase().includes('network')) {
        return 'No internet connection. Please check your network and try again.';
      }
      return 'Authentication failed. Please try again.';
  }
}

// ---------- Firestore Minimal User & Activity Tracking ----------

export async function fetchOwnUserProfile(uid: string): Promise<{
  exists: boolean;
  blocked: boolean;
  record: FirestoreUserRecord | null;
}> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      return { exists: false, blocked: false, record: null };
    }
    const record = mapUserDoc(uid, snap.data());
    return { exists: true, blocked: record.blocked, record };
  } catch (error) {
    if (isOfflineOrTransientError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createOwnUserProfile(params: {
  uid: string;
  name: string;
  email: string;
  language: Language;
}): Promise<void> {
  const path = `users/${params.uid}`;
  const cleanName = safeFirestoreName(params.name, params.email);
  const cleanEmail = params.email.trim();
  try {
    await setDoc(doc(db, 'users', params.uid), {
      name: cleanName,
      email: cleanEmail,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
      loginCount: 1,
      language: params.language,
      platform: detectPlatform(),
      installedPwa: isInstalledPwa(),
      appVersion: APP_VERSION,
      consentAt: serverTimestamp(),
      blocked: false,
      counts: {
        medicinesAdded: 0,
        reportsAnalyzed: 0,
        dosesTaken: 0,
        dosesMissed: 0,
        familyAlertsSent: 0,
      },
    });
  } catch (error) {
    if (isOfflineOrTransientError(error)) throw error;
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function applyUserLogin(uid: string, name: string, language: Language): Promise<QueueHandlerResult> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return 'retry';
  }
  const path = `users/${uid}`;
  try {
    const existing = await getDoc(doc(db, 'users', uid));
    if (!existing.exists()) {
      await createOwnUserProfile({
        uid,
        name,
        email: auth.currentUser.email || '',
        language,
      });
      return 'ok';
    }
    if (existing.data().blocked === true) {
      return 'drop';
    }
    await updateDoc(doc(db, 'users', uid), {
      name: safeFirestoreName(name, auth.currentUser.email),
      lastLoginAt: serverTimestamp(),
      loginCount: increment(1),
      language,
      platform: detectPlatform(),
      installedPwa: isInstalledPwa(),
      appVersion: APP_VERSION,
    });
    return 'ok';
  } catch (error) {
    if (isOfflineOrTransientError(error)) return 'retry';
    if (isPermissionDeniedError(error)) {
      console.error('[Firebase] Permission denied on applyUserLogin:', error);
      return 'drop';
    }
    return 'retry';
  }
}

async function applyDailyActive(uid: string, dateStr: string): Promise<QueueHandlerResult> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return 'retry';
  }
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      return 'retry';
    }
    if (userSnap.data().blocked === true) {
      return 'drop';
    }

    const activityId = `${dateStr}_${uid}`;
    const actRef = doc(db, 'activity', activityId);
    const actSnap = await getDoc(actRef);
    if (!actSnap.exists()) {
      await setDoc(actRef, { uid, date: dateStr });
    }
    await updateDoc(userRef, {
      lastActiveAt: serverTimestamp(),
      platform: detectPlatform(),
      installedPwa: isInstalledPwa(),
      appVersion: APP_VERSION,
    });
    setLastActiveDayLocal(uid, dateStr);
    return 'ok';
  } catch (error) {
    if (isOfflineOrTransientError(error)) return 'retry';
    if (isPermissionDeniedError(error)) {
      console.error('[Firebase] Permission denied on applyDailyActive:', error);
      return 'drop';
    }
    return 'retry';
  }
}

async function applyIncrementCounts(
  uid: string,
  deltas: Partial<UserUsageCounts>
): Promise<QueueHandlerResult> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return 'retry';
  }
  const updates: Record<string, unknown> = {};
  if (typeof deltas.medicinesAdded === 'number' && deltas.medicinesAdded > 0) {
    updates['counts.medicinesAdded'] = increment(Math.floor(deltas.medicinesAdded));
  }
  if (typeof deltas.reportsAnalyzed === 'number' && deltas.reportsAnalyzed > 0) {
    updates['counts.reportsAnalyzed'] = increment(Math.floor(deltas.reportsAnalyzed));
  }
  if (typeof deltas.dosesTaken === 'number' && deltas.dosesTaken > 0) {
    updates['counts.dosesTaken'] = increment(Math.floor(deltas.dosesTaken));
  }
  if (typeof deltas.dosesMissed === 'number' && deltas.dosesMissed > 0) {
    updates['counts.dosesMissed'] = increment(Math.floor(deltas.dosesMissed));
  }
  if (typeof deltas.familyAlertsSent === 'number' && deltas.familyAlertsSent > 0) {
    updates['counts.familyAlertsSent'] = increment(Math.floor(deltas.familyAlertsSent));
  }

  if (Object.keys(updates).length === 0) return 'ok';

  try {
    await updateDoc(doc(db, 'users', uid), updates);
    return 'ok';
  } catch (error) {
    if (isOfflineOrTransientError(error)) return 'retry';
    if (isPermissionDeniedError(error)) {
      console.error('[Firebase] Permission denied on applyIncrementCounts:', error);
      return 'drop';
    }
    return 'retry';
  }
}

async function applyUpdateUserMeta(
  uid: string,
  meta: { name?: string; language?: Language }
): Promise<QueueHandlerResult> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return 'retry';
  }
  const updates: Record<string, unknown> = {};
  if (typeof meta.name === 'string' && meta.name.trim()) {
    updates.name = safeFirestoreName(meta.name, auth.currentUser.email);
  }
  if (meta.language === 'en' || meta.language === 'ur') {
    updates.language = meta.language;
  }
  if (Object.keys(updates).length === 0) return 'ok';

  try {
    await updateDoc(doc(db, 'users', uid), updates);
    return 'ok';
  } catch (error) {
    if (isOfflineOrTransientError(error)) return 'retry';
    if (isPermissionDeniedError(error)) return 'drop';
    return 'retry';
  }
}

export function getFirebaseQueueHandlers() {
  return {
    user_login: (payload: Record<string, unknown>) =>
      applyUserLogin(
        String(payload.uid ?? ''),
        String(payload.name ?? ''),
        payload.language === 'ur' ? 'ur' : 'en'
      ),
    user_daily_active: (payload: Record<string, unknown>) =>
      applyDailyActive(String(payload.uid ?? ''), String(payload.dateStr ?? getLocalTodayStr())),
    user_increment_counts: (payload: Record<string, unknown>) =>
      applyIncrementCounts(
        String(payload.uid ?? ''),
        (payload.deltas as Partial<UserUsageCounts>) ?? {}
      ),
    user_update_meta: (payload: Record<string, unknown>) =>
      applyUpdateUserMeta(String(payload.uid ?? ''), {
        name: typeof payload.name === 'string' ? payload.name : undefined,
        language: payload.language === 'ur' || payload.language === 'en' ? payload.language : undefined,
      }),
  };
}

export function enqueueUserLoginSync(uid: string, name: string, language: Language, sessionKey: string): void {
  enqueue(`login_${uid}_${sessionKey}`, 'user_login', { uid, name, language });
}

export function enqueueDailyActiveSync(uid: string): void {
  const today = getLocalTodayStr();
  if (getLastActiveDayLocal(uid) === today) return;
  enqueue(`active_${uid}_${today}`, 'user_daily_active', { uid, dateStr: today });
}

export function enqueueUsageIncrement(
  uid: string | null | undefined,
  eventId: string,
  deltas: Partial<UserUsageCounts>
): void {
  if (!uid) return;
  enqueue(`inc_${uid}_${eventId}`, 'user_increment_counts', { uid, deltas });
}

export function enqueueUserMetaUpdate(
  uid: string | null | undefined,
  meta: { name?: string; language?: Language }
): void {
  if (!uid) return;
  enqueue(`meta_${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'user_update_meta', {
    uid,
    ...meta,
  });
}

export async function deleteUserFirestoreData(uid: string): Promise<void> {
  const activityPath = 'activity';
  try {
    while (true) {
      const actQuery = query(collection(db, activityPath), where('uid', '==', uid), limit(250));
      const actSnap = await getDocs(actQuery);
      if (actSnap.empty) break;
      await Promise.all(actSnap.docs.map((d) => deleteDoc(d.ref)));
      if (actSnap.docs.length < 250) break;
    }
  } catch (error) {
    if (isOfflineOrTransientError(error)) throw error;
    handleFirestoreError(error, OperationType.DELETE, activityPath);
  }

  const userPath = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    if (isOfflineOrTransientError(error)) throw error;
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
}

// ---------- Admin Panel Queries ----------

export interface DailySeriesPoint {
  date: string;
  count: number;
}

export interface AdminDashboardSummary {
  totalUsers: number;
  newToday: number;
  new7Days: number;
  activeToday: number;
  active7Days: number;
  installedPwaPercent: number;
  enCount: number;
  urCount: number;
  platformCounts: Record<ClientPlatform, number>;
  dailySignups30d: DailySeriesPoint[];
  dailyActive14d: DailySeriesPoint[];
}

export type AdminSortField =
  | 'createdAt'
  | 'lastActiveAt'
  | 'name'
  | 'email'
  | 'loginCount'
  | 'platform'
  | 'language'
  | 'blocked'
  | 'counts.medicinesAdded'
  | 'counts.reportsAnalyzed'
  | 'counts.dosesTaken'
  | 'counts.dosesMissed'
  | 'counts.familyAlertsSent';

export async function fetchAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  const todayStr = getLocalTodayStr();
  const date7dAgoStr = addDaysLocal(todayStr, -6);
  const date14dAgoStr = addDaysLocal(todayStr, -13);
  const date30dAgoStr = addDaysLocal(todayStr, -29);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const startOf7d = new Date(startOfToday);
  startOf7d.setDate(startOf7d.getDate() - 6);

  let totalUsers = 0;
  let newToday = 0;
  let new7Days = 0;
  let activeToday = 0;
  let active7Days = 0;
  let pwaCount = 0;
  let enCount = 0;
  let urCount = 0;
  const platformCounts: Record<ClientPlatform, number> = {
    android: 0,
    ios: 0,
    desktop: 0,
  };

  const signupMap = new Map<string, number>();
  for (let i = 29; i >= 0; i--) {
    signupMap.set(addDaysLocal(todayStr, -i), 0);
  }

  const dauMap = new Map<string, Set<string>>();
  for (let i = 13; i >= 0; i--) {
    dauMap.set(addDaysLocal(todayStr, -i), new Set());
  }

  try {
    const usersColl = collection(db, 'users');
    const [totalCountSnap, newTodaySnap, new7dSnap, activeTodaySnap] = await Promise.all([
      getCountFromServer(usersColl),
      getCountFromServer(query(usersColl, where('createdAt', '>=', Timestamp.fromDate(startOfToday)))),
      getCountFromServer(query(usersColl, where('createdAt', '>=', Timestamp.fromDate(startOf7d)))),
      getCountFromServer(query(collection(db, 'activity'), where('date', '==', todayStr))),
    ]);

    totalUsers = totalCountSnap.data().count;
    newToday = newTodaySnap.data().count;
    new7Days = new7dSnap.data().count;
    activeToday = activeTodaySnap.data().count;

    // Fetch bounded users snapshot for breakdowns & 30d signup chart
    const usersSnap = await getDocs(query(usersColl, orderBy('createdAt', 'desc'), limit(1000)));
    for (const docSnap of usersSnap.docs) {
      const rec = mapUserDoc(docSnap.id, docSnap.data());
      if (rec.installedPwa) pwaCount++;
      if (rec.language === 'ur') urCount++;
      else enCount++;
      platformCounts[rec.platform] = (platformCounts[rec.platform] || 0) + 1;

      if (rec.createdAt) {
        const createdDay = getLocalTodayStr(rec.createdAt);
        if (createdDay >= date30dAgoStr && signupMap.has(createdDay)) {
          signupMap.set(createdDay, (signupMap.get(createdDay) ?? 0) + 1);
        }
      }
    }

    // Fetch 14-day daily active markers
    const actSnap = await getDocs(
      query(
        collection(db, 'activity'),
        where('date', '>=', date14dAgoStr),
        orderBy('date', 'asc'),
        limit(5000)
      )
    );
    const active7dUids = new Set<string>();
    for (const docSnap of actSnap.docs) {
      const d = docSnap.data();
      const dateStr = typeof d.date === 'string' ? d.date : '';
      const uid = typeof d.uid === 'string' ? d.uid : '';
      if (!dateStr || !uid) continue;
      if (dauMap.has(dateStr)) {
        dauMap.get(dateStr)!.add(uid);
      }
      if (dateStr >= date7dAgoStr) {
        active7dUids.add(uid);
      }
    }
    active7Days = active7dUids.size;

    const sampledUsersCount = usersSnap.docs.length;
    const installedPwaPercent =
      sampledUsersCount > 0 ? Math.round((pwaCount / sampledUsersCount) * 100) : 0;

    return {
      totalUsers,
      newToday,
      new7Days,
      activeToday,
      active7Days,
      installedPwaPercent,
      enCount,
      urCount,
      platformCounts,
      dailySignups30d: Array.from(signupMap.entries()).map(([date, count]) => ({ date, count })),
      dailyActive14d: Array.from(dauMap.entries()).map(([date, set]) => ({
        date,
        count: set.size,
      })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users|activity');
  }
}

export async function fetchAdminUsersPage(params: {
  sortField: AdminSortField;
  sortDir: 'asc' | 'desc';
  cursorDoc?: QueryDocumentSnapshot<DocumentData> | null;
  pageSize?: number;
  searchQuery?: string;
}): Promise<{
  users: FirestoreUserRecord[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const { sortField, sortDir, cursorDoc = null, pageSize = 25, searchQuery = '' } = params;
  const trimmedSearch = searchQuery.trim().toLowerCase();

  try {
    const usersColl = collection(db, 'users');
    if (trimmedSearch) {
      // Bounded scan for client-side substring search on name/email
      const snap = await getDocs(
        query(usersColl, orderBy(sortField, sortDir), limit(500))
      );
      const matched = snap.docs
        .map((d) => mapUserDoc(d.id, d.data()))
        .filter(
          (u) =>
            u.name.toLowerCase().includes(trimmedSearch) ||
            u.email.toLowerCase().includes(trimmedSearch)
        );
      return {
        users: matched,
        lastDoc: null,
        hasMore: false,
      };
    }

    const q = cursorDoc
      ? query(usersColl, orderBy(sortField, sortDir), startAfter(cursorDoc), limit(pageSize + 1))
      : query(usersColl, orderBy(sortField, sortDir), limit(pageSize + 1));

    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      users: pageDocs.map((d) => mapUserDoc(d.id, d.data())),
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchAdminUsersForCsvExport(params: {
  sortField: AdminSortField;
  sortDir: 'asc' | 'desc';
  searchQuery?: string;
}): Promise<FirestoreUserRecord[]> {
  const trimmedSearch = (params.searchQuery ?? '').trim().toLowerCase();
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), orderBy(params.sortField, params.sortDir), limit(1000))
    );
    const all = snap.docs.map((d) => mapUserDoc(d.id, d.data()));
    if (!trimmedSearch) return all;
    return all.filter(
      (u) =>
        u.name.toLowerCase().includes(trimmedSearch) ||
        u.email.toLowerCase().includes(trimmedSearch)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminSetUserBlocked(targetUid: string, blocked: boolean): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), { blocked });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteUserData(targetUid: string): Promise<void> {
  await deleteUserFirestoreData(targetUid);
}
