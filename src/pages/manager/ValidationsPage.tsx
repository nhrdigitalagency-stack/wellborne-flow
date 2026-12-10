import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { FinalValidationModal } from '../../components/tasks/FinalValidationModal';
import {
  EmptyState,
  Modal,
  PaymentStatusBadge,
  ProgressBar,
  TableSkeleton,
  ValidationProgressBadge,
} from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { reviewMissionSubmission } from '../../services/missions/missionService';
import {
  finalizeTaskSecondValidation,
  updateTaskSettlementStatus,
} from '../../services/tasks/taskService';
import type { MissionAssignment, PaymentStatus, Task } from '../../types';
import { formatDateFR, formatTimestampFR } from '../../utils/dateUtils';
import { WORK_STATUS_LABELS } from '../../utils/taskUtils';

type ValidationTab = 'pending' | 'settled' | 'unsettled' | 'changes_requested';

export function ValidationsPage() {
  const { profile, isBootstrapAdmin } = useAuth();
  const { managedAssignments, publishedTasks, myTasks, dataReady } = useWorkspace();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get('tab') as ValidationTab) || 'pending';
  const [tab, setTab] = useState<ValidationTab>(
    ['pending', 'settled', 'unsettled', 'changes_requested'].includes(initialTab)
      ? initialTab
      : 'pending'
  );

  // Cible de 2ème validation finale via modale dédiée avec cases Soldé / Non soldé
  const [targetTaskForFinalValidation, setTargetTaskForFinalValidation] = useState<Task | null>(
    null
  );

  // Cible d'une affectation de mission directe (si tâche non encore liée dans le cache)
  const [assignmentReviewTarget, setAssignmentReviewTarget] = useState<{
    assignment: MissionAssignment;
    decision: 'approved' | 'changes_requested';
  } | null>(null);
  const [assignmentPaymentChoice, setAssignmentPaymentChoice] = useState<PaymentStatus | null>(
    null
  );
  const [assignmentComment, setAssignmentComment] = useState('');
  const [savingAssignmentReview, setSavingAssignmentReview] = useState(false);
  const [settlingTaskId, setSettlingTaskId] = useState<string | null>(null);

  // Fusionner les tâches de l'espace commun et les tâches personnelles de l'admin
  const allWorkspaceTasks = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of publishedTasks) {
      map.set(t.id, t);
    }
    for (const t of myTasks) {
      if (!map.has(t.id)) {
        map.set(t.id, t);
      }
    }
    return Array.from(map.values()).filter((t) => t.status !== 'cancelled' && !t.deletedAt);
  }, [publishedTasks, myTasks]);

  // Indexation rapide des tâches par assignmentId pour associer les missions
  const tasksByAssignmentId = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of allWorkspaceTasks) {
      if (t.assignmentId) {
        map.set(t.assignmentId, t);
      }
    }
    return map;
  }, [allWorkspaceTasks]);

  // 1. Tâches en attente de 2ème validation (1/2 effectuée, statut 'submitted')
  const pendingTasks = useMemo(() => {
    const directTasks = allWorkspaceTasks.filter((t) => t.status === 'submitted');
    const directTaskIds = new Set(directTasks.map((t) => t.id));

    // Si une affectation est soumise mais que sa tâche n'était pas dans directTasks
    const extraFromAssignments: Task[] = [];
    for (const a of managedAssignments) {
      if (a.workStatus === 'submitted' && a.taskId && !directTaskIds.has(a.taskId)) {
        const found = allWorkspaceTasks.find((t) => t.id === a.taskId);
        if (found) {
          extraFromAssignments.push(found);
          directTaskIds.add(found.id);
        }
      }
    }

    return [...directTasks, ...extraFromAssignments].sort((a, b) => {
      const bTime = b.firstValidatedAt?.toMillis?.() || b.updatedAt?.toMillis?.() || 0;
      const aTime = a.firstValidatedAt?.toMillis?.() || a.updatedAt?.toMillis?.() || 0;
      return bTime - aTime;
    });
  }, [allWorkspaceTasks, managedAssignments]);

  // 2. Tâches archivées et déjà payées / soldées
  const settledTasks = useMemo(() => {
    return allWorkspaceTasks
      .filter((t) => t.status === 'completed' && t.paymentStatus === 'settled')
      .sort((a, b) => {
        const bTime = b.settledAt?.toMillis?.() || b.completedAt?.toMillis?.() || 0;
        const aTime = a.settledAt?.toMillis?.() || a.completedAt?.toMillis?.() || 0;
        return bTime - aTime;
      });
  }, [allWorkspaceTasks]);

  // 3. Tâches archivées mais NON soldées
  const unsettledTasks = useMemo(() => {
    return allWorkspaceTasks
      .filter((t) => t.status === 'completed' && t.paymentStatus === 'unsettled')
      .sort((a, b) => {
        const bTime = b.completedAt?.toMillis?.() || b.updatedAt?.toMillis?.() || 0;
        const aTime = a.completedAt?.toMillis?.() || a.updatedAt?.toMillis?.() || 0;
        return bTime - aTime;
      });
  }, [allWorkspaceTasks]);

  // 4. Tâches avec corrections demandées
  const changesRequestedTasks = useMemo(() => {
    return allWorkspaceTasks
      .filter((t) => t.status === 'changes_requested')
      .sort(
        (a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0)
      );
  }, [allWorkspaceTasks]);

  // Affectations sans tâche liée directe en attente
  const orphanSubmittedAssignments = useMemo(() => {
    return managedAssignments.filter((a) => {
      if (a.workStatus !== 'submitted') return false;
      if (!a.taskId) return true;
      return !allWorkspaceTasks.some((t) => t.id === a.taskId);
    });
  }, [managedAssignments, allWorkspaceTasks]);

  const handleTabChange = (nextTab: ValidationTab) => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab });
  };

  const handleFinalizeTaskSecondValidation = async (
    task: Task,
    decision: 'approved' | 'changes_requested',
    options: { paymentStatus?: PaymentStatus; reviewComment?: string }
  ) => {
    if (!profile) return;
    await finalizeTaskSecondValidation(profile, task, decision, options);
  };

  const handleQuickSettleArchivedTask = async (task: Task) => {
    if (!profile) return;
    setSettlingTaskId(task.id);
    try {
      await updateTaskSettlementStatus(profile, task, 'settled');
      showToast('Tâche marquée comme « Déjà payé / soldé » avec succès.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de mise à jour', 'error');
    } finally {
      setSettlingTaskId(null);
    }
  };

  const handleConfirmAssignmentReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !assignmentReviewTarget) return;
    if (assignmentReviewTarget.decision === 'approved' && !assignmentPaymentChoice) {
      showToast('Veuillez sélectionner « Déjà payé / soldé » ou « Non soldé ».', 'error');
      return;
    }

    setSavingAssignmentReview(true);
    try {
      await reviewMissionSubmission(
        profile,
        assignmentReviewTarget.assignment,
        assignmentReviewTarget.decision,
        assignmentComment,
        assignmentReviewTarget.decision === 'approved'
          ? assignmentPaymentChoice || 'unsettled'
          : undefined
      );
      showToast(
        assignmentReviewTarget.decision === 'approved'
          ? `Affectation approuvée et archivée comme « ${
              assignmentPaymentChoice === 'settled' ? 'Déjà payé / soldé' : 'Non soldé'
            } ».`
          : 'Demande de corrections envoyée au collaborateur.'
      );
      setAssignmentReviewTarget(null);
      setAssignmentComment('');
      setAssignmentPaymentChoice(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de validation', 'error');
    } finally {
      setSavingAssignmentReview(false);
    }
  };

  if (!dataReady) return <TableSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold font-display text-[#172D4D] dark:text-slate-100 flex items-center gap-2">
            <span>Centre de 2ème validation & Règlement</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[#172D4D]/10 dark:bg-blue-400/10 text-[#172D4D] dark:text-blue-300 font-normal">
              Admin & Super Admin
            </span>
          </h1>
          <p className="text-sm text-[#667085] dark:text-slate-400 mt-1">
            Effectuez la 2ème validation finale avant archivage avec attribution obligatoire du statut
            financier : « Déjà payé / soldé » ou « Non soldé ».
          </p>
        </div>

        {/* Onglets de classification */}
        <div className="inline-flex flex-wrap items-center bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-xl p-1 gap-1 self-start shadow-xs">
          <button
            type="button"
            onClick={() => handleTabChange('pending')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              tab === 'pending'
                ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white shadow-xs'
                : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-slate-100'
            }`}
          >
            À valider (2/2) ({pendingTasks.length + orphanSubmittedAssignments.length})
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('settled')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              tab === 'settled'
                ? 'bg-[#16A36A] text-white shadow-xs'
                : 'text-[#667085] dark:text-slate-400 hover:text-[#16A36A]'
            }`}
          >
            Déjà payées / soldées ({settledTasks.length})
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('unsettled')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              tab === 'unsettled'
                ? 'bg-[#D97706] text-white shadow-xs'
                : 'text-[#667085] dark:text-slate-400 hover:text-[#D97706]'
            }`}
          >
            Non soldées ({unsettledTasks.length})
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('changes_requested')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              tab === 'changes_requested'
                ? 'bg-[#DC4545] text-white shadow-xs'
                : 'text-[#667085] dark:text-slate-400 hover:text-[#DC4545]'
            }`}
          >
            Corrections ({changesRequestedTasks.length})
          </button>
        </div>
      </div>

      {/* Rappel d'information sur la règle de double validation */}
      <div className="p-3.5 bg-blue-50/70 dark:bg-[#13233A] border border-[#3578C8]/25 dark:border-blue-500/30 rounded-xl text-xs flex items-start gap-2.5 text-[#172D4D] dark:text-blue-100">
        <Sparkles className="w-4 h-4 text-[#3578C8] dark:text-blue-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong>Règle de validation en 2 étapes :</strong> Chaque tâche est validée une 1ère fois
          (1/2) par le collaborateur assigné. La 2ème validation finale (2/2) avant archivage est
          exclusivement opérée par un Administrateur avec le choix obligatoire{' '}
          <strong className="text-emerald-700 dark:text-emerald-300">« Déjà payé / soldé »</strong> ou{' '}
          <strong className="text-amber-700 dark:text-amber-300">« Non soldé »</strong>. Chaque jour
          à 21h00, le système alerte automatiquement sur les tâches de la journée non soldées.
        </div>
      </div>

      {/* Contenu de l'onglet actif */}
      {tab === 'pending' && (
        <section className="space-y-4">
          {pendingTasks.length === 0 && orphanSubmittedAssignments.length === 0 ? (
            <EmptyState
              title="Aucune soumission en attente de 2ème validation"
              description="Dès qu’un collaborateur effectue sa 1ère validation (1/2), la tâche apparaît ici avec sa note pour décision finale et règlement."
            />
          ) : (
            <div className="space-y-4">
              {pendingTasks.map((t) => (
                <article
                  key={t.id}
                  className="bg-white dark:bg-[#111C2E] border-2 border-blue-200/80 dark:border-blue-900/60 rounded-xl p-5 space-y-4 shadow-xs"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ValidationProgressBadge
                          status={t.status}
                          hasFirstValidation={Boolean(t.firstValidatedBy)}
                          hasSecondValidation={Boolean(t.secondValidatedBy)}
                        />
                        <span className="text-xs text-[#667085] dark:text-slate-400">·</span>
                        <span className="text-xs font-semibold text-[#172D4D] dark:text-slate-200">
                          {t.ownerName}
                        </span>
                        <span className="text-xs text-[#667085] dark:text-slate-400">·</span>
                        <span className="text-xs text-[#667085] dark:text-slate-400">
                          {t.source === 'mission' ? 'Mission attribuée' : 'Tâche personnelle'}
                        </span>
                        <span className="text-xs text-[#667085] dark:text-slate-400">·</span>
                        <span className="text-xs font-mono-num text-[#667085] dark:text-slate-400">
                          Échéance : {formatDateFR(t.dueAt)}
                        </span>
                      </div>

                      <h2 className="text-base font-bold text-[#172D4D] dark:text-slate-100">
                        {t.title}
                      </h2>

                      {/* Bilan 1ère validation collaborateur */}
                      <div className="p-3 bg-[#F4F6FA] dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg text-xs space-y-1">
                        <div className="font-semibold text-[#172D4D] dark:text-slate-200 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#3578C8]" />
                          1ère validation effectuée par {t.firstValidatedByName || t.ownerName}
                          {t.firstValidatedAt && (
                            <span className="font-normal text-[#667085] dark:text-slate-400">
                              (le {formatTimestampFR(t.firstValidatedAt)})
                            </span>
                          )}
                        </div>
                        {t.submissionNote ? (
                          <p className="text-[#172D4D] dark:text-slate-300 italic">
                            « {t.submissionNote} »
                          </p>
                        ) : (
                          <p className="text-[#667085] dark:text-slate-400 italic">
                            Aucune note particulière laissée par le collaborateur.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="lg:w-64 shrink-0 space-y-2.5">
                      <ProgressBar value={t.progress} />
                      <div className="flex flex-col gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setTargetTaskForFinalValidation(t)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#16A36A] hover:bg-[#138a59] text-white rounded-lg cursor-pointer shadow-xs transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          2ème Validation finale & Clôture
                        </button>
                        <Link
                          to={`/taches/${t.id}`}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#172D4D] dark:text-slate-200 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700 rounded-lg hover:border-[#3578C8]"
                        >
                          Consulter la fiche <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              ))}

              {/* Affectations orphelines sans tâche directe liée */}
              {orphanSubmittedAssignments.map((a) => (
                <article
                  key={a.id}
                  className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#667085] dark:text-slate-400">
                        <span className="font-semibold text-[#172D4D] dark:text-slate-200">
                          {a.employeeName}
                        </span>
                        <span>·</span>
                        <span>{WORK_STATUS_LABELS[a.workStatus]}</span>
                        <span>·</span>
                        <span>Soumis le {formatTimestampFR(a.submittedAt)}</span>
                      </div>
                      <h2 className="text-base font-bold text-[#172D4D] dark:text-slate-100">
                        {a.missionTitle}
                      </h2>
                      {a.submissionNote && (
                        <div className="p-3 bg-[#F4F6FA] dark:bg-[#0F172A] rounded-lg text-xs text-[#172D4D] dark:text-slate-200 mt-2">
                          <strong>Note :</strong> {a.submissionNote}
                        </div>
                      )}
                    </div>
                    <div className="lg:w-64 shrink-0 space-y-2">
                      <ProgressBar value={a.progress} />
                      <button
                        type="button"
                        onClick={() => {
                          setAssignmentReviewTarget({ assignment: a, decision: 'approved' });
                          setAssignmentPaymentChoice('settled');
                          setAssignmentComment('');
                        }}
                        className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold bg-[#16A36A] hover:bg-[#138a59] text-white rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Valider & Régler l'affectation
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Onglet : Déjà payées / soldées */}
      {tab === 'settled' && (
        <section className="space-y-4">
          {settledTasks.length === 0 ? (
            <EmptyState
              title="Aucune tâche archivée marquée « Déjà payé / soldé »"
              description="Les tâches validées pour lesquelles vous cochez l'option Déjà payé / soldé apparaîtront ici."
            />
          ) : (
            <div className="space-y-3">
              {settledTasks.map((t) => (
                <article
                  key={t.id}
                  className="bg-white dark:bg-[#111C2E] border border-emerald-200 dark:border-emerald-900/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PaymentStatusBadge paymentStatus={t.paymentStatus} archived />
                      <ValidationProgressBadge
                        status={t.status}
                        hasFirstValidation={Boolean(t.firstValidatedBy)}
                        hasSecondValidation={Boolean(t.secondValidatedBy)}
                      />
                      <span className="text-xs text-[#667085] dark:text-slate-400 font-medium">
                        {t.ownerName}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                      {t.title}
                    </h3>
                    <div className="text-[11px] text-[#667085] dark:text-slate-400">
                      Clôturée et soldée le {formatTimestampFR(t.settledAt || t.completedAt)}
                      {t.secondValidatedByName ? ` par ${t.secondValidatedByName}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <Link
                      to={`/taches/${t.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#172D4D] dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-[#3578C8]"
                    >
                      Détails <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Onglet : Non soldées */}
      {tab === 'unsettled' && (
        <section className="space-y-4">
          {unsettledTasks.length === 0 ? (
            <EmptyState
              title="Aucune tâche archivée non soldée"
              description="Toutes les tâches archivées sont actuellement à jour de règlement."
            />
          ) : (
            <div className="space-y-3">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-200">
                <strong>Attention :</strong> Ces {unsettledTasks.length} tâche(s) sont terminées
                mais n'ont pas encore été réglées. Le système envoie un bilan quotidien chaque soir
                à 21h00 (Africa/Douala) tant qu'elles ne sont pas soldées. Vous pouvez les marquer
                comme soldées à tout moment dès paiement effectué.
              </div>

              {unsettledTasks.map((t) => (
                <article
                  key={t.id}
                  className="bg-white dark:bg-[#111C2E] border-2 border-amber-300 dark:border-amber-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PaymentStatusBadge paymentStatus="unsettled" archived />
                      <ValidationProgressBadge
                        status={t.status}
                        hasFirstValidation={Boolean(t.firstValidatedBy)}
                        hasSecondValidation={Boolean(t.secondValidatedBy)}
                      />
                      <span className="text-xs text-[#667085] dark:text-slate-400 font-medium">
                        {t.ownerName}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                      {t.title}
                    </h3>
                    <div className="text-[11px] text-[#667085] dark:text-slate-400">
                      Archivée le {formatTimestampFR(t.completedAt || t.archivedAt)} — En attente
                      de règlement
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={settlingTaskId === t.id}
                      onClick={() => handleQuickSettleArchivedTask(t)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#16A36A] hover:bg-[#138a59] rounded-lg cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {settlingTaskId === t.id ? 'Mise à jour…' : 'Marquer soldée'}
                    </button>
                    <Link
                      to={`/taches/${t.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#172D4D] dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-[#3578C8]"
                    >
                      Détails <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Onglet : Corrections demandées */}
      {tab === 'changes_requested' && (
        <section className="space-y-4">
          {changesRequestedTasks.length === 0 ? (
            <EmptyState
              title="Aucune tâche en attente de corrections"
              description="Les tâches renvoyées au collaborateur pour ajustements apparaîtront ici."
            />
          ) : (
            <div className="space-y-3">
              {changesRequestedTasks.map((t) => (
                <article
                  key={t.id}
                  className="bg-white dark:bg-[#111C2E] border border-red-200 dark:border-red-900/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ValidationProgressBadge status={t.status} />
                      <span className="text-xs text-[#667085] dark:text-slate-400 font-medium">
                        {t.ownerName}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                      {t.title}
                    </h3>
                    {t.reviewComment && (
                      <div className="p-2.5 bg-red-50 dark:bg-red-950/30 rounded-lg text-xs text-red-700 dark:text-red-300">
                        <strong>Observation transmise :</strong> {t.reviewComment}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0">
                    <Link
                      to={`/taches/${t.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#172D4D] dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-[#3578C8]"
                    >
                      Consulter <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modale de 2ème validation finale avec choix obligatoire Déjà payé / soldé ou Non soldé */}
      <FinalValidationModal
        open={Boolean(targetTaskForFinalValidation)}
        task={targetTaskForFinalValidation}
        currentAdmin={profile}
        onClose={() => setTargetTaskForFinalValidation(null)}
        onSuccess={(msg) => showToast(msg, 'success')}
        onFinalize={handleFinalizeTaskSecondValidation}
      />

      {/* Modale pour affectation de mission orpheline */}
      <Modal
        open={Boolean(assignmentReviewTarget)}
        title="2ème Validation finale d'affectation"
        onClose={() => setAssignmentReviewTarget(null)}
      >
        <form onSubmit={handleConfirmAssignmentReview} className="space-y-4">
          <p className="text-xs text-[#667085] dark:text-slate-400">
            Validez l'affectation de <strong>{assignmentReviewTarget?.assignment.employeeName}</strong>{' '}
            et choisissez le statut de règlement financier obligatoire.
          </p>

          <div className="space-y-2 p-3 bg-slate-50 dark:bg-[#0D1524] border rounded-lg">
            <span className="text-xs font-bold text-[#172D4D] dark:text-slate-200 block">
              Statut financier *
            </span>
            <div className="grid grid-cols-2 gap-2">
              <label
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                  assignmentPaymentChoice === 'settled'
                    ? 'border-[#16A36A] bg-emerald-50 dark:bg-emerald-950/40 font-bold text-[#16A36A]'
                    : 'border-slate-200 bg-white dark:bg-[#111C2E]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={assignmentPaymentChoice === 'settled'}
                  onChange={() => setAssignmentPaymentChoice('settled')}
                  className="w-4 h-4 accent-[#16A36A]"
                />
                Déjà payé / soldé
              </label>
              <label
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                  assignmentPaymentChoice === 'unsettled'
                    ? 'border-[#D97706] bg-amber-50 dark:bg-amber-950/40 font-bold text-[#D97706]'
                    : 'border-slate-200 bg-white dark:bg-[#111C2E]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={assignmentPaymentChoice === 'unsettled'}
                  onChange={() => setAssignmentPaymentChoice('unsettled')}
                  className="w-4 h-4 accent-[#D97706]"
                />
                Non soldé
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1">
              Observation (facultatif)
            </label>
            <textarea
              rows={3}
              value={assignmentComment}
              onChange={(e) => setAssignmentComment(e.target.value)}
              className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-[#0F172A]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAssignmentReviewTarget(null)}
              className="px-4 py-2 text-xs border rounded-lg"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingAssignmentReview || !assignmentPaymentChoice}
              className="px-4 py-2 text-xs font-bold text-white bg-[#16A36A] rounded-lg disabled:opacity-50"
            >
              {savingAssignmentReview ? 'Enregistrement…' : 'Confirmer la 2ème validation'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
