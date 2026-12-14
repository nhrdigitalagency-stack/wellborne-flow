import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Tag } from 'lucide-react';
import { CombinedTaskFilterBar } from '../../components/tasks/CombinedTaskFilterBar';
import { LabelManagerModal, TaskLabelInlineList } from '../../components/tasks/TaskLabels';
import {
  EmptyState,
  PaymentStatusBadge,
  PriorityLabel,
  ProgressBar,
  StatusLabel,
  TableSkeleton,
  ValidationProgressBadge,
} from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatDateFR, getTodayDoualaISO, isTaskOverdue } from '../../utils/dateUtils';
import {
  CombinedTaskFilterState,
  DEFAULT_FILTER_STATE,
  applyCombinedTaskFilters,
  getAvailableDepartments,
  resolveTaskDepartment,
} from '../../utils/filterUtils';
import { TASK_CATEGORIES } from '../../utils/taskUtils';

export function SharedWorkspacePage({
  title = 'Espace commun de l’entreprise',
  subtitle = 'Toutes les tâches publiées par les collaborateurs. Lecture transparente, modification réservée au propriétaire.',
}: {
  title?: string;
  subtitle?: string;
}) {
  const { profile } = useAuth();
  const {
    publishedTasks,
    clients,
    taskLabels,
    taskLabelMap,
    teamDirectory,
    dataReady,
    globalSearchQuery,
    setGlobalSearchQuery,
  } = useWorkspace();
  const todayISO = getTodayDoualaISO();

  const [filters, setFilters] = useState<CombinedTaskFilterState>(DEFAULT_FILTER_STATE);
  const [labelModalOpen, setLabelModalOpen] = useState(false);

  const availableDepartments = useMemo(
    () => getAvailableDepartments(publishedTasks, teamDirectory, taskLabels),
    [publishedTasks, teamDirectory, taskLabels]
  );

  const { filteredTasks: filtered, counts, activeFilterCount } = useMemo(
    () =>
      applyCombinedTaskFilters(publishedTasks, filters, {
        todayISO,
        globalSearchQuery,
        userDirectory: teamDirectory,
        labelMap: taskLabelMap,
      }),
    [publishedTasks, filters, todayISO, globalSearchQuery, teamDirectory, taskLabelMap]
  );

  if (!dataReady) return <TableSkeleton rows={6} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold font-display text-[#172D4D] dark:text-slate-100">
            {title}
          </h1>
          <p className="text-sm text-[#667085] dark:text-slate-400 mt-0.5">
            {subtitle} · {filtered.length} publication{filtered.length > 1 ? 's' : ''} affichée
            {filtered.length > 1 ? 's' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLabelModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-[#172D4D] dark:text-slate-200 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer self-start sm:self-auto"
        >
          <Tag className="w-4 h-4 text-[#3578C8] dark:text-blue-400" />
          Gérer les étiquettes
        </button>
      </div>

      {globalSearchQuery.trim() && (
        <div className="bg-[#EAF2FC] dark:bg-[#172A45] border border-[#3578C8]/25 dark:border-blue-400/30 rounded-lg px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#172D4D] dark:text-blue-100">
          <span>
            Filtre global actif : <strong>« {globalSearchQuery.trim()} »</strong>
          </span>
          <button
            type="button"
            onClick={() => setGlobalSearchQuery('')}
            className="font-semibold text-[#3578C8] dark:text-blue-300 hover:underline cursor-pointer whitespace-nowrap"
          >
            Effacer le filtre global
          </button>
        </div>
      )}

      {/* Combined Filters */}
      <CombinedTaskFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTER_STATE)}
        availableDepartments={availableDepartments}
        clients={clients}
        taskLabels={taskLabels}
        taskLabelMap={taskLabelMap}
        counts={counts}
        activeFilterCount={activeFilterCount}
        showCategoryFilter
        categories={TASK_CATEGORIES}
        showEmployeeFilter
        employees={teamDirectory}
        showPublicationFilter={false}
        showDateRange
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune tâche publiée trouvée"
          description="Les tâches enregistrées en brouillon restent privées. Les tâches publiées par l’équipe apparaissent ici en temps réel."
        />
      ) : (
        <div className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-[#F4F6FA] dark:bg-[#0F172A] text-xs font-semibold text-[#667085] dark:text-slate-400">
                  <th className="py-3 px-4">Tâche</th>
                  <th className="py-3 px-4">Responsable</th>
                  <th className="py-3 px-4">Priorité</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4">Validation & Règlement</th>
                  <th className="py-3 px-4">Échéance</th>
                  <th className="py-3 px-4">Progression</th>
                  <th className="py-3 px-4 text-right">Consultation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filtered.map((task) => {
                  const overdue = isTaskOverdue(task.dueAt, task.status, todayISO);
                  const isMine = task.ownerId === profile?.uid;
                  const dept = resolveTaskDepartment(task, teamDirectory, taskLabelMap);
                  return (
                    <tr
                      key={task.id}
                      className="hover:bg-[#F4F6FA]/60 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3.5 px-4 max-w-sm">
                        {(task.taskCode || task.clientName) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] mb-0.5">
                            {task.taskCode && (
                              <span className="font-mono-num font-bold text-[#3578C8] dark:text-blue-400">
                                {task.taskCode}
                              </span>
                            )}
                            {task.clientName && (
                              <span className="font-semibold text-[#172D4D] dark:text-slate-200 truncate">
                                · {task.clientName}
                              </span>
                            )}
                          </div>
                        )}
                        <Link
                          to={`/taches/${task.id}`}
                          className="font-semibold text-[#172D4D] dark:text-slate-100 hover:text-[#3578C8] dark:hover:text-blue-400 block truncate"
                        >
                          {task.title}
                        </Link>
                        <div className="text-xs text-[#667085] dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{task.category}</span>
                          {dept && dept !== task.category && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 text-[#172D4D] dark:text-slate-300 font-medium">
                                <Building2 className="w-3 h-3 text-[#667085] dark:text-slate-400" />
                                {dept}
                              </span>
                            </>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-xs text-[#667085] dark:text-slate-400 truncate mt-0.5">
                            {task.description}
                          </p>
                        )}
                        <TaskLabelInlineList
                          labelIds={task.labelIds}
                          labelMap={taskLabelMap}
                          maxVisible={3}
                        />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#172D4D] dark:text-slate-200 whitespace-nowrap">
                        <span className="font-medium">{task.ownerName}</span>
                        {task.creatorName !== task.ownerName && (
                          <span className="block text-[11px] text-[#667085] dark:text-slate-400">
                            Par {task.creatorName}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <PriorityLabel priority={task.priority} />
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusLabel status={task.status} overdue={overdue} />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <ValidationProgressBadge
                            status={task.status}
                            hasFirstValidation={Boolean(task.firstValidatedBy)}
                            hasSecondValidation={Boolean(task.secondValidatedBy)}
                          />
                          <PaymentStatusBadge
                            paymentStatus={task.paymentStatus}
                            archived={task.status === 'completed'}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-[#172D4D] dark:text-slate-200 whitespace-nowrap">
                        {formatDateFR(task.dueAt)}
                      </td>
                      <td className="py-3.5 px-4 w-36">
                        <ProgressBar value={task.progress} overdue={overdue} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <Link
                          to={`/taches/${task.id}`}
                          className="text-xs font-semibold text-[#3578C8] dark:text-blue-400 hover:underline"
                        >
                          {isMine ? 'Gérer' : 'Consulter'}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <LabelManagerModal open={labelModalOpen} onClose={() => setLabelModalOpen(false)} />
    </div>
  );
}
