import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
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
import { addDaysISO, getTodayDoualaISO } from '../../utils/dateUtils';
import { sanitizeText } from '../../utils/taskUtils';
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

export const MAX_ATTACHMENT_FILE_BYTES = 1024 * 1024 * 1024; // 1 Go (1 073 741 824 octets)

export interface CreateMissionInput {
  title: string;
  description: string;
  objectives: string;
  instructions: string;
  startAt: string;
  dueAt: string;
  priority: TaskPriority;
  category: string;
  clientId?: string | null;
  clientName?: string | null;
  clientCode?: string | null;
  missionCode?: string | null;
  checklistTemplate: string[];
  assignees: UserPublic[];
  attachments?: ChatAttachment[];
}

function normalizeMissionAttachments(attachments?: ChatAttachment[]) {
  const list = attachments || [];
  if (list.length > 10) {
    throw new Error('Maximum 10 pièces jointes autorisées par mission.');
  }
  return list.map((att, idx) => {
    if (!att.url || att.url.length > 950000) {
      throw new Error(
        `Le fichier « ${att.name || 'joint'} » n’a pas une URL valide pour Firestore.`
      );
    }
    if ((att.size || 0) > MAX_ATTACHMENT_FILE_BYTES) {
      throw new Error(
        `Le fichier « ${att.name || 'joint'} » dépasse la limite maximale de 1 Go par fichier.`
      );
    }
    return {
      id: sanitizeText(att.id || '', 128) || `att_${idx}_${Date.now()}`,
      name: sanitizeText(att.name || '', 160) || `fichier_${idx + 1}`,
      url: att.url,
      type: sanitizeText(att.type || 'application/octet-stream', 128) || 'application/octet-stream',
      size: Math.min(MAX_ATTACHMENT_FILE_BYTES, Math.max(0, Math.round(att.size || 0))),
    };
  });
}

function isPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'permission-denied') return true;
  const msg = (error as { message?: unknown }).message;
  return typeof msg === 'string' && msg.toLowerCase().includes('permission');
}

function isValidFirestoreId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(value);
}

function sanitizeCodePoints(value: unknown, maxCodePoints: number): string {
  const trimmed = String(value ?? '').trim();
  const points = Array.from(trimmed);
  return points.length > maxCodePoints ? points.slice(0, maxCodePoints).join('') : trimmed;
}

