import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  PaymentStatus,
  PublicationStatus,
  Subtask,
  Task,
  TaskComment,
  TaskPriority,
  TaskStatus,
  UserPrivate,
} from '../../types';
import { clampManualProgress, computeAutoProgress, sanitizeText } from '../../utils/taskUtils';
import { recordAuditLog } from '../audit/auditService';
import { generateStructuredTaskCode, normalizeClientCode } from '../clients/clientService';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  logFirestoreError,
  OperationType,
} from '../firebase/config';
import { createNotification } from '../notifications/notificationService';

export interface CreateTaskInput {
  title: string;
  description: string;
  startAt: string;
  plannedDate: string;
  dueAt: string;
  priority: TaskPriority;
  category: string;
  labelIds?: string[];
  clientId?: string | null;
  clientName?: string | null;
  clientCode?: string | null;
  taskCode?: string | null;
  assigneeUid?: string | null;
  assigneeName?: string | null;
  publicationStatus: PublicationStatus;
  subtasks: { title: string; description?: string }[];
  attachments?: Array<{ id: string; name: string; url: string; type: string; size?: number }>;
}

function normalizeLabelIds(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  const unique = new Set<string>();
  for (const id of ids) {
    const clean = id.trim();
    if (clean) unique.add(clean);
    if (unique.size >= 8) break;
  }
  return Array.from(unique);
}

export const MAX_TASK_ATTACHMENTS_BYTES = 1024 * 1024 * 1024; // 1 Go (1 073 741 824 octets)

function normalizeTaskAttachments(
  attachments?: Array<{ id: string; name: string; url: string; type: string; size?: number }>
) {
  const list = attachments || [];
  if (list.length > 10) {
    throw new Error('Maximum 10 fichiers joints autorisés par tâche.');
  }
  const totalSize = list.reduce((s, a) => s + (a.size || 0), 0);
  if (totalSize > MAX_TASK_ATTACHMENTS_BYTES * 10) {
    throw new Error('La taille des pièces jointes dépasse la capacité autorisée.');
  }
  return list.map((att, idx) => {
    if (!att.url || att.url.length > 950000) {
      throw new Error(
        `Le fichier « ${att.name || 'joint'} » n’a pas une référence de stockage valide.`
      );
    }
    if ((att.size || 0) > MAX_TASK_ATTACHMENTS_BYTES) {
      throw new Error(
        `Le fichier « ${att.name || 'joint'} » dépasse la limite maximale de 1 Go.`
      );
    }
    return {
      id: sanitizeText(att.id || '', 128) || `att_${idx}_${Date.now()}`,
      name: sanitizeText(att.name || '', 160) || `fichier_${idx + 1}`,
      url: att.url,
      type: sanitizeText(att.type || 'application/octet-stream', 128) || 'application/octet-stream',
      size: Math.min(MAX_TASK_ATTACHMENTS_BYTES, Math.max(0, Math.round(att.size || 0))),
    };
  });
}

