import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Timestamp } from 'firebase/firestore';
import type { Mission, MissionAssignment, Task, TaskLabel, UserPublic } from '../src/types';
import {
  addDaysISO,
  getCurrentTimeDouala,
  getMonthGridISO,
  getPreviousWeekRangeDouala,
  getWeekDatesISO,
  isAfterOrEqualLocalTime,
  isTaskOverdue,
  isTaskScheduledForToday,
} from '../src/utils/dateUtils';
import {
  DEFAULT_FILTER_STATE,
  applyCombinedTaskFilters,
  getAvailableDepartments,
  resolveTaskDepartment,
} from '../src/utils/filterUtils';
import {
  matchesKeywords,
  normalizeSearchText,
  searchWorkspaceItems,
} from '../src/utils/searchUtils';
import {
  buildReportCsvContent,
  clampManualProgress,
  computeAutoProgress,
  computeReportMetrics,
  escapeCsvCell,
  exportReportToPDF,
  formatPaymentStatusLabel,
  PAYMENT_STATUS_LABELS,
  sanitizeText,
  selectTodayUnsettledTasks,
} from '../src/utils/taskUtils';
import {
  createDefaultDashboardConfig,
  createPresetDashboardConfig,
  EMPLOYEE_WIDGET_CATALOG,
  moveWidgetByDelta,
  normalizeDashboardConfig,
  selectDailyPriorityTasks,
  setWidgetSpan,
  toggleWidgetVisibility,
} from '../src/utils/dashboardWidgets';
import {
  generateStructuredTaskCode,
  normalizeClientCode,
  suggestClientCode,
} from '../src/services/clients/clientService';
import { countUserTasksPlannedForDate } from '../src/services/notifications/notificationService';
import { isFirestoreOfflineOrUnavailable } from '../src/services/firebase/config';

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error('        ', err instanceof Error ? err.message : err);
  }
}

function fakeTimestamp(isoDate: string): Timestamp {
  const date = new Date(`${isoDate}T10:00:00+01:00`);
  return {
    toDate: () => date,
    toMillis: () => date.getTime(),
  } as unknown as Timestamp;
}

console.log('\n=== WELLBORNE FLOW — Suite de tests métier & intégrité des règles ===\n');

// 1. Dates & retards (Africa/Douala)
runTest('Détection automatique de retard sur tâche active échue', () => {
  assert.equal(isTaskOverdue('2026-11-20', 'in_progress', '2026-11-23'), true);
  assert.equal(isTaskOverdue('2026-11-23', 'todo', '2026-11-23'), false);
  assert.equal(isTaskOverdue('2026-11-25', 'blocked', '2026-11-23'), false);
});

runTest('Les tâches terminées ou annulées ne sont jamais marquées en retard', () => {
  assert.equal(isTaskOverdue('2026-11-01', 'completed', '2026-11-23'), false);
  assert.equal(isTaskOverdue('2026-11-01', 'cancelled', '2026-11-23'), false);
});

runTest('Détection des tâches du jour (planifiées ou échéance aujourd’hui)', () => {
  assert.equal(isTaskScheduledForToday('2026-11-23', '2026-11-28', '2026-11-23'), true);
  assert.equal(isTaskScheduledForToday('2026-11-20', '2026-11-23', '2026-11-23'), true);
  assert.equal(isTaskScheduledForToday('2026-11-20', '2026-11-25', '2026-11-23'), false);
});

runTest('Calcul exact de la semaine précédente lundi -> dimanche (Africa/Douala)', () => {
  // 2026-11-23 est un lundi -> semaine précédente = 2026-11-16 (lun) au 2026-11-22 (dim)
  const mondayRef = new Date('2026-11-23T06:00:00+01:00');
  const range = getPreviousWeekRangeDouala(mondayRef);
  assert.equal(range.start, '2026-11-16');
  assert.equal(range.end, '2026-11-22');

  // 2026-11-22 est un dimanche -> semaine précédente = 2026-11-09 au 2026-11-15
  const sundayRef = new Date('2026-11-22T20:00:00+01:00');
  const sundayRange = getPreviousWeekRangeDouala(sundayRef);
  assert.equal(sundayRange.start, '2026-11-09');
  assert.equal(sundayRange.end, '2026-11-15');
});

runTest('Grille calendrier hebdomadaire (7 jours lundi->dimanche) et mensuelle (42 cellules)', () => {
  const week = getWeekDatesISO('2026-11-25');
  assert.equal(week.length, 7);
  assert.equal(week[0], '2026-11-23');
  assert.equal(week[6], '2026-11-29');

  const grid = getMonthGridISO(2026, 10); // Novembre 2026
  assert.equal(grid.length, 42);
  assert.equal(addDaysISO('2026-11-30', 1), '2026-12-01');
});

// 2. Progression automatique et manuelle
runTest('Calcul de progression automatique depuis les sous-tâches', () => {
  assert.equal(computeAutoProgress(0, 0), 0);
  assert.equal(computeAutoProgress(1, 3), 33);
  assert.equal(computeAutoProgress(2, 3), 67);
  assert.equal(computeAutoProgress(4, 4), 100);
});

runTest('Bornage de progression manuelle (0-99% avant complétion, 100% si terminée)', () => {
  assert.equal(clampManualProgress(100, false), 99);
  assert.equal(clampManualProgress(-15, false), 0);
  assert.equal(clampManualProgress(42.6, false), 43);
  assert.equal(clampManualProgress(40, true), 100);
});

runTest('Nettoyage et troncature de chaînes pour respecter le blueprint', () => {
  assert.equal(sanitizeText('  Bonjour WELLBORNE FLOW  ', 10), 'Bonjour WE');
});

