import { FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions/v2';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db } from '../index';

const DEFAULT_TIMEZONE = 'Africa/Douala';

function getLocalDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function addDaysToLocalKey(localKey: string, days: number): string {
  const [y, m, d] = localKey.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Rappel quotidien automatique à 20h00 (heure locale Africa/Douala).
 * - Identifie les tâches publiées, non supprimées et non terminées/annulées
 *   dont la date d'échéance (`dueAt` YYYY-MM-DD) est aujourd'hui ou dépassée.
 * - Garantit l'idempotence via `reminderDeliveries/{userId}_{taskId}_{localDate}`.
 * - Crée des notifications in-app conformes au schéma `notifications` et envoie
 *   des notifications Push FCM via `deviceTokens`.
 */
export const sendDailyEveningReminders = onSchedule(
  {
    schedule: '0 20 * * *',
    timeZone: DEFAULT_TIMEZONE,
    retryCount: 2,
  },
  async () => {
    const settingsSnap = await db.collection('organizationSettings').doc('global').get();
    const settings = settingsSnap.exists ? settingsSnap.data() : null;

    const timeZone =
      typeof settings?.timezone === 'string' && settings.timezone.length > 0
        ? settings.timezone
        : DEFAULT_TIMEZONE;
    const todayKey = getLocalDateKey(new Date(), timeZone);

    // 1. Tâches publiées (filtrage deletedAt / statut en mémoire pour compatibilité sans index additionnel)
    const tasksSnap = await db
      .collection('tasks')
      .where('publicationStatus', '==', 'published')
      .get();

    const pendingTasksByUser = new Map<
      string,
      Array<{ id: string; title: string; dueDay: string; isOverdue: boolean }>
    >();

    for (const docSnap of tasksSnap.docs) {
      const data = docSnap.data();
      if (data.deletedAt != null) continue;
      if (data.status === 'completed' || data.status === 'cancelled') continue;

      const dueDay = typeof data.dueAt === 'string' ? data.dueAt.slice(0, 10) : '';
      if (!dueDay || dueDay > todayKey) continue;

      const ownerId = String(data.ownerId || '');
      if (!ownerId) continue;

      const list = pendingTasksByUser.get(ownerId) ?? [];
      list.push({
        id: docSnap.id,
        title: String(data.title || 'Tâche sans titre'),
        dueDay,
        isOverdue: dueDay < todayKey,
      });
      pendingTasksByUser.set(ownerId, list);
    }

    let remindersCreated = 0;
    let pushSentCount = 0;
    const messaging = getMessaging();

    for (const [userId, userTasks] of pendingTasksByUser.entries()) {
      const userSnap = await db.collection('users').doc(userId).get();
      if (!userSnap.exists) continue;
      const userData = userSnap.data()!;
      if (userData.accountStatus !== 'active') continue;
      if (userData.notificationPreferences?.dailyReminder === false) continue;

      const notifiedTasks: typeof userTasks = [];

      for (const task of userTasks) {
        const deliveryId = `${userId}_${task.id}_${todayKey}`;
        const deliveryRef = db.collection('reminderDeliveries').doc(deliveryId);
        const existingDelivery = await deliveryRef.get();
        if (existingDelivery.exists) {
          continue; // Idempotence stricte
        }

        const notifRef = db.collection('notifications').doc();
        const title = task.isOverdue
          ? `Rappel 20h — Tâche en retard : ${task.title}`
          : `Rappel 20h — Échéance du jour : ${task.title}`;
        const message = task.isOverdue
          ? `La tâche « ${task.title} » (échéance ${task.dueDay}) n’est pas encore terminée.`
          : `La tâche « ${task.title} » prévue pour aujourd’hui (${todayKey}) reste à finaliser.`;

        const batch = db.batch();
        batch.set(deliveryRef, {
          userId,
          taskId: task.id,
          localDate: todayKey,
          reminderType: 'daily_20h',
          sentAt: FieldValue.serverTimestamp(),
        });
        batch.set(notifRef, {
          recipientId: userId,
          type: 'daily_reminder',
          title: title.slice(0, 200),
          message: message.slice(0, 2000),
          entityType: 'task',
          entityId: task.id,
          readAt: null,
          createdAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();

        remindersCreated += 1;
        notifiedTasks.push(task);
      }

      // Envoi Push Web FCM si activé et si des tokens actifs existent
      if (
        notifiedTasks.length > 0 &&
        userData.notificationPreferences?.webPush !== false
      ) {
        const tokensSnap = await db
          .collection('deviceTokens')
          .where('userId', '==', userId)
          .where('enabled', '==', true)
          .get();

        const tokens = tokensSnap.docs
          .map((d) => ({ ref: d.ref, token: String(d.data().token || '') }))
          .filter((item) => item.token.length > 10);

        if (tokens.length > 0) {
          const response = await messaging.sendEachForMulticast({
            tokens: tokens.map((t) => t.token),
            notification: {
              title: 'WELLBORNE FLOW — Rappel du soir (20h00)',
              body:
                notifiedTasks.length === 1
                  ? `1 tâche reste à finaliser : ${notifiedTasks[0].title}`
                  : `${notifiedTasks.length} tâches restent à finaliser aujourd’hui ou sont en retard.`,
            },
            data: {
              route: '/taches',
              localDate: todayKey,
            },
          });

          pushSentCount += response.successCount;

          const cleanupDeletes: Array<Promise<unknown>> = [];
          response.responses.forEach((res, idx) => {
            if (
              !res.success &&
              (res.error?.code === 'messaging/registration-token-not-registered' ||
                res.error?.code === 'messaging/invalid-registration-token')
            ) {
              cleanupDeletes.push(tokens[idx].ref.delete());
            }
          });
          await Promise.all(cleanupDeletes);
        }
      }
    }

    await db.collection('auditLogs').add({
      actorUid: 'system_scheduler',
      actorName: 'Planificateur Cloud (20h00)',
      action: 'daily_reminder_scheduled_run',
      entityType: 'reminder',
      entityId: `daily_${todayKey}`,
      timestamp: FieldValue.serverTimestamp(),
      metadata: {
        localDate: todayKey,
        timezone: timeZone,
        remindersCreated,
        pushSentCount,
      },
    });

    logger.info('Rappels quotidiens 20h00 exécutés', {
      todayKey,
      remindersCreated,
      pushSentCount,
    });
  }
);

/**
 * Notification quotidienne automatique à 21h00 (heure locale Africa/Douala).
 * - Identifie les tâches de la journée (`plannedDate`, `dueAt`, `createdAt`, `completedAt`, `secondValidatedAt`)
 *   dont `paymentStatus !== 'settled'` (qu'elles soient marquées « Non soldé » ou en attente de clôture).
 * - Envoie une notification consolidée aux administrateurs actifs + une notification dédiée par propriétaire.
 * - Garantit l'idempotence via `reminderDeliveries/u21_{userId}_{taskId}_{localDate}`.
 */
export const sendDailyUnsettled21hReminders = onSchedule(
  {
    schedule: '0 21 * * *',
    timeZone: DEFAULT_TIMEZONE,
    retryCount: 2,
  },
  async () => {
    const settingsSnap = await db.collection('organizationSettings').doc('global').get();
    const settings = settingsSnap.exists ? settingsSnap.data() : null;

    const timeZone =
      typeof settings?.timezone === 'string' && settings.timezone.length > 0
        ? settings.timezone
        : DEFAULT_TIMEZONE;
    const todayKey = getLocalDateKey(new Date(), timeZone);

    const tasksSnap = await db.collection('tasks').get();

    const toLocalDay = (ts: unknown): string | null => {
      if (!ts || typeof (ts as { toDate?: () => Date }).toDate !== 'function') return null;
      return getLocalDateKey((ts as { toDate: () => Date }).toDate(), timeZone);
    };

    interface UnsettledItem {
      id: string;
      title: string;
      ownerId: string;
      ownerName: string;
      status: string;
      paymentStatus: string | null;
    }

    const unsettledToday: UnsettledItem[] = [];
    for (const docSnap of tasksSnap.docs) {
      const data = docSnap.data();
      if (data.deletedAt != null || data.status === 'cancelled') continue;
      if (data.paymentStatus === 'settled') continue;

      const plannedDay = typeof data.plannedDate === 'string' ? data.plannedDate.slice(0, 10) : '';
      const dueDay = typeof data.dueAt === 'string' ? data.dueAt.slice(0, 10) : '';
      const createdDay = toLocalDay(data.createdAt);
      const completedDay = toLocalDay(data.completedAt);
      const secondDay = toLocalDay(data.secondValidatedAt);
      const firstDay = toLocalDay(data.firstValidatedAt);

      const belongsToToday =
        plannedDay === todayKey ||
        dueDay === todayKey ||
        createdDay === todayKey ||
        completedDay === todayKey ||
        secondDay === todayKey ||
        firstDay === todayKey;

      if (!belongsToToday) continue;

      unsettledToday.push({
        id: docSnap.id,
        title: String(data.title || 'Tâche sans titre'),
        ownerId: String(data.ownerId || ''),
        ownerName: String(data.ownerName || 'Collaborateur'),
        status: String(data.status || 'todo'),
        paymentStatus: typeof data.paymentStatus === 'string' ? data.paymentStatus : null,
      });
    }

    if (unsettledToday.length === 0) {
      logger.info('Aucune tâche non soldée à notifier à 21h00', { todayKey });
      return;
    }

    const usersSnap = await db.collection('users').where('accountStatus', '==', 'active').get();
    const activeAdmins: string[] = [];
    const activeUserIds = new Set<string>();
    const webPushDisabled = new Set<string>();

    for (const u of usersSnap.docs) {
      const uData = u.data();
      activeUserIds.add(u.id);
      if (uData.role === 'admin') {
        activeAdmins.push(u.id);
      }
      if (uData.notificationPreferences?.webPush === false) {
        webPushDisabled.add(u.id);
      }
    }

    const tasksByRecipient = new Map<string, UnsettledItem[]>();
    for (const adminUid of activeAdmins) {
      tasksByRecipient.set(adminUid, unsettledToday);
    }
    for (const item of unsettledToday) {
      if (!item.ownerId || !activeUserIds.has(item.ownerId)) continue;
      if (activeAdmins.includes(item.ownerId)) continue;
      const list = tasksByRecipient.get(item.ownerId) ?? [];
      list.push(item);
      tasksByRecipient.set(item.ownerId, list);
    }

    let notificationsCreated = 0;
    let pushSentCount = 0;
    const messaging = getMessaging();

    for (const [recipientUid, recipientTasks] of tasksByRecipient.entries()) {
      const freshTasks: UnsettledItem[] = [];
      for (const task of recipientTasks) {
        const deliveryId = `u21_${recipientUid}_${task.id}_${todayKey}`
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 128);
        const existing = await db.collection('reminderDeliveries').doc(deliveryId).get();
        if (!existing.exists) {
          freshTasks.push(task);
        }
      }

      if (freshTasks.length === 0) continue;

      const lines = freshTasks.slice(0, 6).map((t, idx) => {
        const label =
          t.paymentStatus === 'unsettled'
            ? 'Non soldée (archivée)'
            : t.status === 'submitted'
            ? 'Validée 1/2 — attente Admin'
            : 'En cours / non soldée';
        return `${idx + 1}. ${t.title} (${t.ownerName}) — ${label}`;
      });

      const title = `Bilan 21h00 — ${freshTasks.length} tâche${freshTasks.length > 1 ? 's' : ''} non soldée${freshTasks.length > 1 ? 's' : ''} du jour`;
      const message =
        `Bilan du ${todayKey} (21h00 Africa/Douala) — tâches de la journée non soldées :\n` +
        `${lines.join('\n')}` +
        (freshTasks.length > 6 ? `\n… et ${freshTasks.length - 6} autre(s).` : '');

      const batch = db.batch();
      for (const t of freshTasks.slice(0, 400)) {
        const deliveryId = `u21_${recipientUid}_${t.id}_${todayKey}`
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 128);
        batch.set(db.collection('reminderDeliveries').doc(deliveryId), {
          userId: recipientUid,
          taskId: t.id,
          localDate: todayKey,
          reminderType: 'daily_21h_unsettled',
          sentAt: FieldValue.serverTimestamp(),
        });
      }
      batch.set(db.collection('notifications').doc(), {
        recipientId: recipientUid,
        type: 'unsettled_tasks_21h',
        title: title.slice(0, 200),
        message: message.slice(0, 2000),
        entityType: 'task',
        entityId: freshTasks[0].id,
        readAt: null,
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      notificationsCreated += 1;

      if (!webPushDisabled.has(recipientUid)) {
        const tokensSnap = await db
          .collection('deviceTokens')
          .where('userId', '==', recipientUid)
          .where('enabled', '==', true)
          .get();
        const tokens = tokensSnap.docs
          .map((d) => String(d.data().token || ''))
          .filter((tok) => tok.length > 10 && !tok.startsWith('browser_webpush_'));
        if (tokens.length > 0) {
          const res = await messaging.sendEachForMulticast({
            tokens,
            notification: {
              title,
              body: `${freshTasks.length} tâche(s) non soldée(s) enregistrée(s) aujourd’hui (${todayKey}).`,
            },
            data: {
              route: activeAdmins.includes(recipientUid) ? '/validations' : '/mes-taches',
              localDate: todayKey,
            },
          });
          pushSentCount += res.successCount;
        }
      }
    }

    await db.collection('auditLogs').add({
      actorUid: 'system_scheduler',
      actorName: 'Planificateur Cloud (21h00 Non soldées)',
      action: 'daily_21h_unsettled_reminders_run',
      entityType: 'reminder',
      entityId: `u21_${todayKey}`,
      timestamp: FieldValue.serverTimestamp(),
      metadata: {
        localDate: todayKey,
        timezone: timeZone,
        unsettledCount: unsettledToday.length,
        notificationsCreated,
        pushSentCount,
      },
    });

    logger.info('Notifications 21h00 tâches non soldées exécutées', {
      todayKey,
      unsettledCount: unsettledToday.length,
      notificationsCreated,
      pushSentCount,
    });
  }
);

/**
 * Notification quotidienne automatique à 15h30 (heure locale Africa/Douala)
 * invitant chaque collaborateur actif à renseigner son bilan concret des travaux du jour.
 */
export const sendDailyCheckin15h30Reminders = onSchedule(
  {
    schedule: '30 15 * * *',
    timeZone: DEFAULT_TIMEZONE,
    retryCount: 2,
  },
  async () => {
    const settingsSnap = await db.collection('organizationSettings').doc('global').get();
    const settings = settingsSnap.exists ? settingsSnap.data() : null;
    const timeZone =
      typeof settings?.timezone === 'string' && settings.timezone.length > 0
        ? settings.timezone
        : DEFAULT_TIMEZONE;
    const todayKey = getLocalDateKey(new Date(), timeZone);

    const [usersSnap, reportsSnap] = await Promise.all([
      db.collection('users').where('accountStatus', '==', 'active').get(),
      db.collection('dailyWorkReports').where('localDate', '==', todayKey).get(),
    ]);

    const submittedUsers = new Set(
      reportsSnap.docs.map((d) => String(d.data().userId || ''))
    );

    let notificationsCreated = 0;
    let pushSentCount = 0;
    const messaging = getMessaging();

    for (const userDoc of usersSnap.docs) {
      const uid = userDoc.id;
      const userData = userDoc.data();
      if (submittedUsers.has(uid)) continue;
      if (userData.notificationPreferences?.dailyReminder === false) continue;

      const deliveryId = `d1530_${uid}_${todayKey}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      const deliveryRef = db.collection('reminderDeliveries').doc(deliveryId);
      const existingDelivery = await deliveryRef.get();
      if (existingDelivery.exists) continue;

      const firstName = String(userData.firstName || 'Collaborateur');
      const title = 'Bilan journalier 15h30 — Renseignez vos travaux du jour';
      const message =
        `Bonjour ${firstName}, il est 15h30 ! N’oubliez pas de saisir votre bilan journalier sur WELLBORNE FLOW ` +
        `pour consigner ce que vous avez concrètement accompli aujourd’hui.`;

      const batch = db.batch();
      batch.set(deliveryRef, {
        userId: uid,
        taskId: `checkin_${todayKey}`,
        localDate: todayKey,
        reminderType: 'daily_15h30_checkin',
        sentAt: FieldValue.serverTimestamp(),
      });
      batch.set(db.collection('notifications').doc(), {
        recipientId: uid,
        type: 'daily_checkin_15h30',
        title: title.slice(0, 200),
        message: message.slice(0, 2000),
        entityType: 'daily_report',
        entityId: `${uid}_${todayKey}`,
        readAt: null,
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      notificationsCreated += 1;

      if (userData.notificationPreferences?.webPush !== false) {
        const tokensSnap = await db
          .collection('deviceTokens')
          .where('userId', '==', uid)
          .where('enabled', '==', true)
          .get();
        const tokens = tokensSnap.docs
          .map((d) => String(d.data().token || ''))
          .filter((tok) => tok.length > 10 && !tok.startsWith('browser_webpush_'));
        if (tokens.length > 0) {
          const res = await messaging.sendEachForMulticast({
            tokens,
            notification: {
              title,
              body: message,
            },
            data: {
              route: '/bilan-journalier',
              localDate: todayKey,
            },
          });
          pushSentCount += res.successCount;
        }
      }
    }

    await db.collection('auditLogs').add({
      actorUid: 'system_scheduler',
      actorName: 'Planificateur Cloud (15h30 Bilan journalier)',
      action: 'daily_15h30_checkin_reminders_run',
      entityType: 'reminder',
      entityId: `d1530_${todayKey}`,
      timestamp: FieldValue.serverTimestamp(),
      metadata: {
        localDate: todayKey,
        timezone: timeZone,
        notificationsCreated,
        pushSentCount,
      },
    });

    logger.info('Rappels quotidiens 15h30 exécutés', {
      todayKey,
      notificationsCreated,
      pushSentCount,
    });
  }
);

/**
 * Notification quotidienne automatique à 20h00 (heure locale Africa/Douala)
 * rappelant à chaque collaborateur actif de noter ses tâches à faire le lendemain.
 */
export const sendDailyTomorrowPlan20hReminders = onSchedule(
  {
    schedule: '0 20 * * *',
    timeZone: DEFAULT_TIMEZONE,
    retryCount: 2,
  },
  async () => {
    const settingsSnap = await db.collection('organizationSettings').doc('global').get();
    const settings = settingsSnap.exists ? settingsSnap.data() : null;
    const timeZone =
      typeof settings?.timezone === 'string' && settings.timezone.length > 0
        ? settings.timezone
        : DEFAULT_TIMEZONE;
    const todayKey = getLocalDateKey(new Date(), timeZone);
    const tomorrowKey = addDaysToLocalKey(todayKey, 1);

    const [usersSnap, tasksSnap] = await Promise.all([
      db.collection('users').where('accountStatus', '==', 'active').get(),
      db.collection('tasks').get(),
    ]);

    const tomorrowCountByUser = new Map<string, number>();
    for (const tDoc of tasksSnap.docs) {
      const data = tDoc.data();
      if (data.deletedAt != null || data.status === 'cancelled') continue;
      const ownerId = String(data.ownerId || '');
      if (!ownerId) continue;
      const plannedDay = typeof data.plannedDate === 'string' ? data.plannedDate.slice(0, 10) : '';
      const startDay = typeof data.startAt === 'string' ? data.startAt.slice(0, 10) : '';
      const dueDay = typeof data.dueAt === 'string' ? data.dueAt.slice(0, 10) : '';
      if (plannedDay === tomorrowKey || startDay === tomorrowKey || dueDay === tomorrowKey) {
        tomorrowCountByUser.set(ownerId, (tomorrowCountByUser.get(ownerId) || 0) + 1);
      }
    }

    let notificationsCreated = 0;
    let pushSentCount = 0;
    const messaging = getMessaging();

    for (const userDoc of usersSnap.docs) {
      const uid = userDoc.id;
      const userData = userDoc.data();
      if (userData.notificationPreferences?.dailyReminder === false) continue;

      const deliveryId = `p20_${uid}_${todayKey}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      const deliveryRef = db.collection('reminderDeliveries').doc(deliveryId);
      const existingDelivery = await deliveryRef.get();
      if (existingDelivery.exists) continue;

      const firstName = String(userData.firstName || 'Collaborateur');
      const tomorrowCount = tomorrowCountByUser.get(uid) || 0;
      const title = `Planification 20h00 — Notez vos tâches de demain (${tomorrowKey})`;
      const message =
        tomorrowCount === 0
          ? `Bonsoir ${firstName}, il est 20h00 ! Prenez un moment pour noter vos tâches à faire demain (${tomorrowKey}) dans WELLBORNE FLOW afin de bien préparer votre journée.`
          : `Bonsoir ${firstName}, il est 20h00 ! Vous avez déjà ${tomorrowCount} tâche${tomorrowCount > 1 ? 's' : ''} planifiée${tomorrowCount > 1 ? 's' : ''} pour demain (${tomorrowKey}). Pensez à noter ou compléter les autres actions prévues.`;

      const batch = db.batch();
      batch.set(deliveryRef, {
        userId: uid,
        taskId: `tomorrow_plan_${tomorrowKey}`,
        localDate: todayKey,
        reminderType: 'daily_20h_tomorrow_plan',
        sentAt: FieldValue.serverTimestamp(),
      });
      batch.set(db.collection('notifications').doc(), {
        recipientId: uid,
        type: 'daily_tomorrow_plan_20h',
        title: title.slice(0, 200),
        message: message.slice(0, 2000),
        entityType: 'task',
        entityId: tomorrowKey,
        readAt: null,
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      notificationsCreated += 1;

      if (userData.notificationPreferences?.webPush !== false) {
        const tokensSnap = await db
          .collection('deviceTokens')
          .where('userId', '==', uid)
          .where('enabled', '==', true)
          .get();
        const tokens = tokensSnap.docs
          .map((d) => String(d.data().token || ''))
          .filter((tok) => tok.length > 10 && !tok.startsWith('browser_webpush_'));
        if (tokens.length > 0) {
          const res = await messaging.sendEachForMulticast({
            tokens,
            notification: {
              title,
              body: message,
            },
            data: {
              route: '/taches/nouvelle?date=demain',
              localDate: todayKey,
            },
          });
          pushSentCount += res.successCount;
        }
      }
    }

    await db.collection('auditLogs').add({
      actorUid: 'system_scheduler',
      actorName: 'Planificateur Cloud (20h00 Planification demain)',
      action: 'daily_20h_tomorrow_plan_reminders_run',
      entityType: 'reminder',
      entityId: `p20_${todayKey}`,
      timestamp: FieldValue.serverTimestamp(),
      metadata: {
        localDate: todayKey,
        tomorrowKey,
        timezone: timeZone,
        notificationsCreated,
        pushSentCount,
      },
    });

    logger.info('Rappels quotidiens 20h00 planification demain exécutés', {
      todayKey,
      tomorrowKey,
      notificationsCreated,
      pushSentCount,
    });
  }
);
