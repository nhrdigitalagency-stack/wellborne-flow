import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Check,
  CheckCircle2,
  ClipboardEdit,
  Clock,
  Loader2,
  Search,
  Users,
} from 'lucide-react';
import { EmptyState, TableSkeleton, UserAvatar } from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { upsertDailyWorkReport } from '../../services/reports/dailyWorkReportService';
import type { DailyWorkTaskSummary } from '../../types';
import { formatDateFR, formatTimestampFR, getTodayDoualaISO } from '../../utils/dateUtils';
import { matchesKeywords } from '../../utils/searchUtils';

export function DailyCheckinPage() {
  const { profile, orgSettings } = useAuth();
  const {
    myTasks,
    clients,
    teamDirectory,
    myDailyWorkReports,
    companyDailyWorkReports,
    dataReady,
  } = useWorkspace();
  const { showToast } = useToast();

  const todayISO = getTodayDoualaISO();
  const isManagerOrAdmin = profile?.role === 'manager' || profile?.role === 'admin';
  const checkinTimeLabel = orgSettings.dailyCheckinTime || '15:30';

  const [activeTab, setActiveTab] = useState<'my' | 'team'>('my');
  const [selectedDate, setSelectedDate] = useState(todayISO);

  // Formulaire personnel
  const [achievements, setAchievements] = useState('');
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [selectedClientNames, setSelectedClientNames] = useState<string[]>([]);
  const [customClientInput, setCustomClientInput] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextDayPlan, setNextDayPlan] = useState('');
  const [hoursSpent, setHoursSpent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Vue supervision équipe
  const [teamDate, setTeamDate] = useState(todayISO);
  const [teamQuery, setTeamQuery] = useState('');

  const existingReportForDate = useMemo(
    () => myDailyWorkReports.find((r) => r.localDate === selectedDate) || null,
    [myDailyWorkReports, selectedDate]
  );

  // Hydrater le formulaire lorsque la date sélectionnée ou le bilan existant change
  useEffect(() => {
    if (existingReportForDate) {
      setAchievements(existingReportForDate.achievements || '');
      setSelectedTaskIds((existingReportForDate.tasksWorked || []).map((t) => t.taskId));
      setSelectedClientNames(existingReportForDate.clientNames || []);
      setBlockers(existingReportForDate.blockers || '');
      setNextDayPlan(existingReportForDate.nextDayPlan || '');
      setHoursSpent(
        typeof existingReportForDate.hoursSpent === 'number'
          ? String(existingReportForDate.hoursSpent)
          : ''
      );
    } else {
      setAchievements('');
      // Pré-sélectionner les tâches actives du jour pour faciliter la saisie
      const todayActiveIds = myTasks
        .filter(
          (t) =>
            !t.deletedAt &&
            t.status !== 'cancelled' &&
            (t.status === 'in_progress' ||
              t.status === 'submitted' ||
              t.plannedDate === selectedDate ||
              t.dueAt === selectedDate)
        )
        .slice(0, 5)
        .map((t) => t.id);
      setSelectedTaskIds(todayActiveIds);
      setSelectedClientNames([]);
      setBlockers('');
      setNextDayPlan('');
      setHoursSpent('');
    }
  }, [existingReportForDate?.id, selectedDate]);

  const selectableTasks = useMemo(() => {
    return myTasks
      .filter((t) => !t.deletedAt && t.status !== 'cancelled')
      .sort((a, b) => {
        const aScore = a.status === 'in_progress' || a.plannedDate === selectedDate ? 0 : 1;
        const bScore = b.status === 'in_progress' || b.plannedDate === selectedDate ? 0 : 1;
        if (aScore !== bScore) return aScore - bScore;
        return (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0);
      });
  }, [myTasks, selectedDate]);

  const toggleTask = (taskId: string) => {
    setSelectedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const toggleClientName = (name: string) => {
    setSelectedClientNames((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  };

  const handleAddCustomClient = () => {
    const clean = customClientInput.trim();
    if (!clean) return;
    if (!selectedClientNames.includes(clean)) {
      setSelectedClientNames((prev) => [...prev, clean]);
    }
    setCustomClientInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!achievements.trim()) {
      showToast('Veuillez décrire ce que vous avez réalisé concrètement aujourd’hui.', 'error');
      return;
    }

    const tasksWorked: DailyWorkTaskSummary[] = selectableTasks
      .filter((t) => selectedTaskIds.includes(t.id))
      .map((t) => ({
        taskId: t.id,
        taskCode: t.taskCode || null,
        title: t.title,
        clientName: t.clientName || null,
      }));

    const parsedHours = hoursSpent.trim() ? Number(hoursSpent.replace(',', '.')) : null;

    setSubmitting(true);
    try {
      await upsertDailyWorkReport(profile, {
        localDate: selectedDate,
        achievements,
        tasksWorked,
        clientNames: selectedClientNames,
        blockers,
        nextDayPlan,
        hoursSpent: parsedHours !== null && Number.isFinite(parsedHours) ? parsedHours : null,
      });
      showToast(
        existingReportForDate
          ? `Bilan du ${formatDateFR(selectedDate)} mis à jour avec succès.`
          : `Bilan journalier du ${formatDateFR(selectedDate)} enregistré.`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du bilan.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Supervision équipe
  const activeMembers = useMemo(
    () =>
      teamDirectory
        .filter((u) => u.accountStatus === 'active')
        .sort((a, b) => a.firstName.localeCompare(b.firstName, 'fr')),
    [teamDirectory]
  );

  const teamReportsForDate = useMemo(() => {
    const reports = companyDailyWorkReports.filter((r) => r.localDate === teamDate);
    if (!teamQuery.trim()) return reports;
    return reports.filter((r) =>
      matchesKeywords(teamQuery, [
        r.userName,
        r.department,
        r.achievements,
        r.blockers,
        r.nextDayPlan,
        ...(r.clientNames || []),
        ...(r.tasksWorked || []).map((t) => `${t.taskCode || ''} ${t.title} ${t.clientName || ''}`),
      ])
    );
  }, [companyDailyWorkReports, teamDate, teamQuery]);

  const submittedUserIds = useMemo(
    () =>
      new Set(
        companyDailyWorkReports
          .filter((r) => r.localDate === teamDate)
          .map((r) => r.userId)
      ),
    [companyDailyWorkReports, teamDate]
  );

  const missingMembers = useMemo(
    () => activeMembers.filter((u) => !submittedUserIds.has(u.uid)),
    [activeMembers, submittedUserIds]
  );

  if (!dataReady) return <TableSkeleton rows={6} />;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold font-display text-[#172D4D] dark:text-slate-100">
            Bilan journalier des travaux ({checkinTimeLabel})
          </h1>
          <p className="text-sm text-[#667085] dark:text-slate-400 mt-0.5">
            Chaque jour à {checkinTimeLabel} (Africa/Douala), renseignez ce que vous avez réalisé
            concrètement et pour quels clients.
          </p>
        </div>

        {isManagerOrAdmin && (
          <div className="inline-flex items-center bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-1 self-start">
            <button
              type="button"
              onClick={() => setActiveTab('my')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                activeTab === 'my'
                  ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                  : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-slate-100'
              }`}
            >
              <ClipboardEdit className="w-3.5 h-3.5" />
              Mon bilan du jour
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('team')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                activeTab === 'team'
                  ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                  : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Équipe ({submittedUserIds.size}/{activeMembers.length})
            </button>
          </div>
        )}
      </div>

      {activeTab === 'my' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Formulaire principal */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-700/80">
              <div className="flex items-center gap-2.5">
                {existingReportForDate ? (
                  <CheckCircle2 className="w-5 h-5 text-[#16A36A] dark:text-emerald-400 shrink-0" />
                ) : (
                  <Clock className="w-5 h-5 text-[#D97706] dark:text-amber-400 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                    {existingReportForDate
                      ? `Bilan enregistré pour le ${formatDateFR(selectedDate)}`
                      : `Bilan à renseigner — ${formatDateFR(selectedDate)}`}
                  </p>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    {existingReportForDate
                      ? `Dernière mise à jour : ${formatTimestampFR(existingReportForDate.updatedAt)}`
                      : `Rappel automatique quotidien programmé à ${checkinTimeLabel}`}
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="checkin-date" className="sr-only">
                  Date du bilan
                </label>
                <input
                  id="checkin-date"
                  type="date"
                  max={todayISO}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || todayISO)}
                  className="px-3 py-1.5 text-xs font-mono-num bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="checkin-achievements"
                className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5"
              >
                Ce que j’ai accompli concrètement durant la journée *
              </label>
              <textarea
                id="checkin-achievements"
                required
                rows={5}
                maxLength={4000}
                value={achievements}
                onChange={(e) => setAchievements(e.target.value)}
                placeholder="Décrivez précisément les livrables produits, dossiers traités, réunions clients ou avancées techniques de la journée…"
                className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 placeholder:text-[#667085] dark:placeholder:text-slate-500"
              />
            </div>

            {/* Tâches concernées */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#172D4D] dark:text-slate-200">
                  Tâches / dossiers sur lesquels j’ai travaillé ({selectedTaskIds.length})
                </label>
                {selectedTaskIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTaskIds([])}
                    className="text-[11px] font-semibold text-[#3578C8] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Tout décocher
                  </button>
                )}
              </div>
              {selectableTasks.length === 0 ? (
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Aucune tâche active dans votre espace.
                </p>
              ) : (
                <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                  {selectableTasks.slice(0, 25).map((task) => {
                    const checked = selectedTaskIds.includes(task.id);
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => toggleTask(task.id)}
                        className={`w-full px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#EAF2FC]/70 dark:bg-[#172A45]'
                            : 'bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#3578C8] border-[#3578C8] text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {task.taskCode && (
                              <span className="text-[11px] font-mono-num font-bold text-[#3578C8] dark:text-blue-400">
                                {task.taskCode}
                              </span>
                            )}
                            {task.clientName && (
                              <span className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                                · {task.clientName}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-medium text-[#172D4D] dark:text-slate-100 truncate">
                            {task.title}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clients concernés */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200">
                Clients / dossiers traités aujourd’hui
              </label>
              {clients.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {clients.map((c) => {
                    const active = selectedClientNames.includes(c.name);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleClientName(c.name)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white border-[#172D4D] dark:border-[#3578C8]'
                            : 'bg-white dark:bg-[#0F172A] text-[#172D4D] dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Briefcase className="w-3 h-3" />
                        <span className="font-mono-num font-semibold">{c.code}</span>
                        <span>{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={customClientInput}
                  onChange={(e) => setCustomClientInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomClient();
                    }
                  }}
                  placeholder="Ajouter un autre client ou travail interne…"
                  className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddCustomClient}
                  className="px-3 py-2 text-xs font-semibold bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Ajouter
                </button>
              </div>
              {selectedClientNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedClientNames.map((cn) => (
                    <button
                      key={cn}
                      type="button"
                      onClick={() => toggleClientName(cn)}
                      className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#EAF2FC] dark:bg-[#172A45] text-[#172D4D] dark:text-blue-200 cursor-pointer"
                    >
                      {cn} ×
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="checkin-blockers"
                  className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5"
                >
                  Difficultés / points de blocage (optionnel)
                </label>
                <textarea
                  id="checkin-blockers"
                  rows={3}
                  maxLength={2000}
                  value={blockers}
                  onChange={(e) => setBlockers(e.target.value)}
                  placeholder="Éléments en attente d’un client, validations ou blocages techniques…"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="checkin-next"
                  className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5"
                >
                  Priorités pour la prochaine journée (optionnel)
                </label>
                <textarea
                  id="checkin-next"
                  rows={3}
                  maxLength={2000}
                  value={nextDayPlan}
                  onChange={(e) => setNextDayPlan(e.target.value)}
                  placeholder="Prochaines étapes prévues demain…"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-700/80">
              <div className="w-full sm:w-48">
                <label
                  htmlFor="checkin-hours"
                  className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5"
                >
                  Temps productif estimé (heures)
                </label>
                <input
                  id="checkin-hours"
                  type="number"
                  min={0}
                  max={24}
                  step={0.5}
                  value={hoursSpent}
                  onChange={(e) => setHoursSpent(e.target.value)}
                  placeholder="Ex. 7.5"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#16A36A] hover:bg-[#138a59] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {existingReportForDate ? 'Mettre à jour mon bilan' : 'Valider mon bilan journalier'}
                </span>
              </button>
            </div>
          </form>

          {/* Historique personnel récent */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-700/80">
                <h2 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                  Mes derniers bilans ({myDailyWorkReports.length})
                </h2>
              </div>
              {myDailyWorkReports.length === 0 ? (
                <div className="p-5 text-xs text-[#667085] dark:text-slate-400">
                  Aucun bilan journalier encore soumis. Remplissez celui d’aujourd’hui ci-contre.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                  {myDailyWorkReports.slice(0, 14).map((rep) => (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => setSelectedDate(rep.localDate)}
                      className={`w-full text-left px-4 py-3 hover:bg-[#F4F6FA]/70 dark:hover:bg-slate-800/40 cursor-pointer space-y-1.5 ${
                        rep.localDate === selectedDate ? 'bg-[#EAF2FC]/60 dark:bg-[#172A45]/60' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono-num font-bold text-[#172D4D] dark:text-slate-100">
                          {formatDateFR(rep.localDate)}
                        </span>
                        {typeof rep.hoursSpent === 'number' && (
                          <span className="font-mono-num text-[11px] text-[#3578C8] dark:text-blue-400">
                            {rep.hoursSpent}h
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#667085] dark:text-slate-300 line-clamp-2">
                        {rep.achievements}
                      </p>
                      {rep.clientNames && rep.clientNames.length > 0 && (
                        <p className="text-[11px] font-medium text-[#16A36A] dark:text-emerald-400 truncate">
                          Clients : {rep.clientNames.join(', ')}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : (
        /* Onglet supervision équipe (Managers & Admins) */
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label htmlFor="team-checkin-date" className="sr-only">
                  Date de supervision
                </label>
                <input
                  id="team-checkin-date"
                  type="date"
                  max={todayISO}
                  value={teamDate}
                  onChange={(e) => setTeamDate(e.target.value || todayISO)}
                  className="px-3 py-2 text-xs font-mono-num bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
                />
              </div>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={teamQuery}
                  onChange={(e) => setTeamQuery(e.target.value)}
                  placeholder="Filtrer par collaborateur, client, code…"
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono-num">
              <span className="text-[#16A36A] dark:text-emerald-400 font-semibold">
                {submittedUserIds.size} transmis
              </span>
              <span className="text-[#D97706] dark:text-amber-400 font-semibold">
                {missingMembers.length} en attente
              </span>
            </div>
          </div>

          {missingMembers.length > 0 && (
            <div className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-4">
              <p className="text-xs font-bold text-[#172D4D] dark:text-slate-100 mb-2">
                Collaborateurs n’ayant pas encore soumis leur bilan du {formatDateFR(teamDate)} ({missingMembers.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {missingMembers.map((m) => (
                  <span
                    key={m.uid}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-[#172D4D] dark:text-amber-200"
                  >
                    <UserAvatar firstName={m.firstName} lastName={m.lastName} photoURL={m.photoURL} size="sm" />
                    <span>
                      {m.firstName} {m.lastName}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {teamReportsForDate.length === 0 ? (
            <EmptyState
              title="Aucun bilan journalier soumis pour cette date"
              description={`Les bilans soumis par vos collaborateurs pour le ${formatDateFR(teamDate)} apparaîtront ici en temps réel.`}
            />
          ) : (
            <div className="space-y-4">
              {teamReportsForDate.map((rep) => (
                <article
                  key={rep.id}
                  className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                        {rep.userName}
                      </h3>
                      <p className="text-xs text-[#667085] dark:text-slate-400">
                        {rep.department || 'Équipe WELLBORNE'} · Enregistré le {formatTimestampFR(rep.updatedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {typeof rep.hoursSpent === 'number' && (
                        <span className="px-2.5 py-1 text-xs font-mono-num font-semibold rounded bg-[#F4F6FA] dark:bg-[#0F172A] text-[#172D4D] dark:text-slate-200">
                          {rep.hoursSpent}h travaillées
                        </span>
                      )}
                      {rep.clientNames && rep.clientNames.length > 0 && (
                        <span className="px-2.5 py-1 text-xs font-semibold rounded bg-[#EAF2FC] dark:bg-[#172A45] text-[#3578C8] dark:text-blue-300">
                          Clients : {rep.clientNames.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#667085] dark:text-slate-400 mb-1">
                      Réalisations concrètes de la journée
                    </p>
                    <p className="text-sm text-[#172D4D] dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {rep.achievements}
                    </p>
                  </div>

                  {rep.tasksWorked && rep.tasksWorked.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-[#667085] dark:text-slate-400 mb-1.5">
                        Tâches associées
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {rep.tasksWorked.map((t) => (
                          <Link
                            key={t.taskId}
                            to={`/taches/${t.taskId}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#0F172A] hover:border-[#3578C8] text-[#172D4D] dark:text-slate-200"
                          >
                            {t.taskCode && (
                              <span className="font-mono-num font-bold text-[#3578C8] dark:text-blue-400">
                                {t.taskCode}
                              </span>
                            )}
                            <span>{t.title}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {(rep.blockers || rep.nextDayPlan) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      {rep.blockers && (
                        <div className="p-3 rounded-lg bg-red-50/70 dark:bg-red-950/25 border border-red-200/70 dark:border-red-900/40 text-[#172D4D] dark:text-red-200">
                          <strong className="block mb-0.5 text-[#DC4545] dark:text-red-400">
                            Points de blocage :
                          </strong>
                          {rep.blockers}
                        </div>
                      )}
                      {rep.nextDayPlan && (
                        <div className="p-3 rounded-lg bg-[#F4F6FA] dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700/80 text-[#172D4D] dark:text-slate-200">
                          <strong className="block mb-0.5 text-[#3578C8] dark:text-blue-400">
                            Priorités lendemain :
                          </strong>
                          {rep.nextDayPlan}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
