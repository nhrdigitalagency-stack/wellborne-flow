import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  ChatAttachment,
  Mission,
  MissionAssignment,
  PaymentStatus,
  TaskPriority,
  UserPrivate,
  UserPublic,
} from '../../types';
import { sanitizeText } from '../../utils/taskUtils';
import { recordAuditLog } from '../audit/auditService';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  logFirestoreError,
  OperationType,
} from '../firebase/config';
import { createNotification } from '../notifications/notificationService';

export interface CreateMissionInput {
  title: string;
  description: string;
  objectives: string;
  instructions: string;
  startAt: string;
  dueAt: string;
  priority: TaskPriority;
  category: string;
  checklistTemplate: string[];
  assignees: UserPublic[];
  attachments?: ChatAttachment[];
}

function normalizeMissionAttachments(attachments?: ChatAttachment[]) {
  const list = attachments || [];
  if (list.length > 10) {
    throw new Error('Maximum 10 pièces jointes autorisées par mission.');
  }
  const totalSize = list.reduce((s, a) => s + (a.size || 0), 0);
  if (totalSize > 650 * 1024) {
    throw new Error('La taille cumulée des fichiers joints dépasse la limite de 650 Ko.');
  }
  return list.map((att, idx) => {
    if (!att.url || att.url.length > 950000) {
      throw new Error(
        `Le fichier « ${att.name || 'joint'} » dépasse la taille encodée maximale autorisée.`
      );
    }
    return {
      id: sanitizeText(att.id || '', 128) || `att_${idx}_${Date.now()}`,
      name: sanitizeText(att.name || '', 160) || `fichier_${idx + 1}`,
      url: att.url,
      type: sanitizeText(att.type || 'application/octet-stream', 80) || 'application/octet-stream',
      size: Math.min(700000, Math.max(0, Math.round(att.size || 0))),
    };
  });
}

/**
 * Crée une mission principale + une affectation individuelle indépendante par employé sélectionné
 * + une notification dédiée pour chaque destinataire.
 */