// 3. Rapports & formule officielle de taux de réalisation
runTest('Formule officielle des rapports : taux de réalisation vs progression active', () => {
  const sampleTasks: Task[] = [
    // Tâche 1 : attendue dans la période, terminée à temps
    {
      id: 't1',
      title: 'Tâche 1',
      description: '',
      createdBy: 'u1',
      creatorName: 'Alice',
      ownerId: 'u1',
      ownerName: 'Alice',
      source: 'personal',
      startAt: '2026-11-16',
      plannedDate: '2026-11-17',
      dueAt: '2026-11-18',
      priority: 'normal',
      category: 'Opérations',
      status: 'completed',
      publicationStatus: 'published',
      progressMode: 'auto',
      progress: 100,
      subtaskCount: 2,
      completedSubtaskCount: 2,
      completedAt: fakeTimestamp('2026-11-18'),
      deletedAt: null,
      createdAt: fakeTimestamp('2026-11-16'),
      updatedAt: fakeTimestamp('2026-11-18'),
    },
    // Tâche 2 : attendue dans la période, terminée en retard
    {
      id: 't2',
      title: 'Tâche 2',
      description: '',
      createdBy: 'u1',
      creatorName: 'Alice',
      ownerId: 'u1',
      ownerName: 'Alice',
      source: 'personal',
      startAt: '2026-11-16',
      plannedDate: '2026-11-17',
      dueAt: '2026-11-18',
      priority: 'high',
      category: 'Opérations',
      status: 'completed',
      publicationStatus: 'published',
      progressMode: 'manual',
      progress: 100,
      subtaskCount: 0,
      completedSubtaskCount: 0,
      completedAt: fakeTimestamp('2026-11-20'),
      deletedAt: null,
      createdAt: fakeTimestamp('2026-11-16'),
      updatedAt: fakeTimestamp('2026-11-20'),
    },
    // Tâche 3 : attendue dans la période, encore en cours (60%) et en retard
    {
      id: 't3',
      title: 'Tâche 3',
      description: '',
      createdBy: 'u1',
      creatorName: 'Alice',
      ownerId: 'u1',
      ownerName: 'Alice',
      source: 'mission',
      missionId: 'm1',
      assignmentId: 'm1_u1',
      startAt: '2026-11-16',
      plannedDate: '2026-11-21',
      dueAt: '2026-11-19',
      priority: 'urgent',
      category: 'Développement',
      status: 'in_progress',
      publicationStatus: 'published',
      progressMode: 'manual',
      progress: 60,
      subtaskCount: 0,
      completedSubtaskCount: 0,
      completedAt: null,
      deletedAt: null,
      createdAt: fakeTimestamp('2026-11-16'),
      updatedAt: fakeTimestamp('2026-11-21'),
    },
    // Tâche 4 : supprimée logiquement (doit être exclue)
    {
      id: 't4',
      title: 'Tâche supprimée',
      description: '',
      createdBy: 'u1',
      creatorName: 'Alice',
      ownerId: 'u1',
      ownerName: 'Alice',
      source: 'personal',
      startAt: '2026-11-16',
      plannedDate: '2026-11-18',
      dueAt: '2026-11-18',
      priority: 'low',
      category: 'Administration',
      status: 'cancelled',
      publicationStatus: 'published',
      progressMode: 'manual',
      progress: 0,
      subtaskCount: 0,
      completedSubtaskCount: 0,
      completedAt: null,
      deletedAt: fakeTimestamp('2026-11-17'),
      createdAt: fakeTimestamp('2026-11-16'),
      updatedAt: fakeTimestamp('2026-11-17'),
    },
  ];

  // Mission multi-employés : deux affectations totalement indépendantes (u1 acceptée/validée, u2 refusée)
  const sampleAssignments: MissionAssignment[] = [
    {
      id: 'm1_u1',
      missionId: 'm1',
      missionTitle: 'Audit trimestriel',
      employeeId: 'u1',
      employeeName: 'Alice',
      assignedBy: 'mgr1',
      assignedByName: 'Marc',
      acceptanceStatus: 'accepted',
      workStatus: 'approved',
      taskId: 'm_m1_u1',
      progress: 100,
      priority: 'high',
      startAt: '2026-11-16',
      dueAt: '2026-11-20',
      createdAt: fakeTimestamp('2026-11-16'),
      updatedAt: fakeTimestamp('2026-11-19'),
    },
    {
      id: 'm1_u2',
      missionId: 'm1',
      missionTitle: 'Audit trimestriel',
      employeeId: 'u2',
      employeeName: 'Paul',
      assignedBy: 'mgr1',
      assignedByName: 'Marc',
      acceptanceStatus: 'rejected',
      workStatus: 'not_started',
      progress: 0,
      priority: 'high',
      startAt: '2026-11-16',
      dueAt: '2026-11-20',
      rejectionReason: 'En congé annuel',
      createdAt: fakeTimestamp('2026-11-16'),
      updatedAt: fakeTimestamp('2026-11-16'),
    },
  ];

  const result = computeReportMetrics(
    sampleTasks,
    sampleAssignments,
    '2026-11-16',
    '2026-11-22',
    '2026-11-23'
  );

  // 2 attendues terminées sur 3 attendues = 67%
  assert.equal(result.totals.tasksExpectedInPeriod, 3);
  assert.equal(result.totals.tasksCompletedInPeriod, 2);
  assert.equal(result.completionRate, 67);
  assert.equal(result.totals.tasksCompletedOnTime, 1);
  assert.equal(result.totals.tasksCompletedLate, 1);
  assert.equal(result.totals.tasksActive, 1);
  assert.equal(result.totals.tasksOverdue, 1);
  assert.equal(result.totals.tasksDeferred, 1);
  assert.equal(result.totals.averageActiveProgress, 60);
  assert.equal(result.totals.missionsReceived, 2);
  assert.equal(result.totals.missionsAccepted, 1);
  assert.equal(result.totals.missionsRejected, 1);
  assert.equal(result.totals.approvedCount, 1);

  const inverted = computeReportMetrics(
    sampleTasks,
    sampleAssignments,
    '2026-11-22',
    '2026-11-16',
    '2026-11-23'
  );
  assert.deepEqual(inverted, result);
});

