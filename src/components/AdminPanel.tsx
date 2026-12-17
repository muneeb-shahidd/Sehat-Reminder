import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import {
  adminDeleteUserData,
  adminSetUserBlocked,
  fetchAdminDashboardSummary,
  fetchAdminUsersForCsvExport,
  fetchAdminUsersPage,
  isPermissionDeniedError,
  type AdminDashboardSummary,
  type AdminSortField,
  type FirestoreUserRecord,
} from '../services/firebaseService';
import { getLocalTodayStr } from '../utils/dateUtils';

function formatShortDate(dt: Date | null, lang: 'en' | 'ur'): string {
  if (!dt) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-PK', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

function escapeCsvCell(val: string | number | boolean): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const AdminPanel: React.FC<{ onExitAdmin: () => void }> = ({ onExitAdmin }) => {
  const { lang, setLanguage, t, isAdmin, authStatus } = useApp();

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [users, setUsers] = useState<FirestoreUserRecord[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [sortField, setSortField] = useState<AdminSortField>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [pageIndex, setPageIndex] = useState(0);
  const [cursorStack, setCursorStack] = useState<Array<QueryDocumentSnapshot<DocumentData> | null>>([
    null,
  ]);
  const [nextCursor, setNextCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [selectedUser, setSelectedUser] = useState<FirestoreUserRecord | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(false);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [drawerMsg, setDrawerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadSummary = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingDashboard(true);
    setErrorMsg(null);
    try {
      const res = await fetchAdminDashboardSummary();
      setSummary(res);
    } catch (err) {
      setErrorMsg(
        isPermissionDeniedError(err) ? t.admin.permissionError : t.admin.loadError
      );
    } finally {
      setLoadingDashboard(false);
    }
  }, [isAdmin, t.admin.loadError, t.admin.permissionError]);

  const loadUsersPage = useCallback(
    async (
      targetPageIdx: number,
      cursor: QueryDocumentSnapshot<DocumentData> | null,
      field: AdminSortField,
      dir: 'asc' | 'desc',
      search: string
    ) => {
      if (!isAdmin) return;
      setLoadingUsers(true);
      setErrorMsg(null);
      try {
        const res = await fetchAdminUsersPage({
          sortField: field,
          sortDir: dir,
          cursorDoc: cursor,
          pageSize: 25,
          searchQuery: search,
        });
        setUsers(res.users);
        setNextCursor(res.lastDoc);
        setHasMore(res.hasMore);
        setPageIndex(targetPageIdx);
      } catch (err) {
        setErrorMsg(
          isPermissionDeniedError(err) ? t.admin.permissionError : t.admin.loadError
        );
      } finally {
        setLoadingUsers(false);
      }
    },
    [isAdmin, t.admin.loadError, t.admin.permissionError]
  );

  useEffect(() => {
    if (!isAdmin || authStatus !== 'authenticated') return;
    void loadSummary();
    setCursorStack([null]);
    void loadUsersPage(0, null, sortField, sortDir, appliedSearch);
  }, [isAdmin, authStatus, loadSummary, loadUsersPage, sortField, sortDir, appliedSearch]);

  // Wait for auth initialization if still loading
  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-lg font-bold text-[#136F48]">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span>{t.common.loading}</span>
        </div>
      </div>
    );
  }

  // Strict admin check on #admin
  if (!isAdmin || authStatus !== 'authenticated') {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#DCE6DF] rounded-3xl shadow-sm p-6 sm:p-8 space-y-5 text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h1
            className={`text-2xl font-bold text-[#102A1D] ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.admin.accessDeniedTitle}
          </h1>
          <p className="text-base text-[#476453] leading-relaxed">{t.admin.accessDeniedDesc}</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={onExitAdmin}
              className="flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>{t.admin.backToApp}</span>
            </button>
            <button
              type="button"
              onClick={() => setLanguage(lang === 'ur' ? 'en' : 'ur')}
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] text-[#102A1D] text-base font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Globe className="w-4 h-4 text-[#136F48]" />
              <span>{t.switchLang}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSort = (field: AdminSortField) => {
    setCursorStack([null]);
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'name' || field === 'email' ? 'asc' : 'desc');
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCursorStack([null]);
    setAppliedSearch(searchInput.trim());
  };

  const handleNextPage = () => {
    if (!hasMore || !nextCursor || loadingUsers) return;
    const nextIdx = pageIndex + 1;
    setCursorStack((prev) => {
      const copy = [...prev];
      copy[nextIdx] = nextCursor;
      return copy;
    });
    void loadUsersPage(nextIdx, nextCursor, sortField, sortDir, appliedSearch);
  };

  const handlePrevPage = () => {
    if (pageIndex <= 0 || loadingUsers) return;
    const prevIdx = pageIndex - 1;
    const prevCursor = cursorStack[prevIdx] ?? null;
    void loadUsersPage(prevIdx, prevCursor, sortField, sortDir, appliedSearch);
  };

  const handleRefresh = () => {
    void loadSummary();
    setCursorStack([null]);
    void loadUsersPage(0, null, sortField, sortDir, appliedSearch);
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setErrorMsg(null);
    try {
      const rows = await fetchAdminUsersForCsvExport({
        sortField,
        sortDir,
        searchQuery: appliedSearch,
      });
      const headers = [
        'UID',
        'Name',
        'Email',
        'Signed Up',
        'Last Active',
        'Logins',
        'Platform',
        'Language',
        'Installed PWA',
        'Blocked',
        'Medicines Added',
        'Reports Analyzed',
        'Doses Taken',
        'Doses Missed',
        'Family Alerts Sent',
      ];
      const lines = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((u) =>
          [
            u.uid,
            u.name,
            u.email,
            u.createdAt ? u.createdAt.toISOString() : '',
            u.lastActiveAt ? u.lastActiveAt.toISOString() : '',
            u.loginCount,
            u.platform,
            u.language,
            u.installedPwa ? 'Yes' : 'No',
            u.blocked ? 'Blocked' : 'Active',
            u.counts.medicinesAdded,
            u.counts.reportsAnalyzed,
            u.counts.dosesTaken,
            u.counts.dosesMissed,
            u.counts.familyAlertsSent,
          ]
            .map(escapeCsvCell)
            .join(',')
        ),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sehat-users-${getLocalTodayStr()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(
        isPermissionDeniedError(err) ? t.admin.permissionError : t.admin.loadError
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleToggleBlock = async (user: FirestoreUserRecord) => {
    setDrawerBusy(true);
    setDrawerMsg(null);
    const nextBlocked = !user.blocked;
    try {
      await adminSetUserBlocked(user.uid, nextBlocked);
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, blocked: nextBlocked } : u))
      );
      setSelectedUser((curr) => (curr?.uid === user.uid ? { ...curr, blocked: nextBlocked } : curr));
      setDrawerMsg({ type: 'ok', text: t.admin.drawerUpdatedOk });
    } catch (err) {
      setDrawerMsg({
        type: 'err',
        text: isPermissionDeniedError(err) ? t.admin.permissionError : t.admin.drawerActionErr,
      });
    } finally {
      setDrawerBusy(false);
    }
  };

  const handleDeleteUserData = async (user: FirestoreUserRecord) => {
    setDrawerBusy(true);
    setDrawerMsg(null);
    try {
      await adminDeleteUserData(user.uid);
      setUsers((prev) => prev.filter((u) => u.uid !== user.uid));
      setSelectedUser(null);
      setConfirmDeleteUser(false);
      void loadSummary();
    } catch (err) {
      setDrawerMsg({
        type: 'err',
        text: isPermissionDeniedError(err) ? t.admin.permissionError : t.admin.drawerActionErr,
      });
    } finally {
      setDrawerBusy(false);
    }
  };

  const maxSignup = Math.max(1, ...(summary?.dailySignups30d.map((d) => d.count) ?? [1]));
  const maxDau = Math.max(1, ...(summary?.dailyActive14d.map((d) => d.count) ?? [1]));

  const sortColumns: Array<{ key: AdminSortField; label: string }> = [
    { key: 'name', label: t.admin.colName },
    { key: 'email', label: t.admin.colEmail },
    { key: 'createdAt', label: t.admin.colSignedUp },
    { key: 'lastActiveAt', label: t.admin.colLastActive },
    { key: 'loginCount', label: t.admin.colLogins },
    { key: 'platform', label: t.admin.colPlatform },
    { key: 'language', label: t.admin.colLanguage },
    { key: 'blocked', label: t.admin.colStatus },
    { key: 'counts.medicinesAdded', label: t.admin.colMedicines },
    { key: 'counts.reportsAnalyzed', label: t.admin.colReports },
    { key: 'counts.dosesTaken', label: t.admin.colTaken },
    { key: 'counts.dosesMissed', label: t.admin.colMissed },
    { key: 'counts.familyAlertsSent', label: t.admin.colAlerts },
  ];

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#102A1D] pb-12 overflow-x-hidden">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#DCE6DF]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onExitAdmin}
              className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#F7FAF8] hover:bg-[#EBF5EF] border border-[#DCE6DF] text-[#102A1D] text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-[#136F48]" />
              <span>{t.admin.backToApp}</span>
            </button>
            <h1
              className={`text-lg sm:text-xl font-bold text-[#136F48] ${
                lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
              }`}
            >
              {t.admin.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLanguage(lang === 'ur' ? 'en' : 'ur')}
              className="min-h-[48px] px-3.5 py-2 rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] hover:bg-[#EBF5EF] text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Globe className="w-4 h-4 text-[#136F48]" />
              <span>{t.switchLang}</span>
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={loadingDashboard || loadingUsers}
              className="min-h-[48px] px-3.5 py-2 rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] hover:bg-[#EBF5EF] text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 text-[#136F48] ${
                  loadingDashboard || loadingUsers ? 'animate-spin' : ''
                }`}
              />
              <span>{t.admin.refreshBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportCsv()}
              disabled={exportingCsv}
              className="min-h-[48px] px-4 py-2 rounded-xl bg-[#136F48] hover:bg-[#0E5A3A] text-white text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {exportingCsv ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{t.admin.exportCsvBtn}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-5 space-y-6">
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-base font-bold">
            {errorMsg}
          </div>
        )}

        {/* KPI Cards */}
        {loadingDashboard && !summary ? (
          <div className="bg-white border border-[#DCE6DF] rounded-3xl p-6 flex items-center justify-center gap-3 text-base font-semibold text-[#136F48]">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>{t.admin.loading}</span>
          </div>
        ) : (
          summary && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">{t.admin.kpiTotalUsers}</div>
                  <div className="text-2xl font-bold text-[#102A1D] tabular-nums">
                    {summary.totalUsers}
                  </div>
                </div>
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">{t.admin.kpiNewToday}</div>
                  <div className="text-2xl font-bold text-[#136F48] tabular-nums">
                    {summary.newToday}
                  </div>
                </div>
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">{t.admin.kpiNew7Days}</div>
                  <div className="text-2xl font-bold text-[#102A1D] tabular-nums">
                    {summary.new7Days}
                  </div>
                </div>
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">{t.admin.kpiActiveToday}</div>
                  <div className="text-2xl font-bold text-[#136F48] tabular-nums">
                    {summary.activeToday}
                  </div>
                </div>
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">{t.admin.kpiActive7Days}</div>
                  <div className="text-2xl font-bold text-[#102A1D] tabular-nums">
                    {summary.active7Days}
                  </div>
                </div>
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">{t.admin.kpiPwaRate}</div>
                  <div className="text-2xl font-bold text-[#136F48] tabular-nums">
                    {summary.installedPwaPercent}%
                  </div>
                </div>
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">
                    {t.admin.kpiLanguageSplit}
                  </div>
                  <div className="text-sm sm:text-base font-bold text-[#102A1D] tabular-nums">
                    EN: {summary.enCount} · UR: {summary.urCount}
                  </div>
                </div>
                <div className="bg-white border border-[#DCE6DF] rounded-2xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#476453]">
                    {t.admin.kpiPlatformSplit}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-[#102A1D] tabular-nums">
                    Android: {summary.platformCounts.android} · iOS: {summary.platformCounts.ios} ·
                    Desk: {summary.platformCounts.desktop}
                  </div>
                </div>
              </div>

              {/* Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* 30-day Signups */}
                <div className="bg-white border border-[#DCE6DF] rounded-3xl p-4 sm:p-5 space-y-3">
                  <h2 className="text-base font-bold text-[#102A1D]">{t.admin.chartSignups30d}</h2>
                  <div className="h-36 flex items-end gap-1 pt-4">
                    {summary.dailySignups30d.map((pt) => {
                      const heightPct = Math.max(4, Math.round((pt.count / maxSignup) * 100));
                      return (
                        <div
                          key={pt.date}
                          title={`${pt.date}: ${pt.count}`}
                          className="flex-1 flex flex-col items-center justify-end h-full group"
                        >
                          <div
                            className="w-full rounded-t bg-[#136F48]/80 group-hover:bg-[#136F48] transition-all"
                            style={{ height: `${pt.count === 0 ? 4 : heightPct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-xs text-[#476453] tabular-nums">
                    <span>{summary.dailySignups30d[0]?.date.slice(5)}</span>
                    <span>
                      {summary.dailySignups30d[summary.dailySignups30d.length - 1]?.date.slice(5)}
                    </span>
                  </div>
                </div>

                {/* 14-day DAU */}
                <div className="bg-white border border-[#DCE6DF] rounded-3xl p-4 sm:p-5 space-y-3">
                  <h2 className="text-base font-bold text-[#102A1D]">{t.admin.chartDau14d}</h2>
                  <div className="h-36 flex items-end gap-1.5 pt-4">
                    {summary.dailyActive14d.map((pt) => {
                      const heightPct = Math.max(4, Math.round((pt.count / maxDau) * 100));
                      return (
                        <div
                          key={pt.date}
                          title={`${pt.date}: ${pt.count}`}
                          className="flex-1 flex flex-col items-center justify-end h-full gap-1 group"
                        >
                          <span className="text-[10px] font-bold text-[#476453] tabular-nums">
                            {pt.count > 0 ? pt.count : ''}
                          </span>
                          <div
                            className="w-full rounded-t bg-[#0E7490]/80 group-hover:bg-[#0E7490] transition-all"
                            style={{ height: `${pt.count === 0 ? 4 : heightPct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-xs text-[#476453] tabular-nums">
                    <span>{summary.dailyActive14d[0]?.date.slice(5)}</span>
                    <span>
                      {summary.dailyActive14d[summary.dailyActive14d.length - 1]?.date.slice(5)}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )
        )}

        {/* Users Table Card */}
        <div className="bg-white border border-[#DCE6DF] rounded-3xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#102A1D] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#136F48]" />
              <span>{t.admin.usersTitle}</span>
            </h2>

            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-72">
                <Search className="w-4 h-4 text-[#476453] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    if (!e.target.value.trim() && appliedSearch) {
                      setCursorStack([null]);
                      setAppliedSearch('');
                    }
                  }}
                  placeholder={t.admin.searchPlaceholder}
                  className="w-full min-h-[48px] ps-10 pe-3 py-2 rounded-xl border border-[#CBD8CF] bg-[#F7FAF8] text-sm text-[#102A1D]"
                />
              </div>
              <button
                type="submit"
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#136F48] text-white text-sm font-bold cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>
          </div>

          {loadingUsers ? (
            <div className="py-10 flex items-center justify-center gap-2 text-base font-semibold text-[#136F48]">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>{t.admin.loading}</span>
            </div>
          ) : users.length === 0 ? (
            <div className="py-10 text-center text-base text-[#476453]">{t.admin.emptyUsers}</div>
          ) : (
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-sm text-start border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-[#DCE6DF] text-[#476453]">
                    {sortColumns.map((col) => (
                      <th key={col.key} className="py-2 px-2 font-bold whitespace-nowrap text-start">
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className="min-h-[48px] inline-flex items-center gap-1 hover:text-[#136F48] cursor-pointer"
                        >
                          <span>{col.label}</span>
                          <ArrowDownUp
                            className={`w-3.5 h-3.5 ${
                              sortField === col.key ? 'text-[#136F48]' : 'opacity-40'
                            }`}
                          />
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3ECE6]">
                  {users.map((u) => (
                    <tr
                      key={u.uid}
                      onClick={() => {
                        setSelectedUser(u);
                        setConfirmDeleteUser(false);
                        setDrawerMsg(null);
                      }}
                      className="hover:bg-[#EBF5EF]/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-2 font-bold text-[#102A1D] whitespace-nowrap">
                        {u.name}
                      </td>
                      <td className="py-3 px-2 text-[#1E3A2B] whitespace-nowrap" dir="ltr">
                        {u.email}
                      </td>
                      <td className="py-3 px-2 text-[#476453] tabular-nums whitespace-nowrap">
                        {formatShortDate(u.createdAt, lang)}
                      </td>
                      <td className="py-3 px-2 text-[#476453] tabular-nums whitespace-nowrap">
                        {formatShortDate(u.lastActiveAt, lang)}
                      </td>
                      <td className="py-3 px-2 font-semibold tabular-nums">{u.loginCount}</td>
                      <td className="py-3 px-2 uppercase text-xs font-semibold text-[#476453]">
                        {u.platform}
                      </td>
                      <td className="py-3 px-2 uppercase text-xs font-semibold text-[#476453]">
                        {u.language}
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap">
                        {u.blocked ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#FEE2E2] text-[#B91C1C] text-xs font-bold">
                            {t.admin.statusBlocked}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#DCFCE7] text-[#15803D] text-xs font-bold">
                            {t.admin.statusActive}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2 tabular-nums font-semibold">
                        {u.counts.medicinesAdded}
                      </td>
                      <td className="py-3 px-2 tabular-nums font-semibold">
                        {u.counts.reportsAnalyzed}
                      </td>
                      <td className="py-3 px-2 tabular-nums font-semibold">
                        {u.counts.dosesTaken}
                      </td>
                      <td className="py-3 px-2 tabular-nums font-semibold">
                        {u.counts.dosesMissed}
                      </td>
                      <td className="py-3 px-2 tabular-nums font-semibold">
                        {u.counts.familyAlertsSent}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {!appliedSearch && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E3ECE6]">
              <button
                type="button"
                disabled={pageIndex === 0 || loadingUsers}
                onClick={handlePrevPage}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#F7FAF8] hover:bg-[#EBF5EF] disabled:opacity-40 border border-[#DCE6DF] text-sm font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{t.admin.prevPage}</span>
              </button>

              <span className="text-sm font-bold text-[#476453] tabular-nums">
                {t.admin.pageLabel.replace('{page}', String(pageIndex + 1))}
              </span>

              <button
                type="button"
                disabled={!hasMore || loadingUsers}
                onClick={handleNextPage}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#F7FAF8] hover:bg-[#EBF5EF] disabled:opacity-40 border border-[#DCE6DF] text-sm font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <span>{t.admin.nextPage}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </main>

      {/* User Detail Drawer / Modal */}
      {selectedUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0D2318]/60 backdrop-blur-sm flex items-end sm:items-center justify-end"
        >
          <div className="w-full sm:max-w-md h-[88vh] sm:h-full bg-white rounded-t-3xl sm:rounded-none border-s border-[#DCE6DF] overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E3ECE6]">
              <h3 className="text-xl font-bold text-[#102A1D]">{t.admin.drawerTitle}</h3>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                aria-label={t.admin.close}
                className="min-h-[48px] min-w-[48px] rounded-xl bg-[#F7FAF8] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#EBF5EF] border border-[#C6DFCF] text-xs sm:text-sm text-[#134E34] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#136F48]" />
              <span>{t.admin.drawerPrivacyNote}</span>
            </div>

            <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF] space-y-2 text-sm">
              <div className="text-lg font-bold text-[#102A1D]">{selectedUser.name}</div>
              <div className="text-[#476453] break-all" dir="ltr">
                {selectedUser.email}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                <div>
                  <span className="text-[#476453]">{t.admin.colSignedUp}: </span>
                  <span className="font-bold">{formatShortDate(selectedUser.createdAt, lang)}</span>
                </div>
                <div>
                  <span className="text-[#476453]">{t.admin.colLastActive}: </span>
                  <span className="font-bold">
                    {formatShortDate(selectedUser.lastActiveAt, lang)}
                  </span>
                </div>
                <div>
                  <span className="text-[#476453]">{t.admin.colLogins}: </span>
                  <span className="font-bold tabular-nums">{selectedUser.loginCount}</span>
                </div>
                <div>
                  <span className="text-[#476453]">{t.admin.colPlatform}: </span>
                  <span className="font-bold uppercase">
                    {selectedUser.platform} · {selectedUser.language}
                  </span>
                </div>
                <div>
                  <span className="text-[#476453]">PWA: </span>
                  <span className="font-bold">{selectedUser.installedPwa ? 'Yes' : 'No'}</span>
                </div>
                <div>
                  <span className="text-[#476453]">{t.admin.colStatus}: </span>
                  <span
                    className={`font-bold ${
                      selectedUser.blocked ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {selectedUser.blocked ? t.admin.statusBlocked : t.admin.statusActive}
                  </span>
                </div>
              </div>
            </div>

            {/* 5 Usage Counters */}
            <div className="grid grid-cols-2 gap-2.5 text-center">
              <div className="p-3 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF]">
                <div className="text-xs text-[#476453]">{t.admin.colMedicines}</div>
                <div className="text-xl font-bold tabular-nums">
                  {selectedUser.counts.medicinesAdded}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF]">
                <div className="text-xs text-[#476453]">{t.admin.colReports}</div>
                <div className="text-xl font-bold tabular-nums">
                  {selectedUser.counts.reportsAnalyzed}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF]">
                <div className="text-xs text-[#476453]">{t.admin.colTaken}</div>
                <div className="text-xl font-bold text-[#15803D] tabular-nums">
                  {selectedUser.counts.dosesTaken}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF]">
                <div className="text-xs text-[#476453]">{t.admin.colMissed}</div>
                <div className="text-xl font-bold text-[#B91C1C] tabular-nums">
                  {selectedUser.counts.dosesMissed}
                </div>
              </div>
              <div className="col-span-2 p-3 rounded-2xl bg-[#F7FAF8] border border-[#DCE6DF]">
                <div className="text-xs text-[#476453]">{t.admin.colAlerts}</div>
                <div className="text-xl font-bold tabular-nums">
                  {selectedUser.counts.familyAlertsSent}
                </div>
              </div>
            </div>

            {drawerMsg && (
              <div
                className={`p-3.5 rounded-2xl text-sm font-semibold ${
                  drawerMsg.type === 'ok'
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FEE2E2] text-[#991B1B]'
                }`}
              >
                {drawerMsg.text}
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-[#E3ECE6]">
              <button
                type="button"
                disabled={drawerBusy}
                onClick={() => void handleToggleBlock(selectedUser)}
                className={`w-full min-h-[48px] px-4 py-3 rounded-2xl text-base font-bold flex items-center justify-center gap-2 cursor-pointer ${
                  selectedUser.blocked
                    ? 'bg-[#136F48] hover:bg-[#0E5A3A] text-white'
                    : 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#9A5B13]'
                }`}
              >
                {drawerBusy ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : selectedUser.blocked ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Ban className="w-5 h-5" />
                )}
                <span>
                  {selectedUser.blocked ? t.admin.drawerUnblockBtn : t.admin.drawerBlockBtn}
                </span>
              </button>

              {!confirmDeleteUser ? (
                <button
                  type="button"
                  disabled={drawerBusy}
                  onClick={() => setConfirmDeleteUser(true)}
                  className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] text-base font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-5 h-5" />
                  <span>{t.admin.drawerDeleteBtn}</span>
                </button>
              ) : (
                <div className="p-4 rounded-2xl bg-[#FEE2E2] space-y-3">
                  <p className="text-xs sm:text-sm font-semibold text-[#991B1B] leading-relaxed">
                    {t.admin.drawerDeleteConfirm.replace('{email}', selectedUser.email)}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={drawerBusy}
                      onClick={() => void handleDeleteUserData(selectedUser)}
                      className="flex-1 min-h-[48px] px-3 py-2 rounded-xl bg-[#B91C1C] text-white text-sm font-bold cursor-pointer"
                    >
                      {t.admin.drawerDeleteYes}
                    </button>
                    <button
                      type="button"
                      disabled={drawerBusy}
                      onClick={() => setConfirmDeleteUser(false)}
                      className="flex-1 min-h-[48px] px-3 py-2 rounded-xl bg-white text-[#102A1D] text-sm font-semibold cursor-pointer"
                    >
                      {t.medicines.form.cancel}
                    </button>
                  </div>
                </div>
              )}

              <p className="text-xs text-[#476453] leading-relaxed">
                {t.admin.drawerAuthConsoleNote}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