export async function createAndPublishMission(
  manager: UserPrivate,
  input: CreateMissionInput
): Promise<string> {
  if (input.assignees.length === 0) {
    throw new Error('Veuillez sélectionner au moins un collaborateur pour cette mission.');
  }

  const missionRef = doc(collection(db, 'missions'));
  const missionId = missionRef.id;
  const managerName = `${manager.firstName} ${manager.lastName}`.trim();
  const cleanSteps = input.checklistTemplate
    .map((s) => sanitizeText(s, 200))
    .filter((s) => s.length > 0)
    .slice(0, 30);
  const normalizedAttachments = normalizeMissionAttachments(input.attachments);

  const uniqueAssignees = Array.from(new Map(input.assignees.map((u) => [u.uid, u])).values()).slice(0, 50);
  const assignedIds = uniqueAssignees.map((u) => u.uid);

  const now = serverTimestamp();

  try {
    // 1. Créer d'abord le document parent mission
    await setDoc(missionRef, {
      title: sanitizeText(input.title, 200),
      description: sanitizeText(input.description, 4000),
      objectives: sanitizeText(input.objectives, 2000),
      instructions: sanitizeText(input.instructions, 4000),
      createdBy: manager.uid,
      creatorName: sanitizeText(managerName, 160),
      startAt: input.startAt,
      dueAt: input.dueAt,
      priority: input.priority,
      status: 'published',
      category: sanitizeText(input.category || 'Opérations', 80),
      checklistTemplate: cleanSteps,
      assignedEmployeeIds: assignedIds,
      attachments: normalizedAttachments,
      createdAt: now,
      updatedAt: now,
    });

    // 2. Créer les affectations individuelles (ID déterministe = missionId_employeeId) + notifications
    const batch = writeBatch(db);
    for (const emp of uniqueAssignees) {
      const assignmentId = `${missionId}_${emp.uid}`.slice(0, 128);
      const empName = `${emp.firstName} ${emp.lastName}`.trim();
      batch.set(doc(db, 'missionAssignments', assignmentId), {
        missionId,
        missionTitle: sanitizeText(input.title, 200),
        employeeId: emp.uid,
        employeeName: sanitizeText(empName, 160),
        assignedBy: manager.uid,
        assignedByName: sanitizeText(managerName, 160),
        acceptanceStatus: 'pending',
        workStatus: 'not_started',
        taskId: null,
        progress: 0,
        priority: input.priority,
        startAt: input.startAt,
        dueAt: input.dueAt,
        acceptedAt: null,
        rejectedAt: null,
        rejectionReason: null,
        submittedAt: null,
        submissionNote: null,
        reviewedAt: null,
        reviewComment: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        recipientId: emp.uid,
        type: 'mission_assigned',
        title: `Nouvelle mission attribuée : ${sanitizeText(input.title, 150)}`,
        message: `${managerName} vous a confié une mission à échéance du ${input.dueAt}. Veuillez l’accepter ou indiquer un motif de refus.`,
        entityType: 'assignment',
        entityId: assignmentId,
        readAt: null,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();

    await recordAuditLog({
      actorUid: manager.uid,
      actorName: managerName,
      action: 'mission_created_and_assigned',
      entityType: 'mission',
      entityId: missionId,
      metadata: {
        title: sanitizeText(input.title, 200),
        assigneeCount: uniqueAssignees.length,
      },
    });

    return missionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `missions/${missionId}`);
  }
}

/**
 * Acceptation idempotente via Firestore Transaction :
 * Crée une tâche indépendante (ID déterministe `mission_${missionId}_${uid}`) liée à l'affectation
 * et passe l'affectation à accepted/in_progress atomiquement (impossible de créer des doublons).
 */
export async function acceptMissionAssignment(
  employee: UserPrivate,
  assignment: MissionAssignment
): Promise<string> {
  const assignmentRef = doc(db, 'missionAssignments', assignment.id);
  const missionRef = doc(db, 'missions', assignment.missionId);
  const deterministicTaskId = `m_${assignment.missionId.slice(0, 48)}_${employee.uid.slice(0, 48)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const taskRef = doc(db, 'tasks', deterministicTaskId);
  const empName = `${employee.firstName} ${employee.lastName}`.trim();

  let checklistSteps: string[] = [];

  try {
    await runTransaction(db, async (tx) => {
      const assignSnap = await tx.get(assignmentRef);
      if (!assignSnap.exists()) throw new Error('Affectation introuvable.');
      const currentAssign = assignSnap.data() as Omit<MissionAssignment, 'id'>;

      // Idempotence stricte : si déjà acceptée avec tâche créée, ne rien dupliquer
      if (currentAssign.acceptanceStatus === 'accepted' && currentAssign.taskId) {
        return;
      }
      if (currentAssign.acceptanceStatus !== 'pending') {
        throw new Error('Cette affectation a déjà reçu une réponse.');
      }

      const missionSnap = await tx.get(missionRef);
      if (!missionSnap.exists()) throw new Error('Mission parent introuvable.');
      const missionData = missionSnap.data() as Omit<Mission, 'id'>;
      checklistSteps = missionData.checklistTemplate || [];

      const existingTaskSnap = await tx.get(taskRef);
      const now = serverTimestamp();

      if (!existingTaskSnap.exists()) {
        tx.set(taskRef, {
          title: sanitizeText(missionData.title, 200),
          description: sanitizeText(
            [
              missionData.description,
              missionData.objectives ? `\n\nObjectifs :\n${missionData.objectives}` : '',
              missionData.instructions ? `\n\nInstructions :\n${missionData.instructions}` : '',
            ].join(''),
            4000
          ),
          createdBy: missionData.createdBy,
          creatorName: sanitizeText(missionData.creatorName, 160),
          ownerId: employee.uid,
          ownerName: sanitizeText(empName, 160),
          source: 'mission',
          missionId: assignment.missionId,
          assignmentId: assignment.id,
          startAt: missionData.startAt,
          plannedDate: missionData.startAt,
          dueAt: missionData.dueAt,
          priority: missionData.priority,
          category: sanitizeText(missionData.category || 'Opérations', 80),
          status: 'in_progress',
          publicationStatus: 'published',
          progressMode: checklistSteps.length > 0 ? 'auto' : 'manual',
          progress: 0,
          subtaskCount: checklistSteps.length,
          completedSubtaskCount: 0,
          completedAt: null,
          deletedAt: null,
          attachments: (missionData.attachments || [])
            .slice(0, 10)
            .filter((att) => Boolean(att.url && att.url.length <= 950000))
            .map((att, idx) => ({
              id: sanitizeText(att.id || '', 128) || `att_${idx}_${Date.now()}`,
              name: sanitizeText(att.name || '', 160) || `fichier_${idx + 1}`,
              url: att.url,
              type: sanitizeText(att.type || 'application/octet-stream', 80) || 'application/octet-stream',
              size: Math.min(700000, Math.max(0, Math.round(att.size || 0))),
            })),
          createdAt: now,
          updatedAt: now,
        });
      }

      tx.update(assignmentRef, {
        acceptanceStatus: 'accepted',
        workStatus: 'in_progress',
        taskId: deterministicTaskId,
        acceptedAt: now,
        updatedAt: now,
      });
    });

    // Créer la checklist indépendante sur la tâche nouvellement créée
    if (checklistSteps.length > 0) {
      const batch = writeBatch(db);
      checklistSteps.forEach((stepTitle, idx) => {
        const subId = `step_${idx + 1}`;
        batch.set(doc(db, 'tasks', deterministicTaskId, 'subtasks', subId), {
          title: sanitizeText(stepTitle, 200),
          description: null,
          order: idx,
          completed: false,
          completedBy: null,
          completedAt: null,
          ownerId: employee.uid,
          publicationStatus: 'published',
          createdAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }

    await createNotification({
      recipientId: assignment.assignedBy,
      type: 'mission_accepted',
      title: `Mission acceptée : ${assignment.missionTitle}`,
      message: `${empName} a accepté la mission et démarré son exécution individuelle.`,
      entityType: 'mission',
      entityId: assignment.missionId,
    });

    await recordAuditLog({
      actorUid: employee.uid,
      actorName: empName,
      action: 'mission_assignment_accepted',
      entityType: 'assignment',
      entityId: assignment.id,
      metadata: { missionId: assignment.missionId, taskId: deterministicTaskId },
    });

    return deterministicTaskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `missionAssignments/${assignment.id}`);
  }
}

export async function rejectMissionAssignment(
  employee: UserPrivate,
  assignment: MissionAssignment,
  reason: string
): Promise<void> {
  const cleanReason = sanitizeText(reason, 1000);
  if (cleanReason.length < 3) {
    throw new Error('Veuillez indiquer un motif de refus (au moins 3 caractères).');
  }

  const empName = `${employee.firstName} ${employee.lastName}`.trim();
  const path = `missionAssignments/${assignment.id}`;
  try {
    await updateDoc(doc(db, 'missionAssignments', assignment.id), {
      acceptanceStatus: 'rejected',
      rejectedAt: serverTimestamp(),
      rejectionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      recipientId: assignment.assignedBy,
      type: 'mission_rejected',
      title: `Mission refusée : ${assignment.missionTitle}`,
      message: `${empName} a refusé la mission. Motif : ${cleanReason}`,
      entityType: 'mission',
      entityId: assignment.missionId,
    });

    await recordAuditLog({
      actorUid: employee.uid,
      actorName: empName,
      action: 'mission_assignment_rejected',
      entityType: 'assignment',
      entityId: assignment.id,
      metadata: { missionId: assignment.missionId, reason: cleanReason },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitMissionWork(
  employee: UserPrivate,
  assignmentId: string,
  taskId: string,
  progress: number,
  submissionNote: string,
  adminRecipientIds: string[] = []
): Promise<void> {
  const empName = `${employee.firstName} ${employee.lastName}`.trim();
  const assignSnap = await getDoc(doc(db, 'missionAssignments', assignmentId));
  if (!assignSnap.exists()) throw new Error('Affectation introuvable.');
  const assign = assignSnap.data() as Omit<MissionAssignment, 'id'>;

  const cleanNote = sanitizeText(submissionNote || 'Travail validé (1/2) par le collaborateur.', 2000);
  const clampedProgress = Math.min(99, Math.max(progress, 0));
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'missionAssignments', assignmentId), {
      workStatus: 'submitted',
      progress: clampedProgress,
      submittedAt: now,
      submissionNote: cleanNote,
      updatedAt: now,
    });
    batch.update(doc(db, 'tasks', taskId), {
      status: 'submitted',
      progress: clampedProgress,
      firstValidatedBy: employee.uid,
      firstValidatedByName: sanitizeText(empName, 160),
      firstValidatedAt: now,
      submissionNote: cleanNote,
      updatedAt: now,
    });
    await batch.commit();

    const targets = new Set<string>(
      adminRecipientIds.filter((uid) => Boolean(uid) && uid !== employee.uid)
    );
    if (assign.assignedBy && assign.assignedBy !== employee.uid) {
      targets.add(assign.assignedBy);
    }

    for (const recipientId of targets) {
      await createNotification({
        recipientId,
        type: 'work_submitted',
        title: `1ère validation (1/2) mission : ${assign.missionTitle}`,
        message: `${empName} a effectué sa validation (1/2). En attente de validation finale administrateur (Déjà payé / soldé ou Non soldé). Note : ${cleanNote.slice(0, 140)}`,
        entityType: 'assignment',
        entityId: assignmentId,
      });
    }

    await recordAuditLog({
      actorUid: employee.uid,
      actorName: empName,
      action: 'mission_work_submitted',
      entityType: 'assignment',
      entityId: assignmentId,
      metadata: { taskId, missionId: assign.missionId },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `missionAssignments/${assignmentId}`);
  }
}

export async function reviewMissionSubmission(
  reviewer: UserPrivate,
  assignment: MissionAssignment,
  decision: 'approved' | 'changes_requested',
  reviewComment: string,
  paymentStatus?: PaymentStatus
): Promise<void> {
  const isAdminActor =
    reviewer.role === 'admin' ||
    reviewer.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  if (decision === 'approved' && !isAdminActor) {
    throw new Error(
      'Seul un Administrateur / Super Administrateur peut effectuer la 2ème validation finale avant archivage.'
    );
  }
  if (decision === 'approved' && !paymentStatus) {
    throw new Error('Veuillez sélectionner « Déjà payé / soldé » ou « Non soldé » pour archiver.');
  }

  const cleanComment = sanitizeText(reviewComment, 2000);
  if (decision === 'changes_requested' && cleanComment.length < 3) {
    throw new Error('Veuillez préciser les corrections attendues.');
  }

  const reviewerName = `${reviewer.firstName} ${reviewer.lastName}`.trim();
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    if (decision === 'approved') {
      const settledStatus = paymentStatus as PaymentStatus;
      batch.update(doc(db, 'missionAssignments', assignment.id), {
        workStatus: 'approved',
        progress: 100,
        reviewedAt: now,
        reviewComment: cleanComment || '2ème validation finale effectuée.',
        paymentStatus: settledStatus,
        archivedAt: now,
        settledAt: settledStatus === 'settled' ? now : null,
        updatedAt: now,
      });

      if (assignment.taskId) {
        batch.update(doc(db, 'tasks', assignment.taskId), {
          status: 'completed',
          progress: 100,
          completedAt: now,
          archivedAt: now,
          secondValidatedBy: reviewer.uid,
          secondValidatedByName: sanitizeText(reviewerName, 160),
          secondValidatedAt: now,
          reviewComment: cleanComment || '2ème validation finale effectuée.',
          paymentStatus: settledStatus,
          settledAt: settledStatus === 'settled' ? now : null,
          settledBy: settledStatus === 'settled' ? reviewer.uid : null,
          updatedAt: now,
        });
      }
    } else {
      batch.update(doc(db, 'missionAssignments', assignment.id), {
        workStatus: 'changes_requested',
        progress: Math.min(95, assignment.progress),
        reviewedAt: now,
        reviewComment: cleanComment,
        updatedAt: now,
      });

      if (assignment.taskId) {
        batch.update(doc(db, 'tasks', assignment.taskId), {
          status: 'changes_requested',
          reviewComment: cleanComment,
          updatedAt: now,
        });
      }
    }

    await batch.commit();

    const paymentLabel = paymentStatus === 'settled' ? 'Déjà payé / soldé' : 'Non soldé';
    await createNotification({
      recipientId: assignment.employeeId,
      type: decision === 'approved' ? 'work_approved' : 'changes_requested',
      title:
        decision === 'approved'
          ? `Mission validée (2/2) & archivée : ${assignment.missionTitle}`
          : `Corrections demandées : ${assignment.missionTitle}`,
      message:
        decision === 'approved'
          ? `${reviewerName} a validé définitivement votre mission (${paymentLabel}). ${cleanComment}`
          : `${reviewerName} demande des ajustements : ${cleanComment}`,
      entityType: assignment.taskId ? 'task' : 'assignment',
      entityId: assignment.taskId || assignment.id,
    });

    await recordAuditLog({
      actorUid: reviewer.uid,
      actorName: reviewerName,
      action: decision === 'approved' ? 'mission_work_approved' : 'mission_changes_requested',
      entityType: 'assignment',
      entityId: assignment.id,
      metadata: {
        employeeId: assignment.employeeId,
        missionId: assignment.missionId,
        paymentStatus: paymentStatus || null,
        comment: cleanComment,
      },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `missionAssignments/${assignment.id}`);
  }
}

export function subscribeMyAssignments(
  employeeUid: string,
  onData: (items: MissionAssignment[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'missionAssignments';
  const q = query(collection(db, path), where('employeeId', '==', employeeUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MissionAssignment, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export function subscribeManagedAssignments(
  managerUid: string,
  isAdmin: boolean,
  onData: (items: MissionAssignment[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'missionAssignments';
  const q = isAdmin
    ? query(collection(db, path))
    : query(collection(db, path), where('assignedBy', '==', managerUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MissionAssignment, 'id'>) }))
        .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export function subscribeManagedMissions(
  managerUid: string,
  isAdmin: boolean,
  onData: (items: Mission[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'missions';
  const q = isAdmin
    ? query(collection(db, path))
    : query(collection(db, path), where('createdBy', '==', managerUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Mission, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export function subscribeEmployeeMissions(
  employeeUid: string,
  onData: (items: Mission[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'missions';
  const q = query(collection(db, path), where('assignedEmployeeIds', 'array-contains', employeeUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Mission, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export async function getMissionById(missionId: string): Promise<Mission | null> {
  const path = `missions/${missionId}`;
  try {
    const snap = await getDoc(doc(db, 'missions', missionId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Mission, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