// 4. Vérification statique des invariants critiques de firestore.rules
runTest('Invariants de sécurité statiques dans firestore.rules', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Default deny présent
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  // Vérification email_verified obligatoire
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  // Immutabilité des journaux d'audit
  assert.match(rules, /match \/auditLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
  // Immutabilité des preuves de rappel
  assert.match(rules, /match \/reminderDeliveries\/\{deliveryId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
  // Pas de allow list ouvert à tout utilisateur connecté sans filtre
  assert.equal(/allow list:\s*if\s*isSignedIn\(\)\s*;/.test(rules), false);
  // Vérification atomique + repli séquentiel d'acceptation de mission
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/tasks\/\$\(incoming\(\)\.taskId\)\)/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/tasks\/\$\(incoming\(\)\.taskId\)\)/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/missionAssignments\/\$\(missionId \+ '_' \+ request\.auth\.uid\)\)/);
  assert.match(rules, /existing\(\)\.acceptanceStatus == 'accepted' && \(!\('taskId' in existing\(\)\) \|\| existing\(\)\.taskId == null\)/);
  // Vérification que l'employé ne peut pas créer une tâche de mission pour l'affectation d'un autre
  assert.match(
    rules,
    /get\(\/databases\/\$\(database\)\/documents\/missionAssignments\/\$\(incoming\(\)\.assignmentId\)\)\.data\.employeeId == request\.auth\.uid/
  );
  // Vérification de la collection taskLabels et des étiquettes sur tasks
  assert.match(rules, /match \/taskLabels\/\{labelId\}/);
  assert.match(rules, /function isValidTaskLabel\(data\)/);
  assert.match(rules, /labelIds/);
  // Vérification des pièces jointes jusqu'à 1 Go (1 073 741 824 octets) + messagerie sécurisée
  assert.match(rules, /function isValidAttachments\(listData\)/);
  assert.match(rules, /1073741824/);
  assert.match(rules, /'attachments'/);
  assert.match(rules, /data\.periodKind in \['daily', 'weekly', 'monthly', 'custom'\]/);
  assert.match(rules, /function isValidMessage\(data\)/);
  assert.match(rules, /match \/messages\/\{messageId\}[\s\S]*isValidMessage\(incoming\(\)\)/);
  assert.match(rules, /request\.auth\.uid in resource\.data\.participants/);
  assert.match(rules, /data\.entityType in \['task', 'mission', 'assignment', 'report', 'account', 'message', 'daily_report', 'client'\]/);
  // Vérification du serveur de streaming par morceaux pour les fichiers jusqu'à 1 Go
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.match(serverSrc, /1024 \* 1024 \* 1024/);
  assert.match(serverSrc, /\/api\/files\/init/);
  assert.match(serverSrc, /\/api\/files\/upload\/:fileId\/chunk/);
  assert.match(serverSrc, /\/api\/files\/complete\/:fileId/);
  // Vérification miroir identique dans firebase/firestore.rules
  const mirrored = fs.readFileSync(path.resolve(process.cwd(), 'firebase/firestore.rules'), 'utf8');
  assert.equal(rules, mirrored);
});

// 5. Recherche globale insensible aux accents et multi-mots-clés
runTest('Normalisation et correspondance multi-mots-clés (insensible aux accents)', () => {
  assert.equal(normalizeSearchText('  Évaluation Trimestrielle — Développement  '), 'evaluation trimestrielle — developpement');
  assert.equal(matchesKeywords('evaluation dev', ['Évaluation annuelle', 'Développement']), true);
  assert.equal(matchesKeywords('audit finance', ['Audit comptable', 'Direction']), false);
});

runTest('Recherche globale instantanée tâches + missions avec déduplication', () => {
  const sharedTask: Task = {
    id: 'task-shared',
    title: 'Préparer le bilan budgétaire',
    description: 'Consolidation des chiffres Q4',
    createdBy: 'u1',
    creatorName: 'Alice Ndongo',
    ownerId: 'u1',
    ownerName: 'Alice Ndongo',
    source: 'personal',
    startAt: '2026-11-20',
    plannedDate: '2026-11-23',
    dueAt: '2026-11-25',
    priority: 'high',
    category: 'Administration',
    status: 'in_progress',
    publicationStatus: 'published',
    progressMode: 'manual',
    progress: 50,
    subtaskCount: 0,
    completedSubtaskCount: 0,
    deletedAt: null,
    createdAt: fakeTimestamp('2026-11-20'),
    updatedAt: fakeTimestamp('2026-11-23'),
  };

  const mission: Mission = {
    id: 'mis-1',
    title: 'Déploiement bilan sécurité réseau',
    description: 'Audit complet des postes Douala',
    objectives: 'Sécuriser 100% des postes',
    instructions: 'Suivre la procédure interne',
    createdBy: 'mgr1',
    creatorName: 'Marc Fotso',
    startAt: '2026-11-20',
    dueAt: '2026-11-30',
    priority: 'urgent',
    status: 'published',
    category: 'Développement',
    checklistTemplate: [],
    assignedEmployeeIds: ['u1'],
    createdAt: fakeTimestamp('2026-11-20'),
    updatedAt: fakeTimestamp('2026-11-20'),
  };

  const assignment: MissionAssignment = {
    id: 'mis-1_u1',
    missionId: 'mis-1',
    missionTitle: mission.title,
    employeeId: 'u1',
    employeeName: 'Alice Ndongo',
    assignedBy: 'mgr1',
    assignedByName: 'Marc Fotso',
    acceptanceStatus: 'pending',
    workStatus: 'not_started',
    progress: 0,
    priority: 'urgent',
    startAt: '2026-11-20',
    dueAt: '2026-11-30',
    createdAt: fakeTimestamp('2026-11-20'),
    updatedAt: fakeTimestamp('2026-11-20'),
  };

  const res = searchWorkspaceItems({
    query: 'bilan',
    myTasks: [sharedTask],
    publishedTasks: [sharedTask], // doublon volontaire
    managedMissions: [mission],
    employeeMissions: [mission],
    myAssignments: [assignment],
    managedAssignments: [assignment],
    isManagerOrAdmin: true,
  });

  assert.equal(res.tasks.length, 1);
  assert.equal(res.missions.length, 1);
  assert.equal(res.totalCount, 2);
});

runTest('Recherche globale sur les étiquettes personnalisées (priorité, département, projet)', () => {
  const labels: TaskLabel[] = [
    {
      id: 'lbl-dept-fin',
      name: 'Département Finance',
      group: 'department',
      color: 'blue',
      workspaceVisibility: 'company',
      createdBy: 'u1',
      creatorName: 'Alice Ndongo',
      createdAt: fakeTimestamp('2026-11-20'),
      updatedAt: fakeTimestamp('2026-11-20'),
    },
    {
      id: 'lbl-proj-erp',
      name: 'Migration ERP',
      group: 'project_type',
      color: 'green',
      workspaceVisibility: 'company',
      createdBy: 'u1',
      creatorName: 'Alice Ndongo',
      createdAt: fakeTimestamp('2026-11-20'),
      updatedAt: fakeTimestamp('2026-11-20'),
    },
  ];

  const labeledTask: Task = {
    id: 'task-labeled',
    title: 'Validation des écritures mensuelles',
    description: 'Contrôle comptable',
    createdBy: 'u1',
    creatorName: 'Alice Ndongo',
    ownerId: 'u1',
    ownerName: 'Alice Ndongo',
    source: 'personal',
    startAt: '2026-11-20',
    plannedDate: '2026-11-23',
    dueAt: '2026-11-26',
    priority: 'normal',
    category: 'Administration',
    labelIds: ['lbl-dept-fin', 'lbl-proj-erp'],
    status: 'todo',
    publicationStatus: 'published',
    progressMode: 'manual',
    progress: 0,
    subtaskCount: 0,
    completedSubtaskCount: 0,
    deletedAt: null,
    createdAt: fakeTimestamp('2026-11-20'),
    updatedAt: fakeTimestamp('2026-11-20'),
  };

  const byDept = searchWorkspaceItems({
    query: 'departement finance',
    myTasks: [labeledTask],
    publishedTasks: [],
    managedMissions: [],
    employeeMissions: [],
    myAssignments: [],
    managedAssignments: [],
    isManagerOrAdmin: false,
    taskLabels: labels,
  });

  const byProject = searchWorkspaceItems({
    query: 'erp',
    myTasks: [labeledTask],
    publishedTasks: [],
    managedMissions: [],
    employeeMissions: [],
    myAssignments: [],
    managedAssignments: [],
    isManagerOrAdmin: false,
    taskLabels: labels,
  });

  assert.equal(byDept.tasks.length, 1);
  assert.equal(byDept.tasks[0].id, 'task-labeled');
  assert.equal(byProject.tasks.length, 1);
  assert.equal(byProject.tasks[0].id, 'task-labeled');
});