async function getDocPreferServer(ref: ReturnType<typeof doc>) {
  try {
    return await getDocFromServer(ref);
  } catch (err) {
    if (isPermissionError(err)) throw err;
    return await getDoc(ref);
  }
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
  const managerName = sanitizeText(`${manager.firstName} ${manager.lastName}`.trim(), 160) || 'Responsable';
  const cleanSteps = input.checklistTemplate
    .map((s) => sanitizeText(s, 200))
    .filter((s) => s.length > 0)
    .slice(0, 30);
  const normalizedAttachments = normalizeMissionAttachments(input.attachments);

  const uniqueAssignees = Array.from(new Map(input.assignees.map((u) => [u.uid, u])).values()).slice(0, 50);
  const assignedIds = uniqueAssignees.map((u) => u.uid);

  const cleanClientCode = input.clientCode ? normalizeClientCode(input.clientCode) : null;
  const cleanClientName = input.clientName ? sanitizeText(input.clientName, 120) : null;
  const cleanClientId = input.clientId ? sanitizeText(input.clientId, 128) : null;
  const finalMissionCode =
    sanitizeText(input.missionCode || '', 40).toUpperCase() ||
    generateStructuredTaskCode({
      clientCode: cleanClientCode,
      prefix: 'MS',
      dateISO: input.startAt,
    });

  const now = serverTimestamp();

  try {
    // 1. Créer d'abord le document parent mission
    await setDoc(missionRef, {
      missionCode: finalMissionCode,
      clientId: cleanClientId,
      clientName: cleanClientName,
      clientCode: cleanClientCode,
      title: sanitizeText(input.title, 200),
      description: sanitizeText(input.description, 4000),
      objectives: sanitizeText(input.objectives, 2000),
      instructions: sanitizeText(input.instructions, 4000),
      createdBy: manager.uid,
      creatorName: managerName,
      startAt: input.startAt,
      dueAt: input.dueAt,
      priority: input.priority,
      status: 'published',
      category: sanitizeText(input.category || 'Opérations', 80) || 'Opérations',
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
      const empName = sanitizeText(`${emp.firstName} ${emp.lastName}`.trim(), 160) || 'Collaborateur';
      const assignTaskCode = generateStructuredTaskCode({
        clientCode: cleanClientCode,
        prefix: 'WB',
        dateISO: input.startAt,
      });
      batch.set(doc(db, 'missionAssignments', assignmentId), {
        missionId,
        missionTitle: sanitizeText(input.title, 200) || 'Mission',
        taskCode: assignTaskCode,
        clientId: cleanClientId,
        clientName: cleanClientName,
        clientCode: cleanClientCode,
        employeeId: emp.uid,
        employeeName: empName,
        assignedBy: manager.uid,
        assignedByName: managerName,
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
      const clientText = cleanClientName ? ` (Client : ${cleanClientName})` : '';
      batch.set(notifRef, {
        recipientId: emp.uid,
        type: 'mission_assigned',
        title: `Nouvelle mission [${assignTaskCode}] : ${sanitizeText(input.title, 130)}`,
        message: `${managerName} vous a confié une mission${clientText} à échéance du ${input.dueAt}. Veuillez l’accepter ou indiquer un motif de refus.`,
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
        missionCode: finalMissionCode,
        clientName: cleanClientName,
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
 * Acceptation idempotente d'une affectation de mission :
 * Crée la tâche individuelle liée et passe l'affectation à accepted/in_progress
 * (lot atomique avec repli vérifié si le jeton doit être rafraîchi ou si la tâche est créée d'abord).
 */
export async function acceptMissionAssignment(
  employee: UserPrivate,
  assignment: MissionAssignment
): Promise<string> {
  const activeUid = auth.currentUser?.uid || employee.uid;
  const assignmentRef = doc(db, 'missionAssignments', assignment.id);
  const missionRef = doc(db, 'missions', assignment.missionId);
  const deterministicTaskId = `m_${assignment.missionId.slice(0, 48)}_${activeUid.slice(0, 48)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const taskRef = doc(db, 'tasks', deterministicTaskId);
  const empName =
    sanitizeCodePoints(`${employee.firstName} ${employee.lastName}`, 160) || 'Collaborateur';

  let currentAssign: Omit<MissionAssignment, 'id'>;
  try {
    const assignSnap = await getDocPreferServer(assignmentRef);
    if (!assignSnap.exists()) throw new Error('Affectation introuvable.');
    currentAssign = assignSnap.data() as Omit<MissionAssignment, 'id'>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `missionAssignments/${assignment.id}`);
  }

  if (currentAssign.employeeId && currentAssign.employeeId !== activeUid) {
    throw new Error('Cette affectation ne correspond pas au compte connecté.');
  }

  // Idempotence stricte : si déjà acceptée avec tâche créée, ne rien dupliquer
  if (currentAssign.acceptanceStatus === 'accepted' && currentAssign.taskId) {
    return currentAssign.taskId;
  }
  if (currentAssign.acceptanceStatus === 'rejected') {
    throw new Error('Cette affectation a déjà été refusée.');
  }
  if (currentAssign.acceptanceStatus !== 'pending' && currentAssign.acceptanceStatus !== 'accepted') {
    throw new Error('Cette affectation a déjà reçu une réponse.');
  }

  let missionData: Omit<Mission, 'id'>;
  try {
    const missionSnap = await getDocPreferServer(missionRef);
    if (!missionSnap.exists()) throw new Error('Mission parent introuvable.');
    missionData = missionSnap.data() as Omit<Mission, 'id'>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `missions/${assignment.missionId}`);
  }

  let taskAlreadyExists = false;
  try {
    const existingTaskSnap = await getDocPreferServer(taskRef);
    taskAlreadyExists = existingTaskSnap.exists();
  } catch (err) {
    console.warn('Lecture préliminaire tâche liée échouée :', err);
    taskAlreadyExists = false;
  }

  const checklistSteps = (Array.isArray(missionData.checklistTemplate) ? missionData.checklistTemplate : [])
    .map((s) => sanitizeCodePoints(s, 200))
    .filter((s) => s.length > 0)
    .slice(0, 30);

  const todayFallback = getTodayDoualaISO();
  const dueFallback = addDaysISO(todayFallback, 7);

  const rawStartAt = missionData.startAt || currentAssign.startAt || assignment.startAt || '';
  const safeStartAt =
    typeof rawStartAt === 'string' && rawStartAt.length >= 8 && rawStartAt.length <= 40
      ? rawStartAt
      : todayFallback;

  const rawDueAt = missionData.dueAt || currentAssign.dueAt || assignment.dueAt || '';
  const safeDueAt =
    typeof rawDueAt === 'string' && rawDueAt.length >= 8 && rawDueAt.length <= 40
      ? rawDueAt
      : dueFallback;

  const safeTitle =
    sanitizeCodePoints(
      missionData.title || currentAssign.missionTitle || assignment.missionTitle || '',
      200
    ) || 'Mission';
  const safeCreatorName =
    sanitizeCodePoints(
      missionData.creatorName || currentAssign.assignedByName || assignment.assignedByName || '',
      160
    ) || 'Responsable';
  const safeCategory = sanitizeCodePoints(missionData.category || '', 80) || 'Opérations';
  const rawPriority = missionData.priority || currentAssign.priority || assignment.priority || 'normal';
  const safePriority: TaskPriority =
    rawPriority === 'low' || rawPriority === 'normal' || rawPriority === 'high' || rawPriority === 'urgent'
      ? rawPriority
      : 'normal';

  const safeCreatedBy = isValidFirestoreId(missionData.createdBy)
    ? missionData.createdBy
    : isValidFirestoreId(currentAssign.assignedBy)
    ? currentAssign.assignedBy
    : activeUid;

  const rawAttachments = (Array.isArray(missionData.attachments) ? missionData.attachments : [])
    .slice(0, 10)
    .filter((att) => Boolean(att && typeof att.url === 'string' && att.url.length >= 1 && att.url.length <= 950000))
    .map((att, idx) => {
      const numericSize = Number(att.size);
      const safeSize = Number.isFinite(numericSize)
        ? Math.min(MAX_ATTACHMENT_FILE_BYTES, Math.max(0, Math.round(numericSize)))
        : 0;
      return {
        id: sanitizeCodePoints(att.id || '', 128) || `att_${idx}_${Date.now()}`,
        name: sanitizeCodePoints(att.name || '', 160) || `fichier_${idx + 1}`,
        url: String(att.url),
        type: sanitizeCodePoints(att.type || 'application/octet-stream', 128) || 'application/octet-stream',
        size: safeSize,
      };
    });

  // Garantir que le document tâche respecte toujours la limite Firestore de 1 Mio même avec d'anciens data: URLs
  let cumulativeUrlBytes = 0;
  const normalizedTaskAttachments = rawAttachments.filter((att) => {
    if (cumulativeUrlBytes + att.url.length > 850000) return false;
    cumulativeUrlBytes += att.url.length;
    return true;
  });

  const resolvedClientId =
    sanitizeCodePoints(missionData.clientId || currentAssign.clientId || assignment.clientId || '', 128) || null;
  const resolvedClientName =
    sanitizeCodePoints(missionData.clientName || currentAssign.clientName || assignment.clientName || '', 120) || null;
  const resolvedClientCode =
    sanitizeCodePoints(missionData.clientCode || currentAssign.clientCode || assignment.clientCode || '', 16) || null;
  const resolvedTaskCode =
    sanitizeCodePoints(currentAssign.taskCode || assignment.taskCode || '', 40) ||
    generateStructuredTaskCode({
      clientCode: resolvedClientCode,
      prefix: 'WB',
      dateISO: safeStartAt,
    });

  const buildTaskPayload = () => {
    const ts = serverTimestamp();
    return {
      taskCode: resolvedTaskCode,
      clientId: resolvedClientId,
      clientName: resolvedClientName,
      clientCode: resolvedClientCode,
      title: safeTitle,
      description: sanitizeCodePoints(
        [
          missionData.description || '',
          missionData.objectives ? `\n\nObjectifs :\n${missionData.objectives}` : '',
          missionData.instructions ? `\n\nInstructions :\n${missionData.instructions}` : '',
        ].join(''),
        4000
      ),
      createdBy: safeCreatedBy,
      creatorName: safeCreatorName,
      ownerId: activeUid,
      ownerName: empName,
      source: 'mission' as const,
      missionId: assignment.missionId,
      assignmentId: assignment.id,
      startAt: safeStartAt,
      plannedDate: safeStartAt,
      dueAt: safeDueAt,
      priority: safePriority,
      category: safeCategory,
      labelIds: [] as string[],
      status: 'in_progress' as const,
      publicationStatus: 'published' as const,
      progressMode: checklistSteps.length > 0 ? ('auto' as const) : ('manual' as const),
      progress: 0,
      subtaskCount: checklistSteps.length,
      completedSubtaskCount: 0,
      completedAt: null,
      deletedAt: null,
      attachments: normalizedTaskAttachments,
      createdAt: ts,
      updatedAt: ts,
    };
  };

  const buildAssignPatch = () => {
    const ts = serverTimestamp();
    const patch: Record<string, unknown> = {
      acceptanceStatus: 'accepted',
      workStatus: 'in_progress',
      taskId: deterministicTaskId,
      acceptedAt: ts,
      updatedAt: ts,
    };
    if (!currentAssign.taskCode && resolvedTaskCode) {
      patch.taskCode = resolvedTaskCode;
    }
    if (!currentAssign.clientId && resolvedClientId) {
      patch.clientId = resolvedClientId;
    }
    if (!currentAssign.clientName && resolvedClientName) {
      patch.clientName = resolvedClientName;
    }
    if (!currentAssign.clientCode && resolvedClientCode) {
      patch.clientCode = resolvedClientCode;
    }
    // Réparer tout champ requis manquant ou vide sur l'affectation existante pour satisfaire isValidMissionAssignment
    if (!currentAssign.missionTitle || currentAssign.missionTitle.trim().length < 1) {
      patch.missionTitle = safeTitle;
    }
    if (!currentAssign.employeeName || currentAssign.employeeName.trim().length < 1) {
      patch.employeeName = empName;
    }
    if (!currentAssign.assignedByName || currentAssign.assignedByName.trim().length < 1) {
      patch.assignedByName = safeCreatorName;
    }
    if (!currentAssign.startAt || currentAssign.startAt.length < 8 || currentAssign.startAt.length > 40) {
      patch.startAt = safeStartAt;
    }
    if (!currentAssign.dueAt || currentAssign.dueAt.length < 8 || currentAssign.dueAt.length > 40) {
      patch.dueAt = safeDueAt;
    }
    if (!currentAssign.priority) {
      patch.priority = safePriority;
    }
    if (
      typeof currentAssign.progress !== 'number' ||
      !Number.isFinite(currentAssign.progress) ||
      currentAssign.progress < 0 ||
      currentAssign.progress > 100
    ) {
      patch.progress = 0;
    }
    return patch;
  };

  const commitAtomicBatch = async () => {
    const batch = writeBatch(db);
    if (!taskAlreadyExists) {
      batch.set(taskRef, buildTaskPayload());
    }
    batch.update(assignmentRef, buildAssignPatch());
    await batch.commit();
  };

  let acceptedCommitted = false;
  let lastBatchError: unknown = null;
  try {
    await commitAtomicBatch();
    acceptedCommitted = true;
  } catch (batchErr) {
    lastBatchError = batchErr;
    if (isPermissionError(batchErr) && auth.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
        await commitAtomicBatch();
        acceptedCommitted = true;
      } catch (retryErr) {
        lastBatchError = retryErr;
        acceptedCommitted = false;
      }
    } else {
      console.warn('Lot atomique acceptMissionAssignment non confirmé, bascule séquentielle vérifiée :', batchErr);
      acceptedCommitted = false;
    }
  }

  // Repli séquentiel vérifié (crée la tâche d'abord puis met à jour l'affectation avec exists(/tasks/...))
  if (!acceptedCommitted) {
    if (!taskAlreadyExists) {
      const payload = buildTaskPayload();
      try {
        await setDoc(taskRef, payload);
      } catch (taskErr) {
        let finalTaskErr: unknown = taskErr;
        let resolvedAfterRetry = false;
        if (isPermissionError(taskErr) && auth.currentUser) {
          try {
            await auth.currentUser.getIdToken(true);
            await setDoc(taskRef, buildTaskPayload());
            resolvedAfterRetry = true;
          } catch (retryTaskErr) {
            finalTaskErr = retryTaskErr;
          }
        }
        if (!resolvedAfterRetry) {
          // Re-vérifier côté serveur si la tâche n'existait pas déjà malgré la première lecture
          let existsOnServer = false;
          try {
            const recheckSnap = await getDocFromServer(taskRef);
            existsOnServer = recheckSnap.exists();
          } catch {
            existsOnServer = false;
          }
          if (!existsOnServer) {
            console.error('Échec création tâche de mission (diagnostic champs) :', {
              taskId: deterministicTaskId,
              authUid: auth.currentUser?.uid,
              emailVerified: auth.currentUser?.emailVerified,
              ownerId: payload.ownerId,
              createdBy: payload.createdBy,
              taskCode: payload.taskCode,
              clientId: payload.clientId,
              clientName: payload.clientName,
              clientCode: payload.clientCode,
              creatorNameLen: Array.from(payload.creatorName).length,
              ownerNameLen: Array.from(payload.ownerName).length,
              missionId: payload.missionId,
              assignmentId: payload.assignmentId,
              assignEmployeeId: currentAssign.employeeId,
              titleLen: Array.from(payload.title).length,
              descLen: Array.from(payload.description).length,
              startAt: payload.startAt,
              dueAt: payload.dueAt,
              category: payload.category,
              priority: payload.priority,
              subtaskCount: payload.subtaskCount,
              progressMode: payload.progressMode,
              attachmentsCount: payload.attachments.length,
              attachmentsMeta: payload.attachments.map((a) => ({
                idLen: Array.from(a.id).length,
                nameLen: Array.from(a.name).length,
                urlLen: a.url.length,
                typeLen: Array.from(a.type).length,
                size: a.size,
              })),
              batchError:
                lastBatchError instanceof Error ? lastBatchError.message : String(lastBatchError || ''),
            });
            handleFirestoreError(finalTaskErr, OperationType.CREATE, `tasks/${deterministicTaskId}`);
          }
        }
      }
    }

    try {
      await updateDoc(assignmentRef, buildAssignPatch());
    } catch (assignErr) {
      let updatedAfterRetry = false;
      let finalAssignErr: unknown = assignErr;
      if (isPermissionError(assignErr) && auth.currentUser) {
        try {
          await auth.currentUser.getIdToken(true);
          await updateDoc(assignmentRef, buildAssignPatch());
          updatedAfterRetry = true;
        } catch (retryAssignErr) {
          finalAssignErr = retryAssignErr;
        }
      }
      if (!updatedAfterRetry) {
        let alreadyAcceptedTaskId: string | null = null;
        try {
          const recheckAssignSnap = await getDocFromServer(assignmentRef);
          if (recheckAssignSnap.exists()) {
            const data = recheckAssignSnap.data() as Partial<MissionAssignment>;
            if (data.acceptanceStatus === 'accepted' && data.taskId) {
              alreadyAcceptedTaskId = data.taskId;
            }
          }
        } catch {
          alreadyAcceptedTaskId = null;
        }
        if (!alreadyAcceptedTaskId) {
          handleFirestoreError(finalAssignErr, OperationType.UPDATE, `missionAssignments/${assignment.id}`);
        }
        return alreadyAcceptedTaskId;
      }
    }
  }

  // Créer la checklist indépendante sur la tâche nouvellement créée (sans réécrire celles déjà présentes)
  if (checklistSteps.length > 0) {
    try {
      const existingSubIds = new Set<string>();
      if (taskAlreadyExists) {
        const subtasksCol = collection(db, 'tasks', deterministicTaskId, 'subtasks');
        try {
          const subSnap = await getDocsFromServer(subtasksCol);
          subSnap.docs.forEach((d) => existingSubIds.add(d.id));
        } catch {
          const subSnap = await getDocs(subtasksCol);
          subSnap.docs.forEach((d) => existingSubIds.add(d.id));
        }
      }

      const missingSteps = checklistSteps
        .map((stepTitle, idx) => ({ stepTitle, idx, subId: `step_${idx + 1}` }))
        .filter((item) => !existingSubIds.has(item.subId));

      if (missingSteps.length > 0) {
        const batch = writeBatch(db);
        missingSteps.forEach(({ stepTitle, idx, subId }) => {
          batch.set(doc(db, 'tasks', deterministicTaskId, 'subtasks', subId), {
            title: stepTitle,
            description: null,
            order: idx,
            completed: false,
            completedBy: null,
            completedAt: null,
            ownerId: activeUid,
            publicationStatus: 'published',
            createdAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `tasks/${deterministicTaskId}/subtasks`
      );
    }
  }

  try {
    await createNotification({
      recipientId: assignment.assignedBy,
      type: 'mission_accepted',
      title: `Mission acceptée : ${safeTitle}`,
      message: `${empName} a accepté la mission et démarré son exécution individuelle.`,
      entityType: 'mission',
      entityId: assignment.missionId,
    });
  } catch (err) {
    console.warn('Notification mission acceptée non envoyée :', err);
  }

  await recordAuditLog({
    actorUid: activeUid,
    actorName: empName,
    action: 'mission_assignment_accepted',
    entityType: 'assignment',
    entityId: assignment.id,
    metadata: { missionId: assignment.missionId, taskId: deterministicTaskId },
  });

  return deterministicTaskId;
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
