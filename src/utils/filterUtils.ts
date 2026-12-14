import type { Task, TaskLabel, TaskPriority, TaskStatus, UserPublic } from '../types';
import { isTaskOverdue } from './dateUtils';
import { getTaskLabelNames, matchesKeywords } from './searchUtils';
import { PRIORITY_LABELS, STATUS_LABELS } from './taskUtils';

export interface CombinedTaskFilterState {
  search: string;
  priority: string; // 'all' | TaskPriority
  department: string; // 'all' | string
  client?: string; // 'all' | 'internal' | clientName or clientId
  labelFilter: string; // 'all' | specific labelId
  selectedLabelIds: string[]; // multi-select custom labels support
  status: string; // 'all' | 'overdue' | TaskStatus
  payment: string; // 'all' | 'settled' | 'unsettled' | 'pending_review'
  category?: string; // 'all' | string
  publication?: string; // 'all' | 'published' | 'draft'
  employee?: string; // 'all' | uid (for shared workspace)
  dateFrom?: string;
  dateTo?: string;
}

export const DEFAULT_FILTER_STATE: CombinedTaskFilterState = {
  search: '',
  priority: 'all',
  department: 'all',
  client: 'all',
  labelFilter: 'all',
  selectedLabelIds: [],
  status: 'all',
  payment: 'all',
  category: 'all',
  publication: 'all',
  employee: 'all',
  dateFrom: '',
  dateTo: '',
};

const DEFAULT_COMPANY_DEPARTMENTS = [
  'Administration',
  'Direction & Stratégie',
  'Développement & Technique',
  'Finance & Comptabilité',
  'Marketing & Commercial',
  'Opérations',
  'Ressources humaines',
  'Support client',
];

/**
 * Résout le département d'une tâche à partir du profil du responsable,
 * des étiquettes de département assignées ou de la catégorie métier.
 */
export function resolveTaskDepartment(
  task: Task,
  userDirectory: UserPublic[] = [],
  labelMap: Map<string, TaskLabel> = new Map()
): string | null {
  // 1. Département explicite de l'employé responsable
  const owner = userDirectory.find((u) => u.uid === task.ownerId);
  if (owner?.department && owner.department.trim()) {
    return owner.department.trim();
  }

  // 2. Étiquette personnalisée appartenant au groupe 'department'
  if (task.labelIds && task.labelIds.length > 0) {
    for (const lid of task.labelIds) {
      const lbl = labelMap.get(lid);
      if (lbl && lbl.group === 'department') {
        return lbl.name.replace(/^département\s+/i, '').trim();
      }
    }
  }

  // 3. Correspondance avec la catégorie de la tâche
  if (task.category && task.category.trim()) {
    return task.category.trim();
  }

  return null;
}

/**
 * Détecte la liste consolidée et dédupliquée de tous les départements existants.
 */
export function getAvailableDepartments(
  tasks: Task[] = [],
  userDirectory: UserPublic[] = [],
  taskLabels: TaskLabel[] = []
): string[] {
  const set = new Set<string>();

  // Départements issus du répertoire des utilisateurs
  userDirectory.forEach((u) => {
    if (u.department && u.department.trim()) {
      set.add(u.department.trim());
    }
  });

  // Départements issus des étiquettes groupe 'department'
  taskLabels.forEach((l) => {
    if (l.group === 'department' && l.name.trim()) {
      set.add(l.name.replace(/^département\s+/i, '').trim());
    }
  });

  // Départements résolus sur les tâches
  const labelMap = new Map(taskLabels.map((l) => [l.id, l]));
  tasks.forEach((t) => {
    const dep = resolveTaskDepartment(t, userDirectory, labelMap);
    if (dep) set.add(dep);
  });

  // Ajouter les départements par défaut pour guider l'utilisateur
  DEFAULT_COMPANY_DEPARTMENTS.forEach((d) => set.add(d));

  return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
}

export interface FilterCountSummary {
  total: number;
  filtered: number;
  byPriority: Record<TaskPriority | 'all', number>;
  byDepartment: Record<string, number>;
  byClient: Record<string, number>;
  byLabel: Record<string, number>;
  byStatus: Record<string, number>;
  byPayment: Record<string, number>;
}

/**
 * Applique le filtre combiné multi-critères et calcule les décomptes statistiques.
 */