// 6. Export CSV tableur (Excel FR / International) & sécurité formules
runTest('Échappement CSV RFC 4180 et protection contre l’injection de formules Excel', () => {
  assert.equal(escapeCsvCell('Bilan "Q4"'), '"Bilan ""Q4"""');
  assert.equal(escapeCsvCell('=SUM(A1:A10)'), '"\'=SUM(A1:A10)"');
  assert.equal(escapeCsvCell('+237690000000'), '"+237690000000"');
  assert.equal(escapeCsvCell('+CMD|\' /C calc\'!A0'), '"\'+CMD|\' /C calc\'!A0"');
  assert.equal(escapeCsvCell('@malicious'), '"\'@malicious"');
  assert.equal(escapeCsvCell(-12), '"-12"');
  assert.equal(escapeCsvCell(null), '""');
});

runTest('Génération CSV des rapports de performance (complet + tableaux plats Excel/Sheets)', () => {
  const sampleTotals = {
    tasksCreated: 4,
    tasksPlanned: 4,
    tasksExpectedInPeriod: 3,
    tasksCompletedInPeriod: 2,
    tasksCompletedOnTime: 1,
    tasksCompletedLate: 1,
    tasksActive: 1,
    tasksOverdue: 1,
    tasksDeferred: 0,
    missionsReceived: 2,
    missionsAccepted: 1,
    missionsRejected: 1,
    submissionsCount: 1,
    approvedCount: 1,
    averageActiveProgress: 60,
  };

  const breakdown = [
    {
      name: 'Alice Ndongo',
      department: 'Finance',
      total: 4,
      expected: 3,
      completed: 2,
      completedOnTime: 1,
      completedLate: 1,
      overdue: 1,
      averageActiveProgress: 60,
      missionsReceived: 2,
      missionsApproved: 1,
      completionRate: 67,
    },
  ];

  const csvTasks = [
    {
      title: 'Clôture comptable "Novembre"',
      ownerName: 'Alice Ndongo',
      category: 'Administration',
      labels: ['Finance', 'Priorité haute'],
      priority: 'high' as const,
      status: 'in_progress' as const,
      plannedDate: '2026-11-20',
      dueAt: '2026-11-22',
      progress: 60,
      overdue: true,
    },
  ];

  const csvMissions = [
    {
      missionTitle: 'Audit trimestriel',
      employeeName: 'Alice Ndongo',
      assignedByName: 'Marc Fotso',
      priority: 'urgent' as const,
      acceptanceStatus: 'accepted' as const,
      workStatus: 'approved' as const,
      dueAt: '2026-11-22',
      progress: 100,
    },
  ];

  const completeFr = buildReportCsvContent(
    'Rapport collectif d’activité',
    '2026-11-16',
    '2026-11-22',
    sampleTotals,
    67,
    breakdown,
    {
      dataset: 'complete',
      delimiter: ';',
      companyName: 'NHR Digital',
      generatedByName: 'Marc Fotso',
      tasks: csvTasks,
      missions: csvMissions,
    }
  );

  assert.equal(completeFr.filename, 'wellborne-flow-rapport-2026-11-16-2026-11-22.csv');
  assert.equal(completeFr.content.startsWith('\uFEFF'), true);
  assert.match(completeFr.content, /"NHR Digital"/);
  assert.match(completeFr.content, /"PERFORMANCE PAR COLLABORATEUR"/);
  assert.match(completeFr.content, /"DÉTAIL DES TÂCHES DE LA PÉRIODE"/);
  assert.match(completeFr.content, /"Finance, Priorité haute"/);
  assert.match(completeFr.content, /"DÉTAIL DES MISSIONS DE LA PÉRIODE"/);
  assert.match(completeFr.content, /"Audit trimestriel";"Alice Ndongo"/);

  const flatTasksIntl = buildReportCsvContent(
    'Rapport collectif',
    '2026-11-16',
    '2026-11-22',
    sampleTotals,
    67,
    breakdown,
    {
      dataset: 'tasks',
      delimiter: ',',
      tasks: csvTasks,
    }
  );
  assert.equal(flatTasksIntl.filename, 'wellborne-flow-taches-2026-11-16-2026-11-22.csv');
  const lines = flatTasksIntl.content.replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^"Tâche","Responsable","Catégorie","Étiquettes"/);
  assert.match(lines[1], /"Clôture comptable ""Novembre"""/);

  const flatEmployees = buildReportCsvContent(
    'Rapport collectif',
    '2026-11-16',
    '2026-11-22',
    sampleTotals,
    67,
    breakdown,
    { dataset: 'employees', delimiter: ';' }
  );
  assert.equal(flatEmployees.filename, 'wellborne-flow-collaborateurs-2026-11-16-2026-11-22.csv');
  assert.match(flatEmployees.content, /"Alice Ndongo";"Finance";"4";"3";"2"/);
});

