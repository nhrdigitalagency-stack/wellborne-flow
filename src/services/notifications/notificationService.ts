import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { AppNotification, DeviceToken, NotificationType, Task, UserPublic } from '../../types';
import { addDaysISO, getTodayDoualaISO, isTaskOverdue } from '../../utils/dateUtils';
import { sanitizeText, selectTodayUnsettledTasks } from '../../utils/taskUtils';
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreOfflineOrUnavailable,
  logFirestoreError,
  OperationType,
} from '../firebase/config';

export interface CreateNotificationInput {
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType: AppNotification['entityType'];
  entityId: string;
}

export async function createNotification(input: CreateNotificationInput): Promise<void> {
  const path = 'notifications';
  try {
    const ref = doc(collection(db, path));
    await setDoc(ref, {
      recipientId: input.recipientId,
      type: input.type,
      title: sanitizeText(input.title, 200),
      message: sanitizeText(input.message, 2000),
      entityType: input.entityType,
      entityId: sanitizeText(input.entityId, 128),
      readAt: null,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeUserNotifications(
  userId: string,
  onData: (items: AppNotification[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'notifications';
  // Requête mono-champ (aucun index composite requis) + tri client-side par date décroissante
  const q = query(collection(db, path), where('recipientId', '==', userId));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppNotification, 'id'>),
        }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        .slice(0, 80);
      onData(items);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      readAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(notifications: AppNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.readAt);
  if (unread.length === 0) return;

  const path = 'notifications';
  try {
    const batch = writeBatch(db);
    for (const item of unread.slice(0, 400)) {
      batch.update(doc(db, 'notifications', item.id), {
        readAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function getOrCreateInstallationId(userId: string): string {
  const storageKey = 'taskflow_installation_id';
  let deviceId = localStorage.getItem(storageKey);
  if (!deviceId || !/^[a-zA-Z0-9_-]{8,64}$/.test(deviceId)) {
    deviceId = `web_${crypto.randomUUID().replace(/-/g, '')}`;
    localStorage.setItem(storageKey, deviceId);
  }
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return `${safeUid}_${deviceId}`.slice(0, 128);
}

export async function registerBrowserPushPreference(
  userId: string,
  enabled: boolean
): Promise<{ status: 'granted' | 'denied' | 'unsupported' | 'disabled'; installationId: string }> {
  const installationId = getOrCreateInstallationId(userId);
  const path = `deviceTokens/${installationId}`;

  let permission: 'granted' | 'denied' | 'unsupported' | 'disabled' = enabled ? 'granted' : 'disabled';

  if (enabled) {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      permission = 'unsupported';
    } else if (Notification.permission === 'granted') {
      permission = 'granted';
    } else if (Notification.permission === 'denied') {
      permission = 'denied';
    } else {
      const result = await Notification.requestPermission();
      permission = result === 'granted' ? 'granted' : 'denied';
    }
  }

  try {
    const isActuallyEnabled = enabled && permission === 'granted';
    const payload: Omit<DeviceToken, 'updatedAt'> & { updatedAt: ReturnType<typeof serverTimestamp> } = {
      userId,
      installationId,
      platform: navigator.userAgent.includes('Mobile') ? 'web_mobile' : 'web_desktop',
      token: isActuallyEnabled ? `browser_webpush_${installationId}` : null,
      enabled: isActuallyEnabled,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'deviceTokens', installationId), payload);
    return { status: permission, installationId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getDevicePushStatus(userId: string): Promise<DeviceToken | null> {
  if (!auth.currentUser || auth.currentUser.uid !== userId || !auth.currentUser.emailVerified) {
    return null;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const installationId = getOrCreateInstallationId(userId);
  const path = `deviceTokens/${installationId}`;
  try {
    const snap = await getDoc(doc(db, 'deviceTokens', installationId));
    if (!snap.exists()) return null;
    const data = snap.data() as DeviceToken;
    return data.userId === userId ? data : null;
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    const message = error instanceof Error ? error.message : String(error);
    // Ignorer proprement les erreurs transitoires hors ligne ou post-déconnexion
    if (
      !auth.currentUser ||
      code === 'unavailable' ||
      message.toLowerCase().includes('client is offline')
    ) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function toSafeFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function isOfflineOrUnauthenticatedError(error: unknown): boolean {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return true;
  return isFirestoreOfflineOrUnavailable(error);
}

async function fetchDeliverySnapsChunked(
  refs: Array<ReturnType<typeof doc>>,
  chunkSize = 10
) {
  const results = [];
  for (let i = 0; i < refs.length; i += chunkSize) {
    const chunk = refs.slice(i, i + chunkSize);
    const snaps = await Promise.all(chunk.map((ref) => getDocFromServer(ref)));
    results.push(...snaps);
  }
  return results;
}

async function ensureAuthAndNetworkReady(isManual: boolean): Promise<boolean> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return false;
  }
  if (!isManual && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await auth.currentUser.getIdToken(false);
    return true;
  } catch (error) {
    if (!isManual && isOfflineOrUnauthenticatedError(error)) {
      return false;
    }
    throw error;
  }
}

async function commitSingleReminderDelivery(params: {
  deliveryId: string;
  deliveryPayload: Record<string, unknown>;
  notificationPayload: Record<string, unknown>;
  isManual: boolean;
}): Promise<{ sent: boolean; skippedDuplicate: boolean }> {
  const { deliveryId, deliveryPayload, notificationPayload, isManual } = params;
  const deliveryRef = doc(db, 'reminderDeliveries', deliveryId);
  const notifRef = doc(collection(db, 'notifications'));

  try {
    const serverSnap = await getDocFromServer(deliveryRef);
    if (serverSnap.exists()) {
      return { sent: false, skippedDuplicate: true };
    }
  } catch (error) {
    if (!isManual && isOfflineOrUnauthenticatedError(error)) {
      return { sent: false, skippedDuplicate: false };
    }
    handleFirestoreError(error, OperationType.GET, `reminderDeliveries/${deliveryId}`);
  }

  try {
    const batch = writeBatch(db);
    batch.set(deliveryRef, deliveryPayload);
    batch.set(notifRef, notificationPayload);
    await batch.commit();
    return { sent: true, skippedDuplicate: false };
  } catch (error) {
    if (!isManual && isOfflineOrUnauthenticatedError(error)) {
      return { sent: false, skippedDuplicate: false };
    }

    const code = (error as { code?: string })?.code || '';
    if (!isManual && (code === 'already-exists' || code === 'permission-denied' || code === 'aborted')) {
      try {
        const probe = await getDocFromServer(deliveryRef);
        if (probe.exists()) {
          return { sent: false, skippedDuplicate: true };
        }
      } catch {
        // Continuer vers handleFirestoreError si la preuve n'existe pas côté serveur
      }
    }

    handleFirestoreError(error, OperationType.WRITE, 'reminderDeliveries');
  }
}

/**
 * Exécution idempotente côté administrateur d'un cycle de rappel quotidien (20h00 Africa/Douala)
 * respectant strictement la collection reminderDeliveries (aucun doublon par utilisateur, tâche et date locale).
 */
export async function runManualDailyReminders(
  tasks: Task[],
  usersById: Map<string, { firstName: string; accountStatus: string }>
): Promise<{ sentUsers: number; skippedDuplicates: number; reminderTasksCount: number }> {
  if (!(await ensureAuthAndNetworkReady(true))) {
    return { sentUsers: 0, skippedDuplicates: 0, reminderTasksCount: 0 };
  }

  const todayISO = getTodayDoualaISO();
  const activeByUser = new Map<string, Task[]>();

  for (const task of tasks) {
    if (task.deletedAt || task.status === 'completed' || task.status === 'cancelled') continue;
    const owner = usersById.get(task.ownerId);
    if (!owner || owner.accountStatus !== 'active') continue;

    const plannedDay = task.plannedDate?.slice(0, 10) || '';
    const dueDay = task.dueAt?.slice(0, 10) || '';
    const overdue = isTaskOverdue(task.dueAt, task.status, todayISO);
    const isDueOrPlannedTodayOrEarlier =
      (plannedDay !== '' && plannedDay <= todayISO) || (dueDay !== '' && dueDay <= todayISO);

    // Exclure les tâches exclusivement prévues pour une date future
    if (!overdue && !isDueOrPlannedTodayOrEarlier && task.status === 'todo') continue;

    const list = activeByUser.get(task.ownerId) || [];
    list.push(task);
    activeByUser.set(task.ownerId, list);
  }

  let sentUsers = 0;
  let skippedDuplicates = 0;
  let reminderTasksCount = 0;

  for (const [uid, userTasks] of activeByUser.entries()) {
    const safeUid = toSafeFirestoreId(uid, 'user');
    const candidateChunk = userTasks.slice(0, 150);
    const candidates = candidateChunk.map((task) => {
      const deliveryId = toSafeFirestoreId(`${safeUid}_${task.id}_${todayISO}`, 'rem');
      return {
        task,
        deliveryId,
        deliveryRef: doc(db, 'reminderDeliveries', deliveryId),
      };
    });

    const firstName = usersById.get(uid)?.firstName || 'Collaborateur';

    let snaps;
    try {
      snaps = await fetchDeliverySnapsChunked(candidates.map((c) => c.deliveryRef));
    } catch (error) {
      if (isOfflineOrUnauthenticatedError(error)) {
        continue;
      }
      handleFirestoreError(error, OperationType.GET, 'reminderDeliveries');
    }

    const freshCandidates = candidates.filter((_, idx) => !snaps[idx].exists());
    const existingCount = candidates.length - freshCandidates.length;
    skippedDuplicates += existingCount;

    if (freshCandidates.length === 0) continue;

    const freshTasks = freshCandidates.map((c) => c.task);
    const lines = freshTasks.slice(0, 6).map((t, idx) => {
      const tag = isTaskOverdue(t.dueAt, t.status, todayISO)
        ? 'en retard'
        : t.dueAt?.slice(0, 10) === todayISO
        ? 'échéance aujourd’hui'
        : t.status === 'blocked'
        ? 'bloquée'
        : 'en cours';
      return `${idx + 1}. ${t.title} — ${tag}`;
    });

    const message =
      `Bonsoir ${firstName} ! Voici le rappel de vos activités non terminées sur WELLBORNE FLOW :\n` +
      `${lines.join('\n')}\n` +
      `Veuillez actualiser votre progression et soumettre vos travaux lorsque ceux-ci sont terminés.`;

    const batch = writeBatch(db);
    for (const item of freshCandidates) {
      batch.set(item.deliveryRef, {
        userId: safeUid,
        taskId: toSafeFirestoreId(item.task.id, 'task'),
        localDate: todayISO,
        reminderType: 'manual_admin',
        sentAt: serverTimestamp(),
      });
    }

    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      recipientId: safeUid,
      type: 'daily_reminder',
      title: sanitizeText(`Rappel quotidien (${freshTasks.length} activité${freshTasks.length > 1 ? 's' : ''})`, 200),
      message: sanitizeText(message, 2000),
      entityType: 'task',
      entityId: toSafeFirestoreId(freshTasks[0].id, 'task'),
      readAt: null,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      sentUsers++;
      reminderTasksCount += freshTasks.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'reminderDeliveries');
    }
  }

  return { sentUsers, skippedDuplicates, reminderTasksCount };
}

/**
 * Affiche une notification système navigateur / PWA si la permission a été accordée.
 */
export async function showSystemBrowserNotification(
  title: string,
  body: string,
  tag?: string
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag,
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
        });
        return;
      }
    }
    new Notification(title, { body, tag });
  } catch {
    // Ignorer si le navigateur bloque la notification système en contexte restreint
  }
}

/**
 * Exécute la notification quotidienne de 21h00 (Africa/Douala) listant les tâches du jour
 * qui n'ont pas encore été soldées (`paymentStatus !== 'settled'`).
 * - Idempotence stricte vérifiée côté serveur via `reminderDeliveries/u21_{uid}_{taskId}_{date}`.
 * - Un administrateur notifie tous les administrateurs (bilan global) + chaque collaborateur concerné.
 * - Un collaborateur actif ayant la session ouverte après 21h00 enregistre sa propre notification si absente.
 */
export async function runUnsettledTasks21hNotificationCycle(params: {
  tasks: Task[];
  directoryUsers: UserPublic[];
  actorUid: string;
  isAdminActor: boolean;
  isManual?: boolean;
}): Promise<{ sentRecipients: number; notifiedTasksCount: number; skippedDuplicates: number }> {
  const { tasks, directoryUsers, actorUid, isAdminActor, isManual = false } = params;
  if (!(await ensureAuthAndNetworkReady(isManual))) {
    return { sentRecipients: 0, notifiedTasksCount: 0, skippedDuplicates: 0 };
  }

  const todayISO = getTodayDoualaISO();
  const { allUnsettledToday } = selectTodayUnsettledTasks(tasks, todayISO);

  if (allUnsettledToday.length === 0) {
    return { sentRecipients: 0, notifiedTasksCount: 0, skippedDuplicates: 0 };
  }

  const activeUsersById = new Map<string, UserPublic>();
  const adminUids: string[] = [];
  for (const u of directoryUsers) {
    if (u.accountStatus !== 'active') continue;
    activeUsersById.set(u.uid, u);
    if (u.role === 'admin') {
      adminUids.push(u.uid);
    }
  }

  // Préparer la map des destinataires -> liste de tâches du jour non soldées
  const tasksByRecipient = new Map<string, Task[]>();

  if (isAdminActor) {
    // 1. Chaque administrateur reçoit la vue consolidée de toutes les tâches du jour non soldées
    for (const adminUid of adminUids) {
      tasksByRecipient.set(adminUid, allUnsettledToday);
    }
    // 2. Chaque collaborateur reçoit la liste de ses propres tâches du jour non soldées
    for (const task of allUnsettledToday) {
      const owner = activeUsersById.get(task.ownerId);
      if (!owner || owner.role === 'admin') continue;
      const list = tasksByRecipient.get(task.ownerId) || [];
      list.push(task);
      tasksByRecipient.set(task.ownerId, list);
    }
  } else {
    // Collaborateur non-admin : ne peut écrire dans reminderDeliveries que pour lui-même
    const ownTasks = allUnsettledToday.filter((t) => t.ownerId === actorUid);
    if (ownTasks.length > 0) {
      tasksByRecipient.set(actorUid, ownTasks);
    }
  }

  let sentRecipients = 0;
  let notifiedTasksCount = 0;
  let skippedDuplicates = 0;
  const reminderType = isManual && isAdminActor ? 'manual_21h_unsettled' : 'daily_21h_unsettled';

  for (const [recipientUid, recipientTasks] of tasksByRecipient.entries()) {
    const safeRecipientUid = toSafeFirestoreId(recipientUid, 'user');
    const candidateChunk = recipientTasks.slice(0, 150);
    const candidates = candidateChunk.map((t) => {
      const deliveryId = toSafeFirestoreId(`u21_${safeRecipientUid}_${t.id}_${todayISO}`, 'u21');
      return {
        task: t,
        deliveryId,
        deliveryRef: doc(db, 'reminderDeliveries', deliveryId),
      };
    });

    let snaps;
    try {
      snaps = await fetchDeliverySnapsChunked(candidates.map((c) => c.deliveryRef));
    } catch (error) {
      if (!isManual && isOfflineOrUnauthenticatedError(error)) {
        continue;
      }
      handleFirestoreError(error, OperationType.GET, 'reminderDeliveries');
    }

    const freshCandidates = candidates.filter((_, idx) => !snaps[idx].exists());
    skippedDuplicates += candidates.length - freshCandidates.length;

    if (freshCandidates.length === 0) continue;

    const freshTasks = freshCandidates.map((c) => c.task);
    const unsettledArchived = freshTasks.filter((t) => t.paymentStatus === 'unsettled');
    const awaitingFinal = freshTasks.filter((t) => t.paymentStatus !== 'unsettled');
    const previewLines = freshTasks.slice(0, 6).map((t, idx) => {
      const tag =
        t.paymentStatus === 'unsettled'
          ? 'Non soldée (archivée)'
          : t.status === 'submitted'
          ? 'Validée 1/2 — attente 2ème validation'
          : 'En cours / non soldée';
      return `${idx + 1}. ${t.title} (${t.ownerName}) — ${tag}`;
    });

    const summaryParts: string[] = [];
    if (unsettledArchived.length > 0) {
      summaryParts.push(`${unsettledArchived.length} marquée(s) « Non soldé »`);
    }
    if (awaitingFinal.length > 0) {
      summaryParts.push(`${awaitingFinal.length} en attente de clôture/solde`);
    }

    const title = `Bilan 21h00 — ${freshTasks.length} tâche${freshTasks.length > 1 ? 's' : ''} non soldée${freshTasks.length > 1 ? 's' : ''} du jour`;
    const bodyText =
      `Bilan du ${todayISO} (21h00 Africa/Douala) — ${summaryParts.join(' · ')} :\n` +
      `${previewLines.join('\n')}` +
      (freshTasks.length > 6 ? `\n… et ${freshTasks.length - 6} autre(s) tâche(s).` : '');

    const batch = writeBatch(db);
    for (const item of freshCandidates) {
      batch.set(item.deliveryRef, {
        userId: safeRecipientUid,
        taskId: toSafeFirestoreId(item.task.id, 'task'),
        localDate: todayISO,
        reminderType,
        sentAt: serverTimestamp(),
      });
    }

    batch.set(doc(collection(db, 'notifications')), {
      recipientId: safeRecipientUid,
      type: 'unsettled_tasks_21h',
      title: sanitizeText(title, 200),
      message: sanitizeText(bodyText, 2000),
      entityType: 'task',
      entityId: toSafeFirestoreId(freshTasks[0].id, 'task'),
      readAt: null,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      sentRecipients += 1;
      notifiedTasksCount += freshTasks.length;

      if (recipientUid === actorUid) {
        await showSystemBrowserNotification(
          title,
          `${freshTasks.length} tâche(s) de la journée non soldée(s). Ouvrez WELLBORNE FLOW pour consulter la liste.`,
          `u21_${todayISO}`
        );
      }
    } catch (error) {
      if (!isManual && isOfflineOrUnauthenticatedError(error)) {
        continue;
      }

      const code = (error as { code?: string })?.code || '';
      if (!isManual && (code === 'already-exists' || code === 'permission-denied' || code === 'aborted')) {
        try {
          const probe = await getDocFromServer(candidates[0].deliveryRef);
          if (probe.exists()) {
            skippedDuplicates += candidates.length;
            continue;
          }
        } catch {
          // Laisser handleFirestoreError remonter si le problème est authentique
        }
      }

      handleFirestoreError(error, OperationType.WRITE, 'reminderDeliveries');
    }
  }

  return { sentRecipients, notifiedTasksCount, skippedDuplicates };
}

/**
 * Joue une courte tonalité discrète inspirée des notifications de messagerie instantanée.
 */
export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playTone(587.33, 0, 0.14); // Ré 5
    playTone(880.0, 0.11, 0.22); // La 5

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 600);
  } catch {
    // Audio non disponible ou bloqué par la politique du navigateur
  }
}

/**
 * Rappel quotidien de 15h30 (Africa/Douala) invitant chaque collaborateur à renseigner
 * son bilan journalier concret des travaux (« Ce que j'ai fait aujourd'hui »).
 * - Idempotence stricte vérifiée côté serveur via `reminderDeliveries/d1530_{uid}_{todayISO}`.
 */
export async function runDailyCheckin15h30NotificationCycle(params: {
  directoryUsers: UserPublic[];
  submittedUserIdsToday: Set<string>;
  actorUid: string;
  isAdminActor: boolean;
  isManual?: boolean;
}): Promise<{ sentRecipients: number; skippedDuplicates: number; alreadySubmittedCount: number }> {
  const { directoryUsers, submittedUserIdsToday, actorUid, isAdminActor, isManual = false } = params;
  if (!(await ensureAuthAndNetworkReady(isManual))) {
    return { sentRecipients: 0, skippedDuplicates: 0, alreadySubmittedCount: 0 };
  }

  const todayISO = getTodayDoualaISO();

  const targets: UserPublic[] = isAdminActor
    ? directoryUsers.filter((u) => u.accountStatus === 'active')
    : directoryUsers.filter((u) => u.uid === actorUid && u.accountStatus === 'active');

  if (targets.length === 0 && !isAdminActor) {
    // Repli si l'annuaire n'a pas encore chargé le profil courant
    targets.push({
      uid: actorUid,
      firstName: 'Collaborateur',
      lastName: '',
      role: 'employee',
      accountStatus: 'active',
      workspaceVisibility: 'company',
      updatedAt: null as unknown as UserPublic['updatedAt'],
    });
  }

  let sentRecipients = 0;
  let skippedDuplicates = 0;
  let alreadySubmittedCount = 0;
  const reminderType = isManual && isAdminActor ? 'manual_15h30_checkin' : 'daily_15h30_checkin';

  for (const user of targets) {
    if (!isManual && submittedUserIdsToday.has(user.uid)) {
      alreadySubmittedCount += 1;
      continue;
    }

    const safeUid = toSafeFirestoreId(user.uid, 'user');
    const uniqueSuffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
        : String(Date.now());
    const baseId = isManual
      ? `d1530m_${safeUid}_${todayISO}_${uniqueSuffix}`
      : `d1530_${safeUid}_${todayISO}`;
    const deliveryId = toSafeFirestoreId(baseId, 'd1530');

    const title = `Bilan journalier 15h30 — Renseignez vos travaux du jour`;
    const body =
      `Bonjour ${user.firstName || 'Collaborateur'}, il est 15h30 ! ` +
      `Prenez un instant pour enregistrer votre bilan journalier sur WELLBORNE FLOW : ` +
      `indiquez concrètement ce que vous avez accompli aujourd’hui, les clients concernés et vos prochains points.`;

    const res = await commitSingleReminderDelivery({
      deliveryId,
      isManual,
      deliveryPayload: {
        userId: safeUid,
        taskId: `checkin_${todayISO}`,
        localDate: todayISO,
        reminderType,
        sentAt: serverTimestamp(),
      },
      notificationPayload: {
        recipientId: safeUid,
        type: 'daily_checkin_15h30',
        title: sanitizeText(title, 200),
        message: sanitizeText(body, 2000),
        entityType: 'daily_report',
        entityId: toSafeFirestoreId(`${safeUid}_${todayISO}`, 'dr'),
        readAt: null,
        createdAt: serverTimestamp(),
      },
    });

    if (res.skippedDuplicate) {
      skippedDuplicates += 1;
    } else if (res.sent) {
      sentRecipients += 1;
      if (user.uid === actorUid) {
        await showSystemBrowserNotification(title, body, `d1530_${todayISO}`);
      }
    }
  }

  return { sentRecipients, skippedDuplicates, alreadySubmittedCount };
}

/**
 * Compte les tâches actives d'un collaborateur déjà planifiées ou dues pour une date donnée (ex: demain).
 */
export function countUserTasksPlannedForDate(
  tasks: Task[],
  userId: string,
  targetDateISO: string
): number {
  const day = targetDateISO.slice(0, 10);
  if (!day) return 0;
  return tasks.filter((t) => {
    if (t.deletedAt || t.status === 'cancelled') return false;
    if (t.ownerId !== userId) return false;
    const plannedDay = t.plannedDate?.slice(0, 10) || '';
    const startDay = t.startAt?.slice(0, 10) || '';
    const dueDay = t.dueAt?.slice(0, 10) || '';
    return plannedDay === day || startDay === day || dueDay === day;
  }).length;
}

/**
 * Rappel quotidien de 20h00 (Africa/Douala) invitant chaque collaborateur actif
 * à noter et planifier ses tâches à faire le lendemain.
 * - Idempotence stricte vérifiée côté serveur via `reminderDeliveries/p20_{uid}_{todayISO}`.
 */
export async function runTomorrowPlanning20hNotificationCycle(params: {
  tasks: Task[];
  directoryUsers: UserPublic[];
  actorUid: string;
  isAdminActor: boolean;
  isManual?: boolean;
}): Promise<{ sentRecipients: number; skippedDuplicates: number; alreadyPlannedUsers: number }> {
  const { tasks, directoryUsers, actorUid, isAdminActor, isManual = false } = params;
  if (!(await ensureAuthAndNetworkReady(isManual))) {
    return { sentRecipients: 0, skippedDuplicates: 0, alreadyPlannedUsers: 0 };
  }

  const todayISO = getTodayDoualaISO();
  const tomorrowISO = addDaysISO(todayISO, 1);

  const targets: UserPublic[] = isAdminActor
    ? directoryUsers.filter((u) => u.accountStatus === 'active')
    : directoryUsers.filter((u) => u.uid === actorUid && u.accountStatus === 'active');

  if (targets.length === 0 && !isAdminActor) {
    targets.push({
      uid: actorUid,
      firstName: 'Collaborateur',
      lastName: '',
      role: 'employee',
      accountStatus: 'active',
      workspaceVisibility: 'company',
      updatedAt: null as unknown as UserPublic['updatedAt'],
    });
  }

  let sentRecipients = 0;
  let skippedDuplicates = 0;
  let alreadyPlannedUsers = 0;
  const reminderType = isManual && isAdminActor ? 'manual_20h_tomorrow_plan' : 'daily_20h_tomorrow_plan';

  for (const user of targets) {
    const tomorrowCount = countUserTasksPlannedForDate(tasks, user.uid, tomorrowISO);
    if (tomorrowCount > 0) {
      alreadyPlannedUsers += 1;
    }

    const safeUid = toSafeFirestoreId(user.uid, 'user');
    const uniqueSuffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
        : String(Date.now());
    const baseId = isManual
      ? `p20m_${safeUid}_${todayISO}_${uniqueSuffix}`
      : `p20_${safeUid}_${todayISO}`;
    const deliveryId = toSafeFirestoreId(baseId, 'p20');

    const firstName = user.firstName || 'Collaborateur';
    const title = `Planification 20h00 — Notez vos tâches de demain (${tomorrowISO})`;
    const body =
      tomorrowCount === 0
        ? `Bonsoir ${firstName}, il est 20h00 ! Prenez un moment pour noter vos tâches à faire demain (${tomorrowISO}) dans WELLBORNE FLOW afin de bien préparer votre journée.`
        : `Bonsoir ${firstName}, il est 20h00 ! Vous avez déjà ${tomorrowCount} tâche${tomorrowCount > 1 ? 's' : ''} planifiée${tomorrowCount > 1 ? 's' : ''} pour demain (${tomorrowISO}). Pensez à noter ou compléter les autres actions prévues.`;

    const res = await commitSingleReminderDelivery({
      deliveryId,
      isManual,
      deliveryPayload: {
        userId: safeUid,
        taskId: `tomorrow_plan_${tomorrowISO}`,
        localDate: todayISO,
        reminderType,
        sentAt: serverTimestamp(),
      },
      notificationPayload: {
        recipientId: safeUid,
        type: 'daily_tomorrow_plan_20h',
        title: sanitizeText(title, 200),
        message: sanitizeText(body, 2000),
        entityType: 'task',
        entityId: tomorrowISO,
        readAt: null,
        createdAt: serverTimestamp(),
      },
    });

    if (res.skippedDuplicate) {
      skippedDuplicates += 1;
    } else if (res.sent) {
      sentRecipients += 1;
      if (user.uid === actorUid) {
        await showSystemBrowserNotification(title, body, `p20_${todayISO}`);
      }
    }
  }

  return { sentRecipients, skippedDuplicates, alreadyPlannedUsers };
}
