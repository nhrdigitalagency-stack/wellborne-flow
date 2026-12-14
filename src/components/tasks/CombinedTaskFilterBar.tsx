import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Filter,
  RotateCcw,
  Search,
  Tag,
  X,
} from 'lucide-react';
import type { ClientRecord, TaskLabel, TaskLabelGroup, TaskStatus, UserPublic } from '../../types';
import {
  CombinedTaskFilterState,
  FilterCountSummary,
  buildActiveFilterPills,
} from '../../utils/filterUtils';
import { STATUS_LABELS } from '../../utils/taskUtils';
import { LABEL_GROUP_LABELS, LABEL_GROUP_ORDER } from './TaskLabels';

export type TaskSortField = 'dueAt' | 'updatedAt' | 'priority';

interface CombinedTaskFilterBarProps {
  filters: CombinedTaskFilterState;
  onChange: (next: CombinedTaskFilterState) => void;
  onReset: () => void;
  availableDepartments: string[];
  clients?: ClientRecord[];
  taskLabels: TaskLabel[];
  taskLabelMap: Map<string, TaskLabel>;
  counts: FilterCountSummary;
  activeFilterCount: number;
  showCategoryFilter?: boolean;
  categories?: string[];
  showEmployeeFilter?: boolean;
  employees?: UserPublic[];
  showPublicationFilter?: boolean;
  showDateRange?: boolean;
  sortBy?: TaskSortField;
  onSortChange?: (next: TaskSortField) => void;
  className?: string;
}