// 8. Widgets personnalisables du tableau de bord employé
runTest('Normalisation, réorganisation, largeur et préréglages des widgets employé', () => {
  const def = createDefaultDashboardConfig();
  assert.equal(def.widgets.length, EMPLOYEE_WIDGET_CATALOG.length);
  assert.equal(def.widgets.find((w) => w.id === 'priority_summary')?.visible, true);
  assert.equal(def.widgets.find((w) => w.id === 'quick_shortcuts')?.visible, true);

  // Déplacement + visibilité + largeur
  const moved = moveWidgetByDelta(def.widgets, 'quick_shortcuts', -1);
  assert.equal(moved[1].id, 'quick_shortcuts');

  const toggled = toggleWidgetVisibility(moved, 'recent_activity');
  assert.equal(toggled.find((w) => w.id === 'recent_activity')?.visible, false);

  const resized = setWidgetSpan(toggled, 'priority_summary', 'full');
  assert.equal(resized.find((w) => w.id === 'priority_summary')?.span, 'full');
  // kpis n'est pas redimensionnable -> reste 'full'
  const kpiUnchanged = setWidgetSpan(resized, 'kpis', 'compact');
  assert.equal(kpiUnchanged.find((w) => w.id === 'kpis')?.span, 'full');

  // Normalisation défensive : routes externes rejetées, widgets manquants restaurés
  const normalized = normalizeDashboardConfig({
    version: 1,
    widgets: [{ id: 'quick_shortcuts', visible: true, span: 'full' }],
    enabledShortcuts: ['create_task', 'unknown_id'],
    customShortcuts: [
      { id: 'c1', label: 'Urgences', to: '/mes-taches?priorite=urgent' },
      { id: 'c2', label: 'Malveillant', to: 'https://evil.example.com' },
    ],
    prioritySummaryLimit: 8,
  });
  assert.equal(normalized.widgets.length, EMPLOYEE_WIDGET_CATALOG.length);
  assert.equal(normalized.widgets[0].id, 'quick_shortcuts');
  assert.deepEqual(normalized.enabledShortcuts, ['create_task']);
  assert.equal(normalized.customShortcuts.length, 1);
  assert.equal(normalized.customShortcuts[0].label, 'Urgences');
  assert.equal(normalized.prioritySummaryLimit, 8);

  // Préréglage Focus quotidien préserve les raccourcis personnalisés
  const focus = createPresetDashboardConfig('daily_focus', normalized);
  assert.equal(focus.widgets[0].id, 'priority_summary');
  assert.equal(focus.customShortcuts.length, 1);
});

runTest('Classement du résumé des tâches prioritaires du jour (retards puis priorité)', () => {
  const baseTask = (overrides: Partial<Task>): Task => ({
    id: 't',
    title: 'Tâche',
    description: '',
    ownerId: 'u1',
    ownerName: 'Alice',
    createdBy: 'u1',
    source: 'personal',
    missionId: null,
    assignmentId: null,
    publicationStatus: 'published',
    status: 'todo',
    priority: 'normal',
    category: 'Opérations',
    startAt: '2026-11-20',
    plannedDate: '2026-11-25',
    dueAt: '2026-11-25',
    progress: 0,
    progressMode: 'manual',
    subtaskCount: 0,
    completedSubtaskCount: 0,
    completedAt: null,
    deletedAt: null,
    createdAt: fakeTimestamp('2026-11-20'),
    updatedAt: fakeTimestamp('2026-11-20'),
    ...overrides,
  });

  const tasks: Task[] = [
    baseTask({ id: 'normal_today', title: 'Normale du jour', priority: 'normal', dueAt: '2026-11-25' }),
    baseTask({ id: 'urgent_today', title: 'Urgente du jour', priority: 'urgent', dueAt: '2026-11-25' }),
    baseTask({ id: 'overdue_high', title: 'Élevée en retard', priority: 'high', dueAt: '2026-11-22' }),
    baseTask({ id: 'done_urgent', title: 'Déjà terminée', priority: 'urgent', status: 'completed', dueAt: '2026-11-22' }),
    baseTask({ id: 'low_future', title: 'Faible future', priority: 'low', plannedDate: '2026-11-29', dueAt: '2026-11-30' }),
  ];

  const allSummary = selectDailyPriorityTasks(tasks, '2026-11-25', 'all', 5);
  assert.equal(allSummary.overdueCount, 1);
  assert.equal(allSummary.highUrgentTodayCount, 2);
  assert.equal(allSummary.dueTodayCount, 2);
  assert.deepEqual(
    allSummary.items.map((t) => t.id),
    ['overdue_high', 'urgent_today', 'normal_today']
  );

  const overdueOnly = selectDailyPriorityTasks(tasks, '2026-11-25', 'overdue', 5);
  assert.deepEqual(
    overdueOnly.items.map((t) => t.id),
    ['overdue_high']
  );
});

// 9. Double validation en 2 étapes & Notification de 21h00 des tâches non soldées
runTest('Libellés et formatage des statuts financiers de règlement', () => {
  assert.equal(PAYMENT_STATUS_LABELS.settled, 'Déjà payé / soldé');
  assert.equal(PAYMENT_STATUS_LABELS.unsettled, 'Non soldé');
  assert.equal(formatPaymentStatusLabel('settled'), 'Déjà payé / soldé');
  assert.equal(formatPaymentStatusLabel('unsettled'), 'Non soldé');
  assert.equal(formatPaymentStatusLabel(null), 'En attente de règlement');
  assert.equal(formatPaymentStatusLabel(undefined), 'En attente de règlement');
});