export function applyCombinedTaskFilters(
  tasks: Task[],
  filters: CombinedTaskFilterState,
  options: {
    todayISO: string;
    globalSearchQuery?: string;
    userDirectory?: UserPublic[];
    labelMap?: Map<string, TaskLabel>;
  }
): {
  filteredTasks: Task[];
  counts: FilterCountSummary;
  activeFilterCount: number;
} {
  const { todayISO, globalSearchQuery = '', userDirectory = [], labelMap = new Map() } = options;
  const combinedQuery = `${globalSearchQuery} ${filters.search}`.trim();

  // Décompte de départ
  const counts: FilterCountSummary = {
    total: tasks.length,
    filtered: 0,
    byPriority: { all: tasks.length, low: 0, normal: 0, high: 0, urgent: 0 },
    byDepartment: {},
    byClient: { internal: 0 },
    byLabel: {},
    byStatus: { all: tasks.length, overdue: 0 },
    byPayment: { all: tasks.length, settled: 0, unsettled: 0, pending_review: 0 },
  };

  // Calcul des décomptes bruts sur le jeu de tâches
  tasks.forEach((t) => {
    // Priorité
    if (t.priority && counts.byPriority[t.priority] !== undefined) {
      counts.byPriority[t.priority] += 1;
    }

    // Département
    const dep = resolveTaskDepartment(t, userDirectory, labelMap);
    if (dep) {
      counts.byDepartment[dep] = (counts.byDepartment[dep] || 0) + 1;
    }

    // Client
    if (t.clientName && t.clientName.trim()) {
      const cKey = t.clientName.trim();
      counts.byClient[cKey] = (counts.byClient[cKey] || 0) + 1;
    } else {
      counts.byClient.internal = (counts.byClient.internal || 0) + 1;
    }

    // Étiquettes
    if (t.labelIds) {
      t.labelIds.forEach((lid) => {
        counts.byLabel[lid] = (counts.byLabel[lid] || 0) + 1;
      });
    }

    // Statut & Retard
    counts.byStatus[t.status] = (counts.byStatus[t.status] || 0) + 1;
    if (isTaskOverdue(t.dueAt, t.status, todayISO)) {
      counts.byStatus.overdue += 1;
    }

    // Règlement
    if (t.paymentStatus === 'settled') counts.byPayment.settled += 1;
    else if (t.paymentStatus === 'unsettled') counts.byPayment.unsettled += 1;
    if (t.status !== 'completed') counts.byPayment.pending_review += 1;
  });

  // Filtrage combiné effectif
  const filteredTasks = tasks.filter((t) => {
    // 1. Recherche plein texte insensible à la casse et aux accents
    if (
      combinedQuery &&
      !matchesKeywords(combinedQuery, [
        t.taskCode,
        t.clientName,
        t.clientCode,
        t.title,
        t.description,
        t.category,
        t.ownerName,
        t.creatorName,
        resolveTaskDepartment(t, userDirectory, labelMap),
        ...getTaskLabelNames(t, labelMap),
      ])
    ) {
      return false;
    }

    // 2. Filtre Priorité
    if (filters.priority !== 'all' && t.priority !== filters.priority) {
      return false;
    }

    // 3. Filtre Département
    if (filters.department !== 'all') {
      const taskDep = resolveTaskDepartment(t, userDirectory, labelMap);
      if (!taskDep || taskDep.toLowerCase() !== filters.department.toLowerCase()) {
        return false;
      }
    }

    // 3b. Filtre Client
    if (filters.client && filters.client !== 'all') {
      if (filters.client === 'internal') {
        if (t.clientName && t.clientName.trim()) return false;
      } else {
        const matchByName =
          t.clientName && t.clientName.trim().toLowerCase() === filters.client.toLowerCase();
        const matchById = t.clientId && t.clientId === filters.client;
        if (!matchByName && !matchById) return false;
      }
    }

    // 4. Filtre Étiquettes personnalisées (sélection simple ou multi-sélection)
    if (filters.labelFilter !== 'all' && !(t.labelIds || []).includes(filters.labelFilter)) {
      return false;
    }
    if (filters.selectedLabelIds.length > 0) {
      const taskLids = t.labelIds || [];
      const hasAllSelected = filters.selectedLabelIds.every((lid) => taskLids.includes(lid));
      if (!hasAllSelected) return false;
    }

    // 5. Filtre Statut & Retard
    if (filters.status === 'overdue') {
      if (!isTaskOverdue(t.dueAt, t.status, todayISO)) return false;
    } else if (filters.status !== 'all' && t.status !== filters.status) {
      return false;
    }

    // 6. Filtre Règlement financier
    if (filters.payment === 'settled' && t.paymentStatus !== 'settled') return false;
    if (filters.payment === 'unsettled' && t.paymentStatus !== 'unsettled') return false;
    if (filters.payment === 'pending_review' && t.status === 'completed') return false;

    // 7. Filtre Catégorie
    if (filters.category && filters.category !== 'all' && t.category !== filters.category) {
      return false;
    }

    // 8. Filtre Publication (brouillon vs publié)
    if (filters.publication && filters.publication !== 'all' && t.publicationStatus !== filters.publication) {
      return false;
    }

    // 9. Filtre Employé (espace partagé)
    if (filters.employee && filters.employee !== 'all' && t.ownerId !== filters.employee) {
      return false;
    }

    // 10. Bornes temporelles d'échéance
    if (filters.dateFrom && t.dueAt < filters.dateFrom) return false;
    if (filters.dateTo && t.dueAt > filters.dateTo) return false;

    return true;
  });

  counts.filtered = filteredTasks.length;

  // Compter le nombre de critères actifs non par défaut
  let activeFilterCount = 0;
  if (filters.search.trim()) activeFilterCount += 1;
  if (filters.priority !== 'all') activeFilterCount += 1;
  if (filters.department !== 'all') activeFilterCount += 1;
  if (filters.client && filters.client !== 'all') activeFilterCount += 1;
  if (filters.labelFilter !== 'all') activeFilterCount += 1;
  if (filters.selectedLabelIds.length > 0) activeFilterCount += filters.selectedLabelIds.length;
  if (filters.status !== 'all') activeFilterCount += 1;
  if (filters.payment !== 'all') activeFilterCount += 1;
  if (filters.category && filters.category !== 'all') activeFilterCount += 1;
  if (filters.publication && filters.publication !== 'all') activeFilterCount += 1;
  if (filters.employee && filters.employee !== 'all') activeFilterCount += 1;
  if (filters.dateFrom) activeFilterCount += 1;
  if (filters.dateTo) activeFilterCount += 1;

  return { filteredTasks, counts, activeFilterCount };
}

