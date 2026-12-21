import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, Check, Columns3, LayoutGrid, List, Plus, Tag } from 'lucide-react';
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
import { useToast } from '../../context/ToastContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { acceptAssignedTask } from '../../services/tasks/taskService';
import type { Task, TaskPriority, TaskStatus } from '../../types';
import { formatDateFR, getTodayDoualaISO, isTaskOverdue } from '../../utils/dateUtils';
import {
  CombinedTaskFilterState,
  DEFAULT_FILTER_STATE,
  applyCombinedTaskFilters,
  getAvailableDepartments,
  resolveTaskDepartment,
} from '../../utils/filterUtils';
import { TASK_CATEGORIES } from '../../utils/taskUtils';

type ViewMode = 'table' | 'cards' | 'kanban';
const PAGE_SIZE = 12;

export function MyTasksPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const {
    myTasks,
    clients,
    taskLabels,
    taskLabelMap,
    teamDirectory,
    dataReady,
    globalSearchQuery,
    setGlobalSearchQuery,
  } = useWorkspace();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const initialStatus = searchParams.get('statut') || 'all';
  const initialPriority = searchParams.get('priorite') || 'all';
  const initialPayment = searchParams.get('reglement') || 'all';
  const initialDepartment = searchParams.get('departement') || 'all';
  const initialClient = searchParams.get('client') || 'all';
  const initialLabel = searchParams.get('etiquette') || 'all';

  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [filters, setFilters] = useState<CombinedTaskFilterState>(() => ({
    ...DEFAULT_FILTER_STATE,
    status: initialStatus,
    priority: initialPriority,
    payment: initialPayment,
    department: initialDepartment,
    client: initialClient,
    selectedLabelIds: initialLabel !== 'all' ? [initialLabel] : [],
  }));
  const [sortBy, setSortBy] = useState<'dueAt' | 'updatedAt' | 'priority'>('dueAt');
  const [page, setPage] = useState(1);
  const [labelModalOpen, setLabelModalOpen] = useState(false);

  const todayISO = getTodayDoualaISO();

  const availableDepartments = useMemo(
    () => getAvailableDepartments(myTasks, teamDirectory, taskLabels),
    [myTasks, teamDirectory, taskLabels]
  );

  const { filteredTasks: rawFilteredTasks, counts, activeFilterCount } = useMemo(
    () =>
      applyCombinedTaskFilters(myTasks, filters, {
        todayISO,
        globalSearchQuery,
        userDirectory: teamDirectory,
        labelMap: taskLabelMap,
      }),
    [myTasks, filters, todayISO, globalSearchQuery, teamDirectory, taskLabelMap]
  );

  const filteredTasks = useMemo(() => {
    const priorityRank: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
    return [...rawFilteredTasks].sort((a, b) => {
      if (sortBy === 'priority') return priorityRank[a.priority] - priorityRank[b.priority];
      if (sortBy === 'updatedAt') {
        return (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0);
      }
      return (a.dueAt || '').localeCompare(b.dueAt || '');
    });
  }, [rawFilteredTasks, sortBy]);

  const handleFilterChange = (next: CombinedTaskFilterState) => {
    setFilters(next);
    setPage(1);
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_FILTER_STATE);
    setPage(1);
  };

  const handleQuickAccept = async (task: Task) => {
    if (!profile) return;
    setAcceptingId(task.id);
    try {
      await acceptAssignedTask(profile, task);
      showToast(`Tâche « ${task.title} » acceptée.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de l’acceptation', 'error');
    } finally {
      setAcceptingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const paginatedTasks = filteredTasks.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const kanbanColumns: Array<{ key: TaskStatus; label: string }> = [
    { key: 'todo', label: 'À faire' },
    { key: 'in_progress', label: 'En cours' },
    { key: 'blocked', label: 'En attente' },
    { key: 'submitted', label: 'Soumise' },
    { key: 'completed', label: 'Terminée' },
  ];

  if (!dataReady) return <TableSkeleton rows={6} />;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold font-display text-[#172D4D] dark:text-slate-100">
            Mes tâches
          </h1>
          <p className="text-sm text-[#667085] dark:text-slate-400 mt-0.5">
            {filteredTasks.length} tâche{filteredTasks.length > 1 ? 's' : ''} affichée
            {filteredTasks.length > 1 ? 's' : ''} sur {myTasks.length} · Filtres combinés par
            priorité, département et étiquettes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                  : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-slate-100'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Tableau
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                  : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cartes
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                  : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-slate-100'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Kanban
            </button>
          </div>
          <button
            type="button"
            onClick={() => setLabelModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-[#172D4D] dark:text-slate-200 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Tag className="w-4 h-4 text-[#3578C8] dark:text-blue-400" />
            Étiquettes
          </button>
          <Link
            to="/taches/nouvelle"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#3578C8] text-white text-sm font-medium rounded-lg hover:bg-[#2a63a8] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Nouvelle tâche
          </Link>
        </div>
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

      {/* Combined Filters Toolbar */}
      <CombinedTaskFilterBar
        filters={filters}
        onChange={handleFilterChange}
        onReset={handleResetFilters}
        availableDepartments={availableDepartments}
        clients={clients}
        taskLabels={taskLabels}
        taskLabelMap={taskLabelMap}
        counts={counts}
        activeFilterCount={activeFilterCount}
        showCategoryFilter
        categories={TASK_CATEGORIES}
        showPublicationFilter
        sortBy={sortBy}
        onSortChange={setSortBy}
      />

      {/* Empty State */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          title="Aucune tâche ne correspond à vos filtres"
          description="Créez une nouvelle tâche personnelle ou ajustez vos critères de recherche."
          action={
            <Link
              to="/taches/nouvelle"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#3578C8] text-white rounded-lg hover:bg-[#2a63a8]"
            >
              <Plus className="w-4 h-4" />
              Créer une tâche
            </Link>
          }
        />
      ) : viewMode === 'table' ? (
        <div className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-[#F4F6FA] dark:bg-[#0F172A] text-xs font-semibold text-[#667085] dark:text-slate-400">
                  <th className="py-3 px-4">Tâche</th>
                  <th className="py-3 px-4">Priorité</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4">Validation & Règlement</th>
                  <th className="py-3 px-4">Échéance</th>
                  <th className="py-3 px-4">Progression</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {paginatedTasks.map((task) => {
                  const overdue = isTaskOverdue(task.dueAt, task.status, todayISO);
                  const dept = resolveTaskDepartment(task, teamDirectory, taskLabelMap);
                  return (
                    <tr
                      key={task.id}
                      className="hover:bg-[#F4F6FA]/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 max-w-xs">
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
                          <span aria-hidden="true">·</span>
                          <span>
                            {task.publicationStatus === 'draft' ? 'Brouillon privé' : 'Publiée'}
                          </span>
                          {task.source === 'mission' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#3578C8] dark:text-blue-400 font-medium">
                                Mission
                              </span>
                            </>
                          )}
                        </div>
                        <TaskLabelInlineList
                          labelIds={task.labelIds}
                          labelMap={taskLabelMap}
                          maxVisible={3}
                        />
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
                        <div className="inline-flex items-center gap-2">
                          {profile &&
                            task.source !== 'mission' &&
                            task.createdBy !== task.ownerId &&
                            task.ownerId === profile.uid &&
                            !['completed', 'cancelled'].includes(task.status) &&
                            (task.acceptanceStatus === 'pending' ||
                              (!task.acceptanceStatus && task.status === 'todo')) && (
                              <button
                                type="button"
                                disabled={acceptingId === task.id}
                                onClick={() => void handleQuickAccept(task)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#16A36A] text-white rounded-md hover:bg-[#138a59] cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" />
                                {acceptingId === task.id ? '…' : 'Accepter'}
                              </button>
                            )}
                          <Link
                            to={`/taches/${task.id}`}
                            className="text-xs font-semibold text-[#3578C8] dark:text-blue-400 hover:underline whitespace-nowrap"
                          >
                            Détails
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-700/80 flex items-center justify-between text-xs text-[#667085] dark:text-slate-400">
              <span>
                Page {page} sur {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 cursor-pointer"
                >
                  Précédent
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 cursor-pointer"
                >
                  Suivant
                </button>
              </div>
            </div>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {paginatedTasks.map((task) => {
            const overdue = isTaskOverdue(task.dueAt, task.status, todayISO);
            return (
              <Link
                key={task.id}
                to={`/taches/${task.id}`}
                className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-5 hover:border-[#3578C8] dark:hover:border-blue-400 transition-colors flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#667085] dark:text-slate-400 mb-1.5">
                    {task.taskCode && (
                      <>
                        <span className="font-mono-num font-bold text-[#3578C8] dark:text-blue-400">
                          {task.taskCode}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    {task.clientName && (
                      <>
                        <span className="font-semibold text-[#172D4D] dark:text-slate-200">
                          {task.clientName}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>{task.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{task.publicationStatus === 'draft' ? 'Brouillon' : 'Publiée'}</span>
                    {task.source === 'mission' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#3578C8] dark:text-blue-400 font-medium">
                          Mission
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-[#172D4D] dark:text-slate-100 mb-1.5 line-clamp-2">
                    {task.title}
                  </h3>
                  <p className="text-xs text-[#667085] dark:text-slate-400 line-clamp-2">
                    {task.description}
                  </p>
                  <TaskLabelInlineList
                    labelIds={task.labelIds}
                    labelMap={taskLabelMap}
                    maxVisible={3}
                  />
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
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
                  <ProgressBar value={task.progress} overdue={overdue} />
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <StatusLabel status={task.status} overdue={overdue} />
                    <span className="font-mono-num text-[#667085] dark:text-slate-400">
                      {formatDateFR(task.dueAt)}
                    </span>
                  </div>
                  {profile &&
                    task.source !== 'mission' &&
                    task.createdBy !== task.ownerId &&
                    task.ownerId === profile.uid &&
                    !['completed', 'cancelled'].includes(task.status) &&
                    (task.acceptanceStatus === 'pending' ||
                      (!task.acceptanceStatus && task.status === 'todo')) && (
                      <button
                        type="button"
                        disabled={acceptingId === task.id}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleQuickAccept(task);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#16A36A] text-white rounded-md hover:bg-[#138a59] cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {acceptingId === task.id ? 'Acceptation…' : 'Accepter la tâche'}
                      </button>
                    )}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {kanbanColumns.map((col) => {
            const items = filteredTasks.filter((t) =>
              col.key === 'in_progress'
                ? t.status === 'in_progress' || t.status === 'changes_requested'
                : t.status === col.key
            );
            return (
              <div
                key={col.key}
                className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg flex flex-col"
              >
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between">
                  <span className="text-xs font-bold text-[#172D4D] dark:text-slate-100">
                    {col.label}
                  </span>
                  <span className="text-xs font-mono-num text-[#667085] dark:text-slate-400">
                    {items.length}
                  </span>
                </div>
                <div className="p-3 space-y-2.5 flex-1">
                  {items.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-6">
                      Aucune tâche
                    </p>
                  ) : (
                    items.map((task) => {
                      const overdue = isTaskOverdue(task.dueAt, task.status, todayISO);
                      return (
                        <Link
                          key={task.id}
                          to={`/taches/${task.id}`}
                          className="block p-3 rounded-lg bg-[#F4F6FA] dark:bg-[#0F172A] hover:bg-[#EAF2FC] dark:hover:bg-[#172A45] transition-colors space-y-2"
                        >
                          {(task.taskCode || task.clientName) && (
                            <p className="text-[11px] font-mono-num text-[#3578C8] dark:text-blue-400 truncate">
                              {task.taskCode || ''}
                              {task.clientName ? ` · ${task.clientName}` : ''}
                            </p>
                          )}
                          <p className="text-xs font-semibold text-[#172D4D] dark:text-slate-100 line-clamp-2">
                            {task.title}
                          </p>
                          <TaskLabelInlineList
                            labelIds={task.labelIds}
                            labelMap={taskLabelMap}
                            maxVisible={2}
                          />
                          <div className="flex items-center justify-between text-[11px] text-[#667085] dark:text-slate-400">
                            <PriorityLabel priority={task.priority} />
                            <span className="font-mono-num">{formatDateFR(task.dueAt)}</span>
                          </div>
                          {task.paymentStatus && (
                            <div>
                              <PaymentStatusBadge
                                paymentStatus={task.paymentStatus}
                                archived={task.status === 'completed'}
                              />
                            </div>
                          )}
                          <ProgressBar value={task.progress} overdue={overdue} />
                          {profile &&
                            task.source !== 'mission' &&
                            task.createdBy !== task.ownerId &&
                            task.ownerId === profile.uid &&
                            !['completed', 'cancelled'].includes(task.status) &&
                            (task.acceptanceStatus === 'pending' ||
                              (!task.acceptanceStatus && task.status === 'todo')) && (
                              <button
                                type="button"
                                disabled={acceptingId === task.id}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void handleQuickAccept(task);
                                }}
                                className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#16A36A] text-white rounded-md hover:bg-[#138a59] cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" />
                                {acceptingId === task.id ? '…' : 'Accepter'}
                              </button>
                            )}
                        </Link>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <LabelManagerModal open={labelModalOpen} onClose={() => setLabelModalOpen(false)} />
    </div>
  );
}