runTest('Sélection des tâches du jour non soldées pour le cycle 21h00 Africa/Douala', () => {
  const baseTask = (overrides: Partial<Task>): Task => ({
    id: 't',
    title: 'Tâche test',
    description: '',
    ownerId: 'u1',
    ownerName: 'Alice',
    createdBy: 'u1',
    creatorName: 'Alice',
    source: 'personal',
    publicationStatus: 'published',
    status: 'in_progress',
    priority: 'normal',
    category: 'Opérations',
    startAt: '2026-12-09',
    plannedDate: '2026-12-09',
    dueAt: '2026-12-09',
    progress: 50,
    progressMode: 'manual',
    subtaskCount: 0,
    completedSubtaskCount: 0,
    completedAt: null,
    deletedAt: null,
    createdAt: fakeTimestamp('2026-12-09'),
    updatedAt: fakeTimestamp('2026-12-09'),
    ...overrides,
  });

  const sampleList: Task[] = [
    // Tâche 1 : Terminée aujourd'hui mais NON soldée (doit être incluse dans le rappel 21h00)
    baseTask({
      id: 't_unsettled_archived',
      title: 'Audit informatique',
      status: 'completed',
      paymentStatus: 'unsettled',
      completedAt: fakeTimestamp('2026-12-09'),
    }),
    // Tâche 2 : Terminée aujourd'hui et DÉJÀ soldée (doit être exclue du rappel 21h00)
    baseTask({
      id: 't_settled',
      title: 'Installation réseau',
      status: 'completed',
      paymentStatus: 'settled',
      settledAt: fakeTimestamp('2026-12-09'),
      completedAt: fakeTimestamp('2026-12-09'),
    }),
    // Tâche 3 : En cours prévue pour aujourd'hui (doit être incluse)
    baseTask({
      id: 't_in_progress_today',
      title: 'Rédaction rapport',
      status: 'in_progress',
      paymentStatus: null,
    }),
    // Tâche 4 : Validée 1/2 (soumise aujourd'hui) en attente de 2ème validation finale (doit être incluse)
    baseTask({
      id: 't_submitted_today',
      title: 'Contrôle conformité',
      status: 'submitted',
      firstValidatedBy: 'u1',
      firstValidatedByName: 'Alice',
      firstValidatedAt: fakeTimestamp('2026-12-09'),
      paymentStatus: null,
    }),
    // Tâche 5 : Future pour le 2026-12-15 (doit être exclue du rappel 21h00 d'aujourd'hui)
    baseTask({
      id: 't_future',
      title: 'Préparation 2027',
      plannedDate: '2026-12-15',
      dueAt: '2026-12-20',
      createdAt: fakeTimestamp('2026-12-01'),
      status: 'todo',
    }),
  ];

  const selection = selectTodayUnsettledTasks(sampleList, '2026-12-09');
  assert.equal(selection.allUnsettledToday.length, 3);
  assert.deepEqual(
    selection.allUnsettledToday.map((t) => t.id).sort(),
    ['t_in_progress_today', 't_submitted_today', 't_unsettled_archived'].sort()
  );
  assert.equal(selection.settledTodayCount, 1);
  assert.equal(selection.unsettledArchivedCount, 1);
  assert.equal(selection.unsettledActiveCount, 2);
});

runTest('Vérification statique de la règle de double validation et des 2 cases à cocher dans firestore.rules', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // La 1ère validation collaborateur ne peut pas marquer completed, seulement submitted avec firstValidatedBy
  assert.match(rules, /'firstValidatedBy' in incoming\(\) && incoming\(\)\.firstValidatedBy == request\.auth\.uid/);
  assert.match(rules, /incoming\(\)\.publicationStatus == 'published'/);
  assert.match(rules, /incoming\(\)\.status in \['todo', 'in_progress', 'blocked', 'submitted', 'changes_requested', 'cancelled'\]/);

  // La 2ème validation finale administrateur exige obligatoirement le choix des 2 options : settled ou unsettled
  assert.match(rules, /'paymentStatus' in incoming\(\) && incoming\(\)\.paymentStatus in \['settled', 'unsettled'\]/);
  assert.match(rules, /'archivedAt' in incoming\(\) && incoming\(\)\.archivedAt is timestamp/);
  assert.match(rules, /'secondValidatedBy' in incoming\(\) && incoming\(\)\.secondValidatedBy is string/);

  // Clôture completed protégée : seul un administrateur peut clôturer avec statut financier et date d'archivage
  assert.match(rules, /incoming\(\)\.status != 'completed' \|\|/);

  // Les affectations de mission (missionAssignments) exigent aussi la validation finale admin avec règlement
  assert.match(rules, /incoming\(\)\.workStatus != 'approved' \|\|/);

  // Le rappel 21h00 daily_21h_unsettled est autorisé dans reminderDeliveries
  assert.match(rules, /'daily_21h_unsettled'/);
  assert.match(rules, /'manual_21h_unsettled'/);
});

// 10. Filtres combinés (Priorité + Département + Étiquettes personnalisées) & Export PDF multi-formats
runTest('Filtrage combiné par priorité, département et multi-sélection d’étiquettes personnalisées', () => {
  const users: UserPublic[] = [
    {
      uid: 'u1',
      firstName: 'Alice',
      lastName: 'Ndongo',
      role: 'employee',
      department: 'Finance & Comptabilité',
      accountStatus: 'active',
      workspaceVisibility: 'company',
      updatedAt: fakeTimestamp('2026-12-01'),
    },
    {
      uid: 'u2',
      firstName: 'Paul',
      lastName: 'Mbarga',
      role: 'employee',
      department: 'Opérations',
      accountStatus: 'active',
      workspaceVisibility: 'company',
      updatedAt: fakeTimestamp('2026-12-01'),
    },
  ];

  const labels: TaskLabel[] = [
    {
      id: 'lbl_audit',
      name: 'Audit interne',
      group: 'project_type',
      color: 'blue',
      workspaceVisibility: 'company',
      createdBy: 'u1',
      creatorName: 'Alice',
      createdAt: fakeTimestamp('2026-12-01'),
      updatedAt: fakeTimestamp('2026-12-01'),
    },
    {
      id: 'lbl_q4',
      name: 'Clôture Q4',
      group: 'project_type',
      color: 'amber',
      workspaceVisibility: 'company',
      createdBy: 'u1',
      creatorName: 'Alice',
      createdAt: fakeTimestamp('2026-12-01'),
      updatedAt: fakeTimestamp('2026-12-01'),
    },
  ];
  const labelMap = new Map(labels.map((l) => [l.id, l]));

  const makeTask = (overrides: Partial<Task>): Task => ({
    id: 't',
    title: 'Tâche',
    description: '',
    ownerId: 'u1',
    ownerName: 'Alice Ndongo',
    createdBy: 'u1',
    creatorName: 'Alice Ndongo',
    source: 'personal',
    publicationStatus: 'published',
    status: 'in_progress',
    priority: 'normal',
    category: 'Administration',
    startAt: '2026-12-01',
    plannedDate: '2026-12-10',
    dueAt: '2026-12-12',
    progress: 20,
    progressMode: 'manual',
    subtaskCount: 0,
    completedSubtaskCount: 0,
    deletedAt: null,
    createdAt: fakeTimestamp('2026-12-01'),
    updatedAt: fakeTimestamp('2026-12-01'),
    ...overrides,
  });

  const sampleTasks: Task[] = [
    makeTask({ id: 't_match', title: 'Audit fiscal Q4', ownerId: 'u1', priority: 'urgent', labelIds: ['lbl_audit', 'lbl_q4'] }),
    makeTask({ id: 't_wrong_prio', title: 'Audit normal', ownerId: 'u1', priority: 'normal', labelIds: ['lbl_audit', 'lbl_q4'] }),
    makeTask({ id: 't_wrong_dept', title: 'Audit terrain', ownerId: 'u2', ownerName: 'Paul Mbarga', priority: 'urgent', labelIds: ['lbl_audit', 'lbl_q4'] }),
    makeTask({ id: 't_missing_label', title: 'Déclaration TVA', ownerId: 'u1', priority: 'urgent', labelIds: ['lbl_audit'] }),
  ];

  assert.equal(resolveTaskDepartment(sampleTasks[0], users, labelMap), 'Finance & Comptabilité');
  const depts = getAvailableDepartments(sampleTasks, users, labels);
  assert.equal(depts.includes('Finance & Comptabilité'), true);
  assert.equal(depts.includes('Opérations'), true);

  const combined = applyCombinedTaskFilters(
    sampleTasks,
    {
      ...DEFAULT_FILTER_STATE,
      priority: 'urgent',
      department: 'Finance & Comptabilité',
      selectedLabelIds: ['lbl_audit', 'lbl_q4'],
    },
    { todayISO: '2026-12-10', userDirectory: users, labelMap }
  );

  assert.equal(combined.filteredTasks.length, 1);
  assert.equal(combined.filteredTasks[0].id, 't_match');
  assert.equal(combined.activeFilterCount, 4); // priority + department + 2 labels
});