export interface ActivePillDescriptor {
  key: string;
  type: keyof CombinedTaskFilterState;
  label: string;
  valueLabel: string;
}

/**
 * Construit les descripteurs des filtres actifs pour affichage sous forme de pastilles révocables.
 */
export function buildActiveFilterPills(
  filters: CombinedTaskFilterState,
  labelMap: Map<string, TaskLabel> = new Map()
): ActivePillDescriptor[] {
  const pills: ActivePillDescriptor[] = [];

  if (filters.search.trim()) {
    pills.push({
      key: 'search',
      type: 'search',
      label: 'Recherche',
      valueLabel: `« ${filters.search.trim()} »`,
    });
  }

  if (filters.priority !== 'all') {
    const prioLabel = PRIORITY_LABELS[filters.priority as TaskPriority] || filters.priority;
    pills.push({
      key: 'priority',
      type: 'priority',
      label: 'Priorité',
      valueLabel: prioLabel,
    });
  }

  if (filters.department !== 'all') {
    pills.push({
      key: 'department',
      type: 'department',
      label: 'Département',
      valueLabel: filters.department,
    });
  }

  if (filters.client && filters.client !== 'all') {
    pills.push({
      key: 'client',
      type: 'client',
      label: 'Client',
      valueLabel: filters.client === 'internal' ? 'Travail interne' : filters.client,
    });
  }

  if (filters.labelFilter !== 'all') {
    const lbl = labelMap.get(filters.labelFilter);
    pills.push({
      key: `label_${filters.labelFilter}`,
      type: 'labelFilter',
      label: 'Étiquette',
      valueLabel: lbl?.name || filters.labelFilter,
    });
  }

  filters.selectedLabelIds.forEach((lid) => {
    const lbl = labelMap.get(lid);
    pills.push({
      key: `selected_${lid}`,
      type: 'selectedLabelIds',
      label: 'Étiquette',
      valueLabel: lbl?.name || lid,
    });
  });

  if (filters.status !== 'all') {
    const stLabel = filters.status === 'overdue' ? 'En retard' : STATUS_LABELS[filters.status as TaskStatus] || filters.status;
    pills.push({
      key: 'status',
      type: 'status',
      label: 'Statut',
      valueLabel: stLabel,
    });
  }

  if (filters.payment !== 'all') {
    const payLabel =
      filters.payment === 'settled'
        ? 'Déjà payé / soldé'
        : filters.payment === 'unsettled'
        ? 'Non soldé'
        : 'En attente clôture';
    pills.push({
      key: 'payment',
      type: 'payment',
      label: 'Règlement',
      valueLabel: payLabel,
    });
  }

  if (filters.category && filters.category !== 'all') {
    pills.push({
      key: 'category',
      type: 'category',
      label: 'Catégorie',
      valueLabel: filters.category,
    });
  }

  if (filters.publication && filters.publication !== 'all') {
    pills.push({
      key: 'publication',
      type: 'publication',
      label: 'Publication',
      valueLabel: filters.publication === 'published' ? 'Publiées' : 'Brouillons',
    });
  }

  return pills;
}
