import React, { useEffect, useState } from 'react';
import { BellRing, Loader2, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { updateOrganizationSettings } from '../../services/auth/authService';
import {
  runDailyCheckin15h30NotificationCycle,
  runManualDailyReminders,
  runTomorrowPlanning20hNotificationCycle,
  runUnsettledTasks21hNotificationCycle,
} from '../../services/notifications/notificationService';
import { getTodayDoualaISO } from '../../utils/dateUtils';

export function AdminSettingsPage() {
  const { profile, orgSettings, isBootstrapAdmin } = useAuth();
  const { publishedTasks, myTasks, teamDirectory, companyDailyWorkReports } = useWorkspace();
  const { showToast } = useToast();

  const [companyName, setCompanyName] = useState(orgSettings.companyName);
  const [timezone, setTimezone] = useState(orgSettings.timezone);
  const [reminderTime, setReminderTime] = useState(orgSettings.reminderTime);
  const [dailyCheckinTime, setDailyCheckinTime] = useState(
    orgSettings.dailyCheckinTime || '15:30'
  );
  const [unsettledReminderTime, setUnsettledReminderTime] = useState(
    orgSettings.unsettledReminderTime || '21:00'
  );
  const [requireAdminActivation, setRequireAdminActivation] = useState(
    orgSettings.requireAdminActivation
  );
  const [requirePersonalTaskApproval, setRequirePersonalTaskApproval] = useState(
    orgSettings.requirePersonalTaskApproval
  );
  const [weeklyReportDay, setWeeklyReportDay] = useState<'monday' | 'sunday'>(
    orgSettings.weeklyReportDay
  );
  const [weeklyReportTime, setWeeklyReportTime] = useState(orgSettings.weeklyReportTime);
  const [saving, setSaving] = useState(false);
  const [runningReminder, setRunningReminder] = useState(false);
  const [runningTomorrowPlanReminder, setRunningTomorrowPlanReminder] = useState(false);
  const [runningCheckinReminder, setRunningCheckinReminder] = useState(false);
  const [runningUnsettledReminder, setRunningUnsettledReminder] = useState(false);

  useEffect(() => {
    setCompanyName(orgSettings.companyName);
    setTimezone(orgSettings.timezone);
    setReminderTime(orgSettings.reminderTime);
    setDailyCheckinTime(orgSettings.dailyCheckinTime || '15:30');
    setUnsettledReminderTime(orgSettings.unsettledReminderTime || '21:00');
    setRequireAdminActivation(orgSettings.requireAdminActivation);
    setRequirePersonalTaskApproval(orgSettings.requirePersonalTaskApproval);
    setWeeklyReportDay(orgSettings.weeklyReportDay);
    setWeeklyReportTime(orgSettings.weeklyReportTime);
  }, [orgSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await updateOrganizationSettings(profile, {
        companyName,
        timezone,
        reminderTime,
        dailyCheckinTime,
        unsettledReminderTime,
        requireAdminActivation,
        requirePersonalTaskApproval,
        weeklyReportDay,
        weeklyReportTime,
      });
      showToast('Paramètres globaux de l’entreprise enregistrés.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur d’enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunReminders = async () => {
    setRunningReminder(true);
    try {
      const mergedMap = new Map(publishedTasks.map((t) => [t.id, t]));
      myTasks.forEach((t) => mergedMap.set(t.id, t));
      const usersMap = new Map(
        teamDirectory.map((u) => [
          u.uid,
          { firstName: u.firstName, accountStatus: u.accountStatus },
        ])
      );
      const res = await runManualDailyReminders(Array.from(mergedMap.values()), usersMap);
      showToast(
        `Rappel exécuté : ${res.sentUsers} collaborateur(s) notifié(s), ${res.reminderTasksCount} tâche(s) rappelée(s), ${res.skippedDuplicates} doublon(s) évité(s).`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur d’exécution des rappels', 'error');
    } finally {
      setRunningReminder(false);
    }
  };

  const handleRunUnsettledReminders = async () => {
    if (!profile) return;
    setRunningUnsettledReminder(true);
    try {
      const mergedMap = new Map(publishedTasks.map((t) => [t.id, t]));
      myTasks.forEach((t) => mergedMap.set(t.id, t));
      const res = await runUnsettledTasks21hNotificationCycle({
        tasks: Array.from(mergedMap.values()),
        directoryUsers: teamDirectory,
        actorUid: profile.uid,
        isAdminActor: Boolean(profile.role === 'admin' || isBootstrapAdmin),
        isManual: true,
      });
      showToast(
        `Contrôle 21h00 exécuté : ${res.sentRecipients} destinataire(s) notifié(s), ${res.notifiedTasksCount} tâche(s) non soldée(s) du jour transmise(s), ${res.skippedDuplicates} doublon(s) évité(s).`,
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur d’exécution du rappel 21h00',
        'error'
      );
    } finally {
      setRunningUnsettledReminder(false);
    }
  };

  const handleRunCheckinReminders = async () => {
    if (!profile) return;
    setRunningCheckinReminder(true);
    try {
      const todayISO = getTodayDoualaISO();
      const submittedIds = new Set(
        companyDailyWorkReports.filter((r) => r.localDate === todayISO).map((r) => r.userId)
      );
      const res = await runDailyCheckin15h30NotificationCycle({
        directoryUsers: teamDirectory,
        submittedUserIdsToday: submittedIds,
        actorUid: profile.uid,
        isAdminActor: Boolean(profile.role === 'admin' || isBootstrapAdmin),
        isManual: true,
      });
      showToast(
        `Notification 15h30 envoyée : ${res.sentRecipients} collaborateur(s) notifié(s).`,
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur d’envoi du rappel 15h30',
        'error'
      );
    } finally {
      setRunningCheckinReminder(false);
    }
  };

  const handleRunTomorrowPlanReminders = async () => {
    if (!profile) return;
    setRunningTomorrowPlanReminder(true);
    try {
      const mergedMap = new Map(publishedTasks.map((t) => [t.id, t]));
      myTasks.forEach((t) => mergedMap.set(t.id, t));
      const res = await runTomorrowPlanning20hNotificationCycle({
        tasks: Array.from(mergedMap.values()),
        directoryUsers: teamDirectory,
        actorUid: profile.uid,
        isAdminActor: Boolean(profile.role === 'admin' || isBootstrapAdmin),
        isManual: true,
      });
      showToast(
        `Notification 20h00 (tâches de demain) envoyée : ${res.sentRecipients} collaborateur(s) notifié(s).`,
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur d’envoi du rappel 20h00',
        'error'
      );
    } finally {
      setRunningTomorrowPlanReminder(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold font-display text-[#172D4D] dark:text-slate-100">
          Paramètres généraux de l’entreprise
        </h1>
        <p className="text-sm text-[#667085] dark:text-slate-400 mt-0.5">
          Configurez l’heure des rappels quotidiens, la génération des rapports hebdomadaires et le contrôle d’activation des comptes.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="org-name" className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5">
              Nom de l’entreprise *
            </label>
            <input
              id="org-name"
              type="text"
              required
              maxLength={120}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="org-tz" className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5">
              Fuseau horaire de référence
            </label>
            <input
              id="org-tz"
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg font-mono-num text-[#172D4D] dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label htmlFor="org-checkin-rem" className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5">
              Bilan journalier (15h30)
            </label>
            <input
              id="org-checkin-rem"
              type="time"
              value={dailyCheckinTime}
              onChange={(e) => setDailyCheckinTime(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg font-mono-num text-[#172D4D] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="org-rem" className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5">
              Planif. lendemain (20h00)
            </label>
            <input
              id="org-rem"
              type="time"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg font-mono-num text-[#172D4D] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="org-unsettled-rem" className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5">
              Rappel non soldées (21h00)
            </label>
            <input
              id="org-unsettled-rem"
              type="time"
              value={unsettledReminderTime}
              onChange={(e) => setUnsettledReminderTime(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg font-mono-num text-[#172D4D] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="org-rep-day" className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5">
              Jour rapport hebdomadaire
            </label>
            <select
              id="org-rep-day"
              value={weeklyReportDay}
              onChange={(e) => setWeeklyReportDay(e.target.value as 'monday' | 'sunday')}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A] text-[#172D4D] dark:text-slate-100"
            >
              <option value="monday">Lundi</option>
              <option value="sunday">Dimanche</option>
            </select>
          </div>
          <div>
            <label htmlFor="org-rep-time" className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5">
              Heure rapport hebdomadaire
            </label>
            <input
              id="org-rep-time"
              type="time"
              value={weeklyReportTime}
              onChange={(e) => setWeeklyReportTime(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg font-mono-num text-[#172D4D] dark:text-slate-100"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <label className="flex items-start gap-3 text-sm text-[#172D4D] dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={requireAdminActivation}
              onChange={(e) => setRequireAdminActivation(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[#3578C8]"
            />
            <span>
              <strong>Exiger l’activation administrateur</strong> pour les nouvelles inscriptions
              publiques avant l’accès à l’espace commun (recommandé).
            </span>
          </label>

          <label className="flex items-start gap-3 text-sm text-[#172D4D] dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={requirePersonalTaskApproval}
              onChange={(e) => setRequirePersonalTaskApproval(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[#3578C8]"
            />
            <span>
              Exiger une validation hiérarchique pour les tâches personnelles (les missions attribuées exigent toujours une validation).
            </span>
          </label>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-700/80 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#172D4D] dark:bg-[#3578C8] text-white rounded-lg hover:bg-[#1e3a63] dark:hover:bg-[#2a63a8] cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Enregistrer les paramètres
          </button>
        </div>
      </form>

      {/* Rappel quotidien 15h30 : Bilan concret des travaux du jour */}
      <section className="bg-white dark:bg-[#111C2E] border-2 border-emerald-200 dark:border-emerald-900/60 rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2">
          <BellRing className="w-4 h-4 text-[#16A36A]" />
          <h2 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
            Rappel quotidien du bilan des travaux (15h30 Africa/Douala)
          </h2>
        </div>
        <p className="text-xs text-[#667085] dark:text-slate-400 leading-relaxed">
          Chaque jour à <strong>{dailyCheckinTime}</strong> (fuseau <code className="font-mono-num">{timezone}</code>),
          chaque collaborateur actif reçoit une notification à l’écran façon messagerie instantanée l’invitant à
          renseigner concrètement ce qu’il a accompli durant la journée dans <strong>Bilan 15h30</strong>.
        </p>
        <button
          type="button"
          disabled={runningCheckinReminder}
          onClick={handleRunCheckinReminders}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950/70 cursor-pointer disabled:opacity-50"
        >
          {runningCheckinReminder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Tester la notification 15h30 (Bilan journalier)
        </button>
      </section>

      {/* Rappel quotidien 21h00 : tâches non soldées de la journée */}
      <section className="bg-white dark:bg-[#111C2E] border-2 border-amber-200 dark:border-amber-900/60 rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2">
          <BellRing className="w-4 h-4 text-[#D97706] dark:text-amber-400" />
          <h2 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
            Notification quotidienne des tâches non soldées du jour (21h00 Africa/Douala)
          </h2>
        </div>
        <p className="text-xs text-[#667085] dark:text-slate-400 leading-relaxed">
          Chaque soir à <strong>{unsettledReminderTime}</strong> (fuseau <code className="font-mono-num">{timezone}</code>),
          la fonction Cloud Functions (<code className="font-mono-num">sendDailyUnsettled21hReminders</code>)
          et le planificateur client analysent les tâches planifiées ou créées dans la journée
          qui n’ont pas été marquées comme « Déjà payé / soldé ». Les administrateurs reçoivent le bilan consolidé
          et chaque collaborateur reçoit la synthèse de ses tâches du jour en attente.
        </p>
        <button
          type="button"
          disabled={runningUnsettledReminder}
          onClick={handleRunUnsettledReminders}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950/70 cursor-pointer disabled:opacity-50"
        >
          {runningUnsettledReminder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Tester la notification 21h00 (Tâches non soldées du jour)
        </button>
      </section>

      {/* Manual idempotent daily reminder trigger (20h00 : tâches du lendemain + échéances) */}
      <section className="bg-white dark:bg-[#111C2E] border-2 border-[#3578C8]/25 dark:border-blue-900/60 rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2">
          <BellRing className="w-4 h-4 text-[#3578C8] dark:text-blue-400" />
          <h2 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
            Rappels du soir 20h00 — Planification du lendemain & échéances ({timezone})
          </h2>
        </div>
        <p className="text-xs text-[#667085] dark:text-slate-400 leading-relaxed">
          Chaque soir à <strong>{reminderTime}</strong>, chaque collaborateur actif reçoit une notification
          l’invitant à <strong>noter ses tâches à faire le lendemain</strong> (et les tâches en retard ou
          à échéance du jour sont rappelées via Cloud Functions). Protégé contre les doublons par{' '}
          <code className="font-mono-num">reminderDeliveries</code>.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={runningTomorrowPlanReminder}
            onClick={handleRunTomorrowPlanReminders}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#3578C8] text-white rounded-lg hover:bg-[#2a63a8] cursor-pointer disabled:opacity-50"
          >
            {runningTomorrowPlanReminder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Tester la notification 20h00 (Tâches de demain)
          </button>
          <button
            type="button"
            disabled={runningReminder}
            onClick={handleRunReminders}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#EAF2FC] dark:bg-[#172A45] text-[#172D4D] dark:text-slate-100 border border-[#3578C8]/30 dark:border-blue-500/40 rounded-lg hover:bg-[#dcebfa] dark:hover:bg-[#1e3658] cursor-pointer disabled:opacity-50"
          >
            {runningReminder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Déclencher le rappel d’échéances
          </button>
        </div>
      </section>
    </div>
  );
}