export async function createPersonalTask(
  actor: UserPrivate,
  input: CreateTaskInput
): Promise<string> {
  const taskRef = doc(collection(db, 'tasks'));
  const taskId = taskRef.id;
  const fullName = `${actor.firstName} ${actor.lastName}`.trim();
  const isManagerActor = actor.role === 'manager' || isActorAdmin(actor);
  const hasExternalAssignee = Boolean(input.assigneeUid && input.assigneeUid !== actor.uid);

  if (hasExternalAssignee && !isManagerActor) {
    throw new Error('Seuls les responsables et administrateurs peuvent attribuer une tâche directement à un autre collaborateur.');
  }

  const targetOwnerId = hasExternalAssignee ? (input.assigneeUid as string) : actor.uid;
  const targetOwnerName = hasExternalAssignee
    ? sanitizeText(input.assigneeName || '', 160) || 'Collaborateur'
    : sanitizeText(fullName, 160);
  const effectivePublicationStatus: PublicationStatus = hasExternalAssignee
    ? 'published'
    : input.publicationStatus;

  const cleanClientCode = input.clientCode ? normalizeClientCode(input.clientCode) : null;
  const cleanClientName = input.clientName ? sanitizeText(input.clientName, 120) : null;
  const cleanClientId = input.clientId ? sanitizeText(input.clientId, 128) : null;
  const finalTaskCode =
    sanitizeText(input.taskCode || '', 40).toUpperCase() ||
    generateStructuredTaskCode({
      clientCode: cleanClientCode,
      prefix: 'WB',
      dateISO: input.plannedDate || input.startAt,
    });

  const validSubtasks = input.subtasks
    .map((s) => ({ title: sanitizeText(s.title, 200), description: sanitizeText(s.description || '', 1000) }))
    .filter((s) => s.title.length > 0);
  const normalizedAttachments = normalizeTaskAttachments(input.attachments);

  const now = serverTimestamp();

  try {
    // 1. Créer d'abord le document parent (nécessaire pour la règle Master Gate des sous-tâches)
    await setDoc(taskRef, {
      taskCode: finalTaskCode,
      clientId: cleanClientId,
      clientName: cleanClientName,
      clientCode: cleanClientCode,
      title: sanitizeText(input.title, 200),
      description: sanitizeText(input.description, 4000),
      createdBy: actor.uid,
      creatorName: sanitizeText(fullName, 160),
      ownerId: targetOwnerId,
      ownerName: targetOwnerName,
      source: 'personal',
      missionId: null,
      assignmentId: null,
      startAt: input.startAt,
      plannedDate: input.plannedDate || input.startAt,
      dueAt: input.dueAt,
      priority: input.priority,
      category: sanitizeText(input.category || 'Opérations', 80),
      labelIds: normalizeLabelIds(input.labelIds),
      status: 'todo',
      publicationStatus: effectivePublicationStatus,
      progressMode: validSubtasks.length > 0 ? 'auto' : 'manual',
      progress: 0,
      subtaskCount: validSubtasks.length,
      completedSubtaskCount: 0,
      completedAt: null,
      deletedAt: null,
      acceptanceStatus: hasExternalAssignee ? 'pending' : null,
      acceptedAt: null,
      rejectedAt: null,
      rejectionReason: null,
      attachments: normalizedAttachments,
      createdAt: now,
      updatedAt: now,
    });

    // 2. Créer les étapes (sous-tâches) en lot
    if (validSubtasks.length > 0) {
      const batch = writeBatch(db);
      validSubtasks.forEach((step, index) => {
        const subRef = doc(collection(db, 'tasks', taskId, 'subtasks'));
        batch.set(subRef, {
          title: step.title,
          description: step.description || null,
          order: index,
          completed: false,
          completedBy: null,
          completedAt: null,
          ownerId: targetOwnerId,
          publicationStatus: effectivePublicationStatus,
          createdAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }

    if (hasExternalAssignee) {
      const clientLabel = cleanClientName ? ` — Client : ${cleanClientName}` : '';
      await createNotification({
        recipientId: targetOwnerId,
        type: 'task_assigned',
        title: `Tâche attribuée [${finalTaskCode}] : ${sanitizeText(input.title, 120)}`,
        message: `${fullName} vous a attribué la tâche « ${sanitizeText(input.title, 120)} » (${finalTaskCode}${clientLabel}) avec échéance le ${input.dueAt}. Veuillez l’accepter ou indiquer un motif de refus.`,
        entityType: 'task',
        entityId: taskId,
      });
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorName: fullName,
      action: hasExternalAssignee
        ? 'task_created_attributed'
        : effectivePublicationStatus === 'published'
        ? 'task_created_published'
        : 'task_created_draft',
      entityType: 'task',
      entityId: taskId,
      metadata: {
        taskCode: finalTaskCode,
        clientName: cleanClientName,
        ownerId: targetOwnerId,
        title: sanitizeText(input.title, 200),
        priority: input.priority,
        subtasks: validSubtasks.length,
      },
    });

    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tasks/${taskId}`);
  }
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'permission-denied') return true;
  const msg = (error as { message?: unknown }).message;
  return typeof msg === 'string' && msg.toLowerCase().includes('permission');
}

export async function acceptAssignedTask(actor: UserPrivate, task: Task): Promise<void> {
  if (task.ownerId !== actor.uid) {
    throw new Error('Seul le collaborateur destinataire peut accepter cette tâche.');
  }
  if (task.status === 'completed' || task.status === 'cancelled') {
    throw new Error('Cette tâche est déjà clôturée.');
  }
  if (task.acceptanceStatus === 'accepted') {
    return;
  }

  const actorName = sanitizeText(`${actor.firstName} ${actor.lastName}`.trim(), 160) || 'Collaborateur';
  const nextStatus: TaskStatus = task.status === 'todo' ? 'in_progress' : task.status;
  const path = `tasks/${task.id}`;
  const writeAcceptance = () =>
    updateDoc(doc(db, 'tasks', task.id), {
      acceptanceStatus: 'accepted',
      acceptedAt: serverTimestamp(),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

  try {
    try {
      await writeAcceptance();
    } catch (firstErr) {
      if (isPermissionDeniedError(firstErr) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await writeAcceptance();
      } else {
        throw firstErr;
      }
    }

    if (task.createdBy && task.createdBy !== actor.uid) {
      await createNotification({
        recipientId: task.createdBy,
        type: 'task_accepted',
        title: `Tâche acceptée : ${sanitizeText(task.title, 140)}`,
        message: `${actorName} a accepté la tâche « ${sanitizeText(task.title, 140)} » et démarré son exécution.`,
        entityType: 'task',
        entityId: task.id,
      }).catch(() => undefined);
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorName,
      action: 'task_accepted',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, assignedBy: task.createdBy },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rejectAssignedTask(
  actor: UserPrivate,
  task: Task,
  reason: string
): Promise<void> {
  if (task.ownerId !== actor.uid) {
    throw new Error('Seul le collaborateur destinataire peut refuser cette tâche.');
  }
  if (task.status === 'completed' || task.status === 'cancelled') {
    throw new Error('Cette tâche est déjà clôturée.');
  }
  const cleanReason = sanitizeText(reason, 1000);
  if (cleanReason.length < 3) {
    throw new Error('Veuillez indiquer un motif de refus (au moins 3 caractères).');
  }

  const actorName = sanitizeText(`${actor.firstName} ${actor.lastName}`.trim(), 160) || 'Collaborateur';
  const path = `tasks/${task.id}`;
  const writeRejection = () =>
    updateDoc(doc(db, 'tasks', task.id), {
      acceptanceStatus: 'rejected',
      rejectedAt: serverTimestamp(),
      rejectionReason: cleanReason,
      status: 'blocked',
      updatedAt: serverTimestamp(),
    });

  try {
    try {
      await writeRejection();
    } catch (firstErr) {
      if (isPermissionDeniedError(firstErr) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await writeRejection();
      } else {
        throw firstErr;
      }
    }

    if (task.createdBy && task.createdBy !== actor.uid) {
      await createNotification({
        recipientId: task.createdBy,
        type: 'task_rejected',
        title: `Tâche refusée : ${sanitizeText(task.title, 140)}`,
        message: `${actorName} a refusé la tâche « ${sanitizeText(task.title, 140)} ». Motif : ${cleanReason}`,
        entityType: 'task',
        entityId: task.id,
      }).catch(() => undefined);
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorName,
      action: 'task_rejected',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, reason: cleanReason },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePersonalTaskDetails(
  actor: UserPrivate,
  task: Task,
  updates: {
    taskCode?: string | null;
    clientId?: string | null;
    clientName?: string | null;
    clientCode?: string | null;
    title?: string;
    description?: string;
    startAt?: string;
    plannedDate?: string;
    dueAt?: string;
    priority?: TaskPriority;
    category?: string;
    labelIds?: string[];
    publicationStatus?: PublicationStatus;
    status?: TaskStatus;
    progress?: number;
    attachments?: Array<{ id: string; name: string; url: string; type: string; size?: number }>;
  }
): Promise<void> {
  const path = `tasks/${task.id}`;
  const fullName = `${actor.firstName} ${actor.lastName}`.trim();

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.taskCode !== undefined) {
    patch.taskCode = updates.taskCode ? sanitizeText(updates.taskCode, 40).toUpperCase() : null;
  }
  if (updates.clientId !== undefined) {
    patch.clientId = updates.clientId ? sanitizeText(updates.clientId, 128) : null;
  }
  if (updates.clientName !== undefined) {
    patch.clientName = updates.clientName ? sanitizeText(updates.clientName, 120) : null;
  }
  if (updates.clientCode !== undefined) {
    patch.clientCode = updates.clientCode ? normalizeClientCode(updates.clientCode) : null;
  }
  if (updates.title !== undefined) patch.title = sanitizeText(updates.title, 200);
  if (updates.description !== undefined) patch.description = sanitizeText(updates.description, 4000);
  if (updates.startAt !== undefined) patch.startAt = updates.startAt;
  if (updates.plannedDate !== undefined) patch.plannedDate = updates.plannedDate;
  if (updates.dueAt !== undefined) patch.dueAt = updates.dueAt;
  if (updates.priority !== undefined) patch.priority = updates.priority;
  if (updates.category !== undefined) patch.category = sanitizeText(updates.category, 80);
  if (updates.labelIds !== undefined) patch.labelIds = normalizeLabelIds(updates.labelIds);
  if (updates.publicationStatus !== undefined) patch.publicationStatus = updates.publicationStatus;
  if (updates.attachments !== undefined) {
    patch.attachments = normalizeTaskAttachments(updates.attachments);
  }

  if (updates.status !== undefined) {
    // Sécurité métier : aucune tâche ne peut être archivée/complétée directement sans la 2ème validation Admin
    if (updates.status === 'completed') {
      throw new Error(
        'La clôture et l’archivage requièrent la double validation : 1ère validation par le collaborateur puis validation finale (soldée ou non soldée) par l’administrateur.'
      );
    }
    patch.status = updates.status;
  }

  if (updates.progress !== undefined && task.progressMode === 'manual') {
    patch.progress = clampManualProgress(updates.progress, false);
    if (!updates.status && patch.progress && Number(patch.progress) > 0 && task.status === 'todo') {
      patch.status = 'in_progress';
    }
  }

  try {
    await updateDoc(doc(db, 'tasks', task.id), patch);

    // Synchroniser la visibilité des sous-tâches lors de la publication d'un brouillon
    if (updates.publicationStatus && updates.publicationStatus !== task.publicationStatus) {
      const subSnap = await getDocs(
        query(collection(db, 'tasks', task.id, 'subtasks'), where('ownerId', '==', task.ownerId))
      );
      if (!subSnap.empty) {
        const batch = writeBatch(db);
        subSnap.docs.forEach((s) => {
          batch.update(s.ref, { publicationStatus: updates.publicationStatus });
        });
        await batch.commit();
      }
    }

    // Si tâche issue de mission, synchroniser progression & statut sur missionAssignments
    if (task.source === 'mission' && task.assignmentId && (patch.progress !== undefined || patch.status !== undefined)) {
      const nextStatus = (patch.status as TaskStatus) || task.status;
      const mappedWorkStatus =
        nextStatus === 'blocked'
          ? 'blocked'
          : nextStatus === 'submitted'
          ? 'submitted'
          : 'in_progress';
      await updateDoc(doc(db, 'missionAssignments', task.assignmentId), {
        progress: patch.progress !== undefined ? patch.progress : task.progress,
        workStatus: mappedWorkStatus,
        updatedAt: serverTimestamp(),
      });
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorName: fullName,
      action:
        updates.publicationStatus === 'published' && task.publicationStatus === 'draft'
          ? 'task_published'
          : 'task_updated',
      entityType: 'task',
      entityId: task.id,
      metadata: {
        dueAt: updates.dueAt || task.dueAt,
        priority: updates.priority || task.priority,
        status: updates.status || task.status,
      },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function isActorAdmin(actor: UserPrivate): boolean {
  return (
    actor.role === 'admin' ||
    actor.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
  );
}

/**
 * 1ère validation par le collaborateur propriétaire de la tâche (personnelle ou reçue via mission).
 * Publie automatiquement un éventuel brouillon personnel afin que l'Administrateur / Super Administrateur
 * puisse effectuer la 2ème validation avant archivage.
 */
export async function submitTaskFirstValidation(
  actor: UserPrivate,
  task: Task,
  submissionNote: string,
  adminRecipientIds: string[] = []
): Promise<void> {
  if (task.ownerId !== actor.uid) {
    throw new Error('Seul le collaborateur titulaire de la tâche peut effectuer la 1ère validation.');
  }
  if (task.status === 'completed' || task.status === 'cancelled') {
    throw new Error('Cette tâche est déjà clôturée ou annulée.');
  }

  const fullName = `${actor.firstName} ${actor.lastName}`.trim();
  const cleanNote = sanitizeText(
    submissionNote || 'Travail terminé par le collaborateur — en attente de 2ème validation administrateur.',
    2000
  );
  const nextProgress =
    task.progressMode === 'auto'
      ? Math.min(99, Math.max(0, task.progress || 0))
      : Math.max(90, Math.min(99, task.progress || 90));
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    const taskPatch: Record<string, unknown> = {
      status: 'submitted',
      progress: nextProgress,
      firstValidatedBy: actor.uid,
      firstValidatedByName: sanitizeText(fullName, 160),
      firstValidatedAt: now,
      submissionNote: cleanNote,
      updatedAt: now,
    };
    if (task.source === 'personal' && task.publicationStatus !== 'published') {
      taskPatch.publicationStatus = 'published';
    }
    batch.update(doc(db, 'tasks', task.id), taskPatch);

    if (task.source === 'mission' && task.assignmentId) {
      batch.update(doc(db, 'missionAssignments', task.assignmentId), {
        workStatus: 'submitted',
        progress: nextProgress,
        submittedAt: now,
        submissionNote: cleanNote,
        updatedAt: now,
      });
    }

    await batch.commit();

    // Publier les sous-tâches si la tâche était en brouillon
    if (task.source === 'personal' && task.publicationStatus === 'draft') {
      const subSnap = await getDocs(
        query(collection(db, 'tasks', task.id, 'subtasks'), where('ownerId', '==', task.ownerId))
      );
      if (!subSnap.empty) {
        const subBatch = writeBatch(db);
        subSnap.docs.forEach((s) => {
          subBatch.update(s.ref, { publicationStatus: 'published' });
        });
        await subBatch.commit();
      }
    }

    // Notifier les administrateurs pour la 2ème validation avant archivage
    const uniqueTargets = new Set(
      adminRecipientIds.filter((uid) => Boolean(uid) && uid !== actor.uid)
    );
    if (task.createdBy && task.createdBy !== actor.uid) {
      uniqueTargets.add(task.createdBy);
    }
    for (const recipientId of uniqueTargets) {
      await createNotification({
        recipientId,
        type: 'task_first_validated',
        title: `1ère validation (1/2) effectuée : ${sanitizeText(task.title, 120)}`,
        message: `${fullName} a validé son travail (1/2). En attente de votre 2ème validation administrateur (Déjà payé / soldé ou Non soldé) avant archivage. Note : ${cleanNote.slice(0, 140)}`,
        entityType: 'task',
        entityId: task.id,
      });
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorName: fullName,
      action: 'task_first_validated',
      entityType: 'task',
      entityId: task.id,
      metadata: {
        source: task.source,
        assignmentId: task.assignmentId || null,
        note: cleanNote,
      },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

/**
 * 2ème validation finale avant archivage (réservée exclusivement à l'Administrateur / Super Administrateur)
 * avec choix obligatoire entre `settled` ("Déjà payé / soldé") et `unsettled` ("Non soldé"),
 * ou demande de corrections (`changes_requested`).
 */
export async function finalizeTaskSecondValidation(
  actor: UserPrivate,
  task: Task,
  decision: 'approved' | 'changes_requested',
  options: {
    paymentStatus?: PaymentStatus;
    reviewComment?: string;
  }
): Promise<void> {
  const isAdminActor = isActorAdmin(actor);
  if (decision === 'approved' && !isAdminActor) {
    throw new Error(
      'Seul un Administrateur / Super Administrateur peut effectuer la 2ème validation finale et archiver une tâche.'
    );
  }
  if (decision === 'approved' && !options.paymentStatus) {
    throw new Error(
      'Veuillez cocher « Déjà payé / soldé » ou « Non soldé » avant de valider définitivement la tâche.'
    );
  }

  const cleanComment = sanitizeText(options.reviewComment || '', 2000);
  if (decision === 'changes_requested' && cleanComment.length < 3) {
    throw new Error('Veuillez préciser les corrections attendues.');
  }

  const actorName = `${actor.firstName} ${actor.lastName}`.trim();
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    if (decision === 'approved') {
      const paymentStatus = options.paymentStatus as PaymentStatus;
      batch.update(doc(db, 'tasks', task.id), {
        status: 'completed',
        progress: 100,
        completedAt: now,
        archivedAt: now,
        secondValidatedBy: actor.uid,
        secondValidatedByName: sanitizeText(actorName, 160),
        secondValidatedAt: now,
        reviewComment: cleanComment || '2ème validation finale effectuée — tâche archivée.',
        paymentStatus,
        settledAt: paymentStatus === 'settled' ? now : null,
        settledBy: paymentStatus === 'settled' ? actor.uid : null,
        updatedAt: now,
      });

      if (task.assignmentId) {
        batch.update(doc(db, 'missionAssignments', task.assignmentId), {
          workStatus: 'approved',
          progress: 100,
          reviewedAt: now,
          reviewComment: cleanComment || '2ème validation finale effectuée.',
          paymentStatus,
          archivedAt: now,
          settledAt: paymentStatus === 'settled' ? now : null,
          updatedAt: now,
        });
      }
    } else {
      batch.update(doc(db, 'tasks', task.id), {
        status: 'changes_requested',
        reviewComment: cleanComment,
        updatedAt: now,
      });

      if (task.assignmentId) {
        batch.update(doc(db, 'missionAssignments', task.assignmentId), {
          workStatus: 'changes_requested',
          progress: Math.min(95, task.progress),
          reviewedAt: now,
          reviewComment: cleanComment,
          updatedAt: now,
        });
      }
    }

    await batch.commit();

    if (task.ownerId && task.ownerId !== actor.uid) {
      const paymentLabel =
        options.paymentStatus === 'settled' ? 'Déjà payé / soldé' : 'Non soldé';
      await createNotification({
        recipientId: task.ownerId,
        type: decision === 'approved' ? 'task_final_validated' : 'changes_requested',
        title:
          decision === 'approved'
            ? `Tâche validée (2/2) & archivée : ${sanitizeText(task.title, 120)}`
            : `Corrections demandées : ${sanitizeText(task.title, 120)}`,
        message:
          decision === 'approved'
            ? `${actorName} a effectué la 2ème validation finale. Statut financier : ${paymentLabel}. ${cleanComment}`
            : `${actorName} demande des ajustements avant validation finale : ${cleanComment}`,
        entityType: 'task',
        entityId: task.id,
      });
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorName,
      action:
        decision === 'approved' ? 'task_second_validated_archived' : 'task_changes_requested',
      entityType: 'task',
      entityId: task.id,
      metadata: {
        source: task.source,
        paymentStatus: options.paymentStatus || null,
        comment: cleanComment,
      },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

/**
 * Permet à l'Administrateur / Super Administrateur de classer ultérieurement une tâche archivée
 * comme « Déjà payé / soldé » ou « Non soldé ».
 */
export async function updateTaskSettlementStatus(
  adminActor: UserPrivate,
  task: Task,
  paymentStatus: PaymentStatus
): Promise<void> {
  if (!isActorAdmin(adminActor)) {
    throw new Error('Seul un administrateur peut modifier le statut de règlement d’une tâche archivée.');
  }

  const adminName = `${adminActor.firstName} ${adminActor.lastName}`.trim();
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tasks', task.id), {
      paymentStatus,
      settledAt: paymentStatus === 'settled' ? now : null,
      settledBy: paymentStatus === 'settled' ? adminActor.uid : null,
      updatedAt: now,
    });
    if (task.assignmentId) {
      batch.update(doc(db, 'missionAssignments', task.assignmentId), {
        paymentStatus,
        settledAt: paymentStatus === 'settled' ? now : null,
        updatedAt: now,
      });
    }
    await batch.commit();

    if (task.ownerId && task.ownerId !== adminActor.uid) {
      const label = paymentStatus === 'settled' ? 'Déjà payé / soldé' : 'Non soldé';
      await createNotification({
        recipientId: task.ownerId,
        type: 'task_settlement_updated',
        title: `Statut de règlement mis à jour : ${sanitizeText(task.title, 120)}`,
        message: `${adminName} a classé cette tâche archivée comme « ${label} ».`,
        entityType: 'task',
        entityId: task.id,
      });
    }

    await recordAuditLog({
      actorUid: adminActor.uid,
      actorName: adminName,
      action: 'task_settlement_updated',
      entityType: 'task',
      entityId: task.id,
      metadata: { paymentStatus },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

/**
 * Suppression logique d'une tâche (conserve l'historique et l'audit).
 */
export async function softDeleteTask(actor: UserPrivate, task: Task): Promise<void> {
  const path = `tasks/${task.id}`;
  try {
    await updateDoc(doc(db, 'tasks', task.id), {
      status: 'cancelled',
      deletedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await recordAuditLog({
      actorUid: actor.uid,
      actorName: `${actor.firstName} ${actor.lastName}`.trim(),
      action: 'task_soft_deleted',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, publicationStatus: task.publicationStatus },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addSubtask(
  actor: UserPrivate,
  task: Task,
  title: string,
  description: string,
  currentSubtasks: Subtask[]
): Promise<void> {
  const path = `tasks/${task.id}/subtasks`;
  const cleanTitle = sanitizeText(title, 200);
  if (!cleanTitle) return;

  try {
    const subRef = doc(collection(db, 'tasks', task.id, 'subtasks'));
    await setDoc(subRef, {
      title: cleanTitle,
      description: sanitizeText(description, 1000) || null,
      order: currentSubtasks.length,
      completed: false,
      completedBy: null,
      completedAt: null,
      ownerId: task.ownerId,
      publicationStatus: task.publicationStatus,
      createdAt: serverTimestamp(),
    });

    const newTotal = currentSubtasks.length + 1;
    const completedCount = currentSubtasks.filter((s) => s.completed).length;
    const autoProgress = computeAutoProgress(completedCount, newTotal);
    const boundedProgress = task.status === 'completed' ? 100 : Math.min(99, autoProgress);

    await updateDoc(doc(db, 'tasks', task.id), {
      progressMode: 'auto',
      subtaskCount: newTotal,
      completedSubtaskCount: completedCount,
      progress: boundedProgress,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleSubtaskCompletion(
  actor: UserPrivate,
  task: Task,
  subtask: Subtask,
  allSubtasks: Subtask[]
): Promise<void> {
  const path = `tasks/${task.id}/subtasks/${subtask.id}`;
  const nextCompleted = !subtask.completed;

  try {
    await updateDoc(doc(db, 'tasks', task.id, 'subtasks', subtask.id), {
      completed: nextCompleted,
      completedBy: nextCompleted ? actor.uid : null,
      completedAt: nextCompleted ? serverTimestamp() : null,
    });

    const newCompletedCount = allSubtasks.reduce(
      (acc, s) => acc + (s.id === subtask.id ? (nextCompleted ? 1 : 0) : s.completed ? 1 : 0),
      0
    );
    const total = allSubtasks.length;
    const computed = computeAutoProgress(newCompletedCount, total);
    // 100 % réservé à la tâche officiellement terminée (ou prête à soumettre sur mission)
    const nextProgress =
      task.status === 'completed'
        ? 100
        : task.source === 'mission'
        ? Math.min(99, computed)
        : computed;

    const nextStatus: TaskStatus =
      (task.status === 'todo' && newCompletedCount > 0) || task.status === 'changes_requested'
        ? 'in_progress'
        : task.status;

    await updateDoc(doc(db, 'tasks', task.id), {
      progressMode: 'auto',
      subtaskCount: total,
      completedSubtaskCount: newCompletedCount,
      progress: nextProgress,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    if (task.source === 'mission' && task.assignmentId) {
      await updateDoc(doc(db, 'missionAssignments', task.assignmentId), {
        progress: nextProgress,
        workStatus:
          nextStatus === 'blocked'
            ? 'blocked'
            : nextStatus === 'submitted'
            ? 'submitted'
            : 'in_progress',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeSubtask(
  task: Task,
  subtaskId: string,
  allSubtasks: Subtask[]
): Promise<void> {
  if (task.status === 'completed' || task.status === 'cancelled') {
    throw new Error('Impossible de modifier les étapes d’une tâche déjà terminée ou annulée.');
  }
  const path = `tasks/${task.id}/subtasks/${subtaskId}`;
  try {
    await deleteDoc(doc(db, 'tasks', task.id, 'subtasks', subtaskId));
    const remaining = allSubtasks.filter((s) => s.id !== subtaskId);
    const completedCount = remaining.filter((s) => s.completed).length;
    const nextMode = remaining.length > 0 ? 'auto' : 'manual';
    const rawAuto = computeAutoProgress(completedCount, remaining.length);
    const nextProgress =
      remaining.length > 0
        ? task.source === 'mission'
          ? Math.min(99, rawAuto)
          : rawAuto
        : 0;

    await updateDoc(doc(db, 'tasks', task.id), {
      progressMode: nextMode,
      subtaskCount: remaining.length,
      completedSubtaskCount: completedCount,
      progress: nextProgress,
      updatedAt: serverTimestamp(),
    });

    if (task.source === 'mission' && task.assignmentId) {
      await updateDoc(doc(db, 'missionAssignments', task.assignmentId), {
        progress: nextProgress,
        workStatus:
          task.status === 'blocked'
            ? 'blocked'
            : task.status === 'submitted'
            ? 'submitted'
            : 'in_progress',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMyTasks(
  uid: string,
  onData: (tasks: Task[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'tasks';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Task, 'id'>) }))
        .filter((t) => !t.deletedAt)
        .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export function subscribePublishedTasks(
  onData: (tasks: Task[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'tasks';
  const q = query(collection(db, path), where('publicationStatus', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Task, 'id'>) }))
        .filter((t) => !t.deletedAt)
        .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export function subscribeTaskById(
  taskId: string,
  onData: (task: Task | null) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = `tasks/${taskId}`;
  return onSnapshot(
    doc(db, 'tasks', taskId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<Task, 'id'>) });
    },
    (error) => {
      logFirestoreError(error, OperationType.GET, path);
      onError?.(error);
    }
  );
}

export function subscribeTaskSubtasks(
  taskId: string,
  ownerId: string,
  isPublished: boolean,
  onData: (subtasks: Subtask[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = `tasks/${taskId}/subtasks`;
  const q = isPublished
    ? query(collection(db, 'tasks', taskId, 'subtasks'), where('publicationStatus', '==', 'published'))
    : query(collection(db, 'tasks', taskId, 'subtasks'), where('ownerId', '==', ownerId));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Subtask, 'id'>) }))
        .sort((a, b) => a.order - b.order);
      onData(items);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export function subscribeTaskComments(
  taskId: string,
  visibility: 'company' | 'private',
  authorUid: string,
  onData: (comments: TaskComment[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'comments';
  // Requête mono-champ conforme aux règles allow list (aucun index composite requis)
  const q =
    visibility === 'company'
      ? query(collection(db, path), where('visibility', '==', 'company'))
      : query(collection(db, path), where('authorId', '==', authorUid));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskComment, 'id'>) }))
        .filter((c) => c.taskId === taskId)
        .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export async function addTaskComment(
  actor: UserPrivate,
  task: Task,
  content: string
): Promise<void> {
  const clean = sanitizeText(content, 2000);
  if (!clean) return;

  const path = 'comments';
  const fullName = `${actor.firstName} ${actor.lastName}`.trim();
  try {
    const ref = doc(collection(db, path));
    const now = serverTimestamp();
    await setDoc(ref, {
      taskId: task.id,
      missionId: task.missionId || null,
      authorId: actor.uid,
      authorName: sanitizeText(fullName, 160),
      content: clean,
      visibility: task.publicationStatus === 'published' ? 'company' : 'private',
      createdAt: now,
      updatedAt: now,
    });

    if (task.ownerId !== actor.uid) {
      await createNotification({
        recipientId: task.ownerId,
        type: 'comment_added',
        title: `Nouveau commentaire sur « ${task.title} »`,
        message: `${fullName} a commenté : ${clean.slice(0, 140)}`,
        entityType: 'task',
        entityId: task.id,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