runTest('Génération des 3 formats d’exportation PDF (complet, synthèse exécutive, détail des tâches)', () => {
  const sampleTotals = {
    tasksCreated: 5,
    tasksPlanned: 5,
    tasksExpectedInPeriod: 4,
    tasksCompletedInPeriod: 3,
    tasksCompletedOnTime: 2,
    tasksCompletedLate: 1,
    tasksActive: 1,
    tasksOverdue: 0,
    tasksDeferred: 0,
    missionsReceived: 2,
    missionsAccepted: 2,
    missionsRejected: 0,
    submissionsCount: 2,
    approvedCount: 2,
    averageActiveProgress: 50,
    tasksSettledCount: 2,
    tasksUnsettledCount: 1,
  };
  const breakdown = [
    { name: 'Alice Ndongo', department: 'Finance', total: 5, completed: 3, overdue: 0, completionRate: 75 },
  ];
  const tasks = [
    {
      title: 'Rapport financier mensuel',
      ownerName: 'Alice Ndongo',
      status: 'completed' as const,
      paymentStatus: 'settled' as const,
      priority: 'high' as const,
      dueAt: '2026-12-10',
      progress: 100,
      overdue: false,
    },
  ];

  const completeFile = exportReportToPDF(
    'Rapport collectif',
    'Synthèse',
    '2026-12-01',
    '2026-12-31',
    sampleTotals,
    75,
    breakdown,
    { format: 'complete', keyTasks: tasks, allTasks: tasks }
  );
  const executiveFile = exportReportToPDF(
    'Rapport collectif',
    'Synthèse',
    '2026-12-01',
    '2026-12-31',
    sampleTotals,
    75,
    breakdown,
    { format: 'executive', keyTasks: tasks, allTasks: tasks }
  );
  const detailedFile = exportReportToPDF(
    'Rapport collectif',
    'Synthèse',
    '2026-12-01',
    '2026-12-31',
    sampleTotals,
    75,
    breakdown,
    { format: 'detailed_tasks', keyTasks: tasks, allTasks: tasks }
  );

  assert.equal(completeFile, 'wellborne-flow-bilan-2026-12-01-2026-12-31.pdf');
  assert.equal(executiveFile, 'wellborne-flow-bilan-2026-12-01-2026-12-31-synthese-executive.pdf');
  assert.equal(detailedFile, 'wellborne-flow-bilan-2026-12-01-2026-12-31-taches-detaillees.pdf');
});

// 11. Codification des tâches par client, attribution collaborateur & bilan journalier 15h30
runTest('Codification structurée des tâches et suggestions de code client', () => {
  assert.equal(normalizeClientCode(' Société Générale '), 'SOCIETE-GENE');
  assert.equal(suggestClientCode('MTN Cameroon'), 'MTNCAM');
  assert.equal(suggestClientCode('Orange'), 'ORANGE');

  const clientTaskCode = generateStructuredTaskCode({
    clientCode: 'MTN',
    prefix: 'WB',
    dateISO: '2026-12-14',
  });
  assert.match(clientTaskCode, /^WB-MTN-2612-[A-Z0-9]{4}$/);

  const internalTaskCode = generateStructuredTaskCode({
    clientCode: null,
    prefix: 'MS',
    dateISO: '2026-12-14',
  });
  assert.match(internalTaskCode, /^MS-INT-2612-[A-Z0-9]{4}$/);
});

runTest('Recherche et filtrage combiné par code tâche et par client', () => {
  const makeTask = (overrides: Partial<Task>): Task => ({
    id: 't',
    title: 'Tâche',
    description: '',
    ownerId: 'u1',
    ownerName: 'Alice Ndongo',
    createdBy: 'u1',
    creatorName: 'Alice Ndongo',
    source: 'personal',
    publicationStatus: 'published',
    status: 'in_progress',
    priority: 'normal',
    category: 'Opérations',
    startAt: '2026-12-01',
    plannedDate: '2026-12-14',
    dueAt: '2026-12-16',
    progress: 10,
    progressMode: 'manual',
    subtaskCount: 0,
    completedSubtaskCount: 0,
    deletedAt: null,
    createdAt: fakeTimestamp('2026-12-14'),
    updatedAt: fakeTimestamp('2026-12-14'),
    ...overrides,
  });

  const mtnTask = makeTask({
    id: 't_mtn',
    taskCode: 'WB-MTN-2612-A7K2',
    clientId: 'c1',
    clientName: 'MTN Cameroon',
    clientCode: 'MTN',
    title: 'Refonte portail partenaire',
  });

  const internalTask = makeTask({
    id: 't_int',
    taskCode: 'WB-INT-2612-P9Q1',
    title: 'Mise à jour dossier RH',
  });

  const byCodeSearch = searchWorkspaceItems({
    query: 'WB-MTN-2612-A7K2',
    myTasks: [mtnTask, internalTask],
    publishedTasks: [],
    managedMissions: [],
    employeeMissions: [],
    myAssignments: [],
    managedAssignments: [],
    isManagerOrAdmin: false,
  });
  assert.equal(byCodeSearch.tasks.length, 1);
  assert.equal(byCodeSearch.tasks[0].id, 't_mtn');

  const clientFiltered = applyCombinedTaskFilters(
    [mtnTask, internalTask],
    { ...DEFAULT_FILTER_STATE, client: 'MTN Cameroon' },
    { todayISO: '2026-12-14' }
  );
  assert.equal(clientFiltered.filteredTasks.length, 1);
  assert.equal(clientFiltered.filteredTasks[0].id, 't_mtn');

  const internalFiltered = applyCombinedTaskFilters(
    [mtnTask, internalTask],
    { ...DEFAULT_FILTER_STATE, client: 'internal' },
    { todayISO: '2026-12-14' }
  );
  assert.equal(internalFiltered.filteredTasks.length, 1);
  assert.equal(internalFiltered.filteredTasks[0].id, 't_int');
});