export function CombinedTaskFilterBar({
  filters,
  onChange,
  onReset,
  availableDepartments,
  clients = [],
  taskLabels,
  taskLabelMap,
  counts,
  activeFilterCount,
  showCategoryFilter = false,
  categories = [],
  showEmployeeFilter = false,
  employees = [],
  showPublicationFilter = true,
  showDateRange = false,
  sortBy,
  onSortChange,
  className = '',
}: CombinedTaskFilterBarProps) {
  const activePills = buildActiveFilterPills(filters, taskLabelMap);
  const [labelsMenuOpen, setLabelsMenuOpen] = useState(false);
  const labelsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!labelsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (labelsMenuRef.current && !labelsMenuRef.current.contains(e.target as Node)) {
        setLabelsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLabelsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [labelsMenuOpen]);

  const groupedLabels: Record<TaskLabelGroup, TaskLabel[]> = {
    priority: [],
    department: [],
    project_type: [],
  };
  taskLabels.forEach((l) => {
    if (groupedLabels[l.group]) groupedLabels[l.group].push(l);
  });

  const toggleCustomLabel = (labelId: string) => {
    const exists = filters.selectedLabelIds.includes(labelId);
    const nextIds = exists
      ? filters.selectedLabelIds.filter((id) => id !== labelId)
      : [...filters.selectedLabelIds, labelId];
    onChange({
      ...filters,
      selectedLabelIds: nextIds,
      labelFilter: 'all',
    });
  };

  const handleRemovePill = (key: string, type: keyof CombinedTaskFilterState) => {
    if (type === 'selectedLabelIds') {
      const lid = key.replace('selected_', '');
      onChange({
        ...filters,
        selectedLabelIds: filters.selectedLabelIds.filter((id) => id !== lid),
      });
    } else if (type === 'search') {
      onChange({ ...filters, search: '' });
    } else if (type === 'labelFilter') {
      onChange({ ...filters, labelFilter: 'all' });
    } else if (type === 'priority') {
      onChange({ ...filters, priority: 'all' });
    } else if (type === 'department') {
      onChange({ ...filters, department: 'all' });
    } else if (type === 'client') {
      onChange({ ...filters, client: 'all' });
    } else if (type === 'status') {
      onChange({ ...filters, status: 'all' });
    } else if (type === 'payment') {
      onChange({ ...filters, payment: 'all' });
    } else if (type === 'category') {
      onChange({ ...filters, category: 'all' });
    } else if (type === 'publication') {
      onChange({ ...filters, publication: 'all' });
    } else if (type === 'employee') {
      onChange({ ...filters, employee: 'all' });
    } else if (type === 'dateFrom') {
      onChange({ ...filters, dateFrom: '' });
    } else if (type === 'dateTo') {
      onChange({ ...filters, dateTo: '' });
    }
  };

  const selectedLabelsCount =
    filters.selectedLabelIds.length + (filters.labelFilter !== 'all' ? 1 : 0);

  return (
    <div
      className={`bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-4 space-y-3.5 ${className}`}
    >
      {/* Ligne 1 : Recherche + Sélecteurs combinés prioritaires (Priorité, Département, Étiquettes personnalisées) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
        <div className="lg:col-span-4 relative">
          <Search className="w-4 h-4 text-[#667085] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder="Rechercher par code, client, titre, département…"
            aria-label="Rechercher une tâche"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 placeholder:text-[#667085] dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#3578C8]/30"
          />
        </div>

        {/* Filtre 1 : Priorité */}
        <div className="lg:col-span-2 relative">
          <select
            value={filters.priority}
            onChange={(e) => onChange({ ...filters, priority: e.target.value })}
            aria-label="Filtrer par priorité"
            className="w-full pl-3 pr-8 py-2 text-sm font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#3578C8]/30 appearance-none cursor-pointer"
          >
            <option value="all">Toutes priorités ({counts.total})</option>
            <option value="urgent">Urgente ({counts.byPriority.urgent || 0})</option>
            <option value="high">Élevée ({counts.byPriority.high || 0})</option>
            <option value="normal">Normale ({counts.byPriority.normal || 0})</option>
            <option value="low">Faible ({counts.byPriority.low || 0})</option>
          </select>
          <ChevronDown className="w-4 h-4 text-[#667085] dark:text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
        </div>

        {/* Filtre 2 : Département */}
        <div className="lg:col-span-3 relative">
          <select
            value={filters.department}
            onChange={(e) => onChange({ ...filters, department: e.target.value })}
            aria-label="Filtrer par département"
            className="w-full pl-3 pr-8 py-2 text-sm font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#3578C8]/30 appearance-none cursor-pointer truncate"
          >
            <option value="all">Tous départements</option>
            {availableDepartments.map((dep) => {
              const count = counts.byDepartment[dep] || 0;
              return (
                <option key={dep} value={dep}>
                  {dep} {count > 0 ? `(${count})` : ''}
                </option>
              );
            })}
          </select>
          <ChevronDown className="w-4 h-4 text-[#667085] dark:text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
        </div>

        {/* Filtre 3 : Étiquettes personnalisées (multi-sélection combinable) */}
        <div className="lg:col-span-3 relative" ref={labelsMenuRef}>
          <button
            type="button"
            onClick={() => setLabelsMenuOpen((prev) => !prev)}
            aria-expanded={labelsMenuOpen}
            aria-haspopup="listbox"
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium border rounded-lg cursor-pointer transition-colors ${
              selectedLabelsCount > 0
                ? 'border-[#3578C8] bg-[#EAF2FC]/60 dark:bg-[#172A45] text-[#172D4D] dark:text-blue-100'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-[#172D4D] dark:text-slate-100'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Tag className="w-3.5 h-3.5 text-[#3578C8] dark:text-blue-400 shrink-0" />
              <span className="truncate">
                {selectedLabelsCount === 0
                  ? 'Toutes étiquettes'
                  : selectedLabelsCount === 1
                  ? taskLabelMap.get(filters.selectedLabelIds[0] || filters.labelFilter)?.name ||
                    '1 étiquette'
                  : `${selectedLabelsCount} étiquettes combinées`}
              </span>
            </span>
            <ChevronDown className="w-4 h-4 text-[#667085] dark:text-slate-400 shrink-0 opacity-70" />
          </button>

          {labelsMenuOpen && (
            <div
              role="listbox"
              aria-label="Sélection combinée d'étiquettes personnalisées"
              className="absolute right-0 mt-1.5 w-full min-w-64 max-h-80 overflow-y-auto bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-30 p-2 space-y-2"
            >
              <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#667085] dark:text-slate-400">
                  Combiner des étiquettes
                </span>
                {selectedLabelsCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ ...filters, selectedLabelIds: [], labelFilter: 'all' })
                    }
                    className="text-[11px] font-semibold text-[#3578C8] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Effacer
                  </button>
                )}
              </div>

              {taskLabels.length === 0 ? (
                <p className="text-xs text-[#667085] dark:text-slate-400 px-2 py-3 text-center">
                  Aucune étiquette personnalisée créée.
                </p>
              ) : (
                LABEL_GROUP_ORDER.map((group) => {
                  const groupList = groupedLabels[group] || [];
                  if (groupList.length === 0) return null;
                  return (
                    <div key={group} className="space-y-1">
                      <p className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-[#667085] dark:text-slate-400">
                        {LABEL_GROUP_LABELS[group]}
                      </p>
                      {groupList.map((lbl) => {
                        const checked =
                          filters.selectedLabelIds.includes(lbl.id) ||
                          filters.labelFilter === lbl.id;
                        const count = counts.byLabel[lbl.id] || 0;
                        return (
                          <button
                            key={lbl.id}
                            type="button"
                            role="option"
                            aria-selected={checked}
                            onClick={() => toggleCustomLabel(lbl.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-[#EAF2FC] dark:bg-[#172A45] text-[#172D4D] dark:text-blue-100 font-semibold'
                                : 'text-[#172D4D] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  checked
                                    ? 'bg-[#3578C8] border-[#3578C8] text-white'
                                    : 'border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                              <span className="truncate">{lbl.name}</span>
                            </span>
                            <span className="text-[11px] font-mono-num text-[#667085] dark:text-slate-400">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Ligne 2 : Filtres complémentaires (Statut, Règlement, Catégorie/Employé, Publication, Dates, Tri) */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        {/* Statut & Retard */}
        <div className="relative">
          <select
            value={filters.status}
            onChange={(e) => onChange({ ...filters, status: e.target.value })}
            aria-label="Filtrer par statut"
            className="px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] appearance-none cursor-pointer font-medium"
          >
            <option value="all">Tous statuts</option>
            <option value="overdue">En retard ({counts.byStatus.overdue || 0})</option>
            {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]} ({counts.byStatus[st] || 0})
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
        </div>

        {/* Règlement financier */}
        <div className="relative">
          <select
            value={filters.payment}
            onChange={(e) => onChange({ ...filters, payment: e.target.value })}
            aria-label="Filtrer par règlement"
            className="px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] appearance-none cursor-pointer font-medium"
          >
            <option value="all">Tous règlements</option>
            <option value="settled">Déjà payé / soldé ({counts.byPayment.settled || 0})</option>
            <option value="unsettled">Non soldé ({counts.byPayment.unsettled || 0})</option>
            <option value="pending_review">En attente de clôture ({counts.byPayment.pending_review || 0})</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
        </div>

        {/* Filtre Client */}
        <div className="relative">
          <select
            value={filters.client || 'all'}
            onChange={(e) => onChange({ ...filters, client: e.target.value })}
            aria-label="Filtrer par client"
            className="px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] appearance-none cursor-pointer font-medium max-w-48 truncate"
          >
            <option value="all">Tous clients</option>
            <option value="internal">
              Travail interne ({counts.byClient.internal || 0})
            </option>
            {clients.map((c) => {
              const count = counts.byClient[c.name] || 0;
              return (
                <option key={c.id} value={c.name}>
                  [{c.code}] {c.name} {count > 0 ? `(${count})` : ''}
                </option>
              );
            })}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
        </div>

        {/* Catégorie métier */}
        {showCategoryFilter && categories.length > 0 && (
          <div className="relative">
            <select
              value={filters.category || 'all'}
              onChange={(e) => onChange({ ...filters, category: e.target.value })}
              aria-label="Filtrer par catégorie"
              className="px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] appearance-none cursor-pointer font-medium"
            >
              <option value="all">Toutes catégories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
          </div>
        )}

        {/* Employé responsable (espace commun) */}
        {showEmployeeFilter && employees.length > 0 && (
          <div className="relative">
            <select
              value={filters.employee || 'all'}
              onChange={(e) => onChange({ ...filters, employee: e.target.value })}
              aria-label="Filtrer par responsable"
              className="px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] appearance-none cursor-pointer font-medium max-w-48 truncate"
            >
              <option value="all">Tous les responsables</option>
              {employees.map((emp) => (
                <option key={emp.uid} value={emp.uid}>
                  {emp.firstName} {emp.lastName}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
          </div>
        )}

        {/* Publication */}
        {showPublicationFilter && (
          <div className="relative">
            <select
              value={filters.publication || 'all'}
              onChange={(e) => onChange({ ...filters, publication: e.target.value })}
              aria-label="Filtrer par publication"
              className="px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] appearance-none cursor-pointer font-medium"
            >
              <option value="all">Toutes publications</option>
              <option value="published">Publiées</option>
              <option value="draft">Brouillons</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
          </div>
        )}

        {/* Bornes d'échéance */}
        {showDateRange && (
          <>
            <label className="inline-flex items-center gap-1.5 text-[#667085] dark:text-slate-400">
              <span>Échéance du</span>
              <input
                type="date"
                value={filters.dateFrom || ''}
                onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
                className="px-2 py-1 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md font-mono-num text-[#172D4D] dark:text-slate-100"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#667085] dark:text-slate-400">
              <span>au</span>
              <input
                type="date"
                value={filters.dateTo || ''}
                onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
                className="px-2 py-1 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md font-mono-num text-[#172D4D] dark:text-slate-100"
              />
            </label>
          </>
        )}

        {/* Tri */}
        {sortBy && onSortChange && (
          <div className="relative">
            <select
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as TaskSortField)}
              aria-label="Trier les tâches"
              className="px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 bg-white dark:bg-[#0F172A] appearance-none cursor-pointer font-medium"
            >
              <option value="dueAt">Trier par échéance</option>
              <option value="priority">Trier par priorité</option>
              <option value="updatedAt">Plus récentes</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#667085] dark:text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
          </div>
        )}

        {/* Réinitialisation rapide */}
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#DC4545] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3 h-3" />
            Réinitialiser ({activeFilterCount})
          </button>
        )}
      </div>

      {/* Ligne 3 : Résumé des critères actifs révocables */}
      {activePills.length > 0 && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#667085] dark:text-slate-400 mr-1 inline-flex items-center gap-1">
            <Filter className="w-3 h-3 text-[#3578C8]" />
            Filtres actifs ({activePills.length}) :
          </span>

          {activePills.map((pill) => (
            <span
              key={pill.key}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md bg-[#EAF2FC] dark:bg-[#172A45] text-[#172D4D] dark:text-blue-100 border border-[#3578C8]/25 dark:border-blue-500/30"
            >
              <span className="text-[#667085] dark:text-slate-400 text-[10px] font-semibold uppercase">
                {pill.label} :
              </span>
              <strong className="font-semibold">{pill.valueLabel}</strong>
              <button
                type="button"
                onClick={() => handleRemovePill(pill.key, pill.type)}
                className="hover:bg-[#3578C8]/20 dark:hover:bg-blue-400/20 rounded p-0.5 cursor-pointer transition-colors"
                title={`Retirer le filtre ${pill.label}`}
                aria-label={`Retirer le filtre ${pill.label}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}

          <button
            type="button"
            onClick={onReset}
            className="text-[11px] font-semibold text-[#3578C8] dark:text-blue-400 hover:underline cursor-pointer ml-1.5"
          >
            Tout effacer
          </button>
        </div>
      )}
    </div>
  );
}