runTest('Vérification statique des nouvelles règles Firestore (clients, bilans 15h30, attribution)', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /match \/clients\/\{clientId\}/);
  assert.match(rules, /function isValidClient\(data\)/);
  assert.match(rules, /match \/dailyWorkReports\/\{reportId\}/);
  assert.match(rules, /function isValidDailyWorkReport\(data\)/);
  assert.match(rules, /'daily_15h30_checkin'/);
  assert.match(rules, /'manual_15h30_checkin'/);
  assert.match(rules, /'daily_20h_tomorrow_plan'/);
  assert.match(rules, /'manual_20h_tomorrow_plan'/);
  assert.match(rules, /'task_assigned'/);
  assert.match(rules, /'daily_checkin_15h30'/);
  assert.match(rules, /'daily_tomorrow_plan_20h'/);
  assert.match(rules, /isManager\(\) && exists\(\/databases\/\$\(database\)\/documents\/usersPublic\/\$\(incoming\(\)\.ownerId\)\)/);
});

runTest('Comptage des tâches planifiées pour le lendemain (rappel 20h00)', () => {
  const makeTask = (overrides: Partial<Task>): Task => ({
    id: 't',
    title: 'Tâche',
    description: '',
    ownerId: 'u1',
    ownerName: 'Alice Ndongo',
    createdBy: 'u1',
    creatorName: 'Alice Ndongo',
    source: 'personal',
    publicationStatus: 'published',
    status: 'in_progress',
    priority: 'normal',
    category: 'Opérations',
    startAt: '2026-12-16',
    plannedDate: '2026-12-16',
    dueAt: '2026-12-16',
    progress: 10,
    progressMode: 'manual',
    subtaskCount: 0,
    completedSubtaskCount: 0,
    deletedAt: null,
    createdAt: fakeTimestamp('2026-12-16'),
    updatedAt: fakeTimestamp('2026-12-16'),
    ...overrides,
  });

  const tomorrowISO = addDaysISO('2026-12-16', 1); // 2026-12-17
  const tPlannedTomorrow = makeTask({ id: 't1', ownerId: 'u1', plannedDate: tomorrowISO, startAt: '2026-12-16', dueAt: '2026-12-18' });
  const tDueTomorrow = makeTask({ id: 't2', ownerId: 'u1', plannedDate: '2026-12-16', startAt: '2026-12-16', dueAt: tomorrowISO });
  const tCancelled = makeTask({ id: 't3', ownerId: 'u1', plannedDate: tomorrowISO, status: 'cancelled' });
  const tOtherUser = makeTask({ id: 't4', ownerId: 'u2', plannedDate: tomorrowISO });
  const tTodayOnly = makeTask({ id: 't5', ownerId: 'u1', plannedDate: '2026-12-16', startAt: '2026-12-16', dueAt: '2026-12-16' });

  const all = [tPlannedTomorrow, tDueTomorrow, tCancelled, tOtherUser, tTodayOnly];
  assert.equal(countUserTasksPlannedForDate(all, 'u1', tomorrowISO), 2);
  assert.equal(countUserTasksPlannedForDate(all, 'u2', tomorrowISO), 1);
  assert.equal(countUserTasksPlannedForDate(all, 'u3', tomorrowISO), 0);
});

runTest('Heure Africa/Douala à minuit (00:xx jamais 24:xx) et garde-fou transactionnel reminderDeliveries', () => {
  // 23:20 UTC = 00:20 UTC+1 (Africa/Douala)
  const midnightDouala = new Date('2026-12-16T23:20:00Z');
  const hhmm = getCurrentTimeDouala(midnightDouala);
  assert.equal(hhmm, '00:20');
  assert.equal(isAfterOrEqualLocalTime(hhmm, '15:30'), false);
  assert.equal(isAfterOrEqualLocalTime(hhmm, '20:00'), false);
  assert.equal(isAfterOrEqualLocalTime(hhmm, '21:00'), false);
  assert.equal(isAfterOrEqualLocalTime('20:00', '20:00'), true);

  const notifSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/notifications/notificationService.ts'),
    'utf8'
  );
  const authSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/auth/authService.ts'),
    'utf8'
  );
  assert.doesNotMatch(notifSrc, /runTransaction/);
  assert.doesNotMatch(authSrc, /runTransaction/);
  assert.match(notifSrc, /getDocFromServer/);
  assert.match(notifSrc, /isFirestoreOfflineOrUnavailable/);

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/reminderDeliveries\/\{deliveryId\}[\s\S]*resource\.data\.userId == request\.auth\.uid \|\| isAdmin\(\)/);
});

runTest('Résilience Firestore : détection offline/unavailable, long-polling forcé et cache persistant', () => {
  assert.equal(isFirestoreOfflineOrUnavailable({ code: 'unavailable', message: 'The operation could not be completed' }), true);
  assert.equal(isFirestoreOfflineOrUnavailable(new Error('Could not reach Cloud Firestore backend')), true);
  assert.equal(isFirestoreOfflineOrUnavailable({ code: 'auth/network-request-failed' }), true);
  assert.equal(isFirestoreOfflineOrUnavailable({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }), false);

  const cfgSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firebase/config.ts'), 'utf8');
  assert.match(cfgSrc, /auth\/network-request-failed/);
  assert.match(cfgSrc, /experimentalForceLongPolling:\s*true/);
  assert.match(cfgSrc, /persistentLocalCache/);
  assert.match(cfgSrc, /memoryLocalCache/);
  assert.match(cfgSrc, /getDocFromServer\(doc\(db,\s*'test',\s*'connection'\)\)/);
  assert.doesNotMatch(cfgSrc, /experimentalAutoDetectLongPolling:\s*true/);

  const authCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AuthContext.tsx'), 'utf8');
  assert.match(authCtxSrc, /window\.addEventListener\('online',/);

  const notifSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/notifications/notificationService.ts'),
    'utf8'
  );
  assert.match(notifSrc, /fetchDeliverySnapsChunked/);
});

console.log(`\nRésultat : ${passed} réussi(s), ${failed} échoué(s)\n`);
if (failed > 0) {
  process.exit(1);
}
