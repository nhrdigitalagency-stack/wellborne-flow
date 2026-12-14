import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { DailyWorkReport, DailyWorkTaskSummary, UserPrivate } from '../../types';
import { getTodayDoualaISO } from '../../utils/dateUtils';
import { sanitizeText } from '../../utils/taskUtils';
import { recordAuditLog } from '../audit/auditService';
import { db, handleFirestoreError, logFirestoreError, OperationType } from '../firebase/config';

export interface UpsertDailyWorkReportInput {
  localDate?: string;
  achievements: string;
  tasksWorked: DailyWorkTaskSummary[];
  clientNames: string[];
  blockers?: string;
  nextDayPlan?: string;
  hoursSpent?: number | null;
}

function normalizeDailyTasks(items: DailyWorkTaskSummary[]): DailyWorkTaskSummary[] {
  const seen = new Set<string>();
  const out: DailyWorkTaskSummary[] = [];
  for (const item of items) {
    const taskId = sanitizeText(item.taskId || '', 128);
    const title = sanitizeText(item.title || '', 200);
    if (!taskId || !title || seen.has(taskId)) continue;
    seen.add(taskId);
    out.push({
      taskId,
      taskCode: item.taskCode ? sanitizeText(item.taskCode, 40) : null,
      title,
      clientName: item.clientName ? sanitizeText(item.clientName, 120) : null,
    });
    if (out.length >= 20) break;
  }
  return out;
}

function normalizeClientNames(names: string[]): string[] {
  const unique = new Set<string>();
  for (const raw of names) {
    const clean = sanitizeText(raw || '', 120);
    if (clean) unique.add(clean);
    if (unique.size >= 15) break;
  }
  return Array.from(unique);
}

export async function upsertDailyWorkReport(
  actor: UserPrivate,
  input: UpsertDailyWorkReportInput
): Promise<string> {
  const localDate = (input.localDate || getTodayDoualaISO()).slice(0, 10);
  const reportId = `${actor.uid}_${localDate}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const reportRef = doc(db, 'dailyWorkReports', reportId);
  const path = `dailyWorkReports/${reportId}`;

  const cleanAchievements = sanitizeText(input.achievements, 4000);
  if (!cleanAchievements) {
    throw new Error('Veuillez décrire ce que vous avez concrètement réalisé durant la journée.');
  }

  const fullName = sanitizeText(`${actor.firstName} ${actor.lastName}`.trim(), 160) || 'Collaborateur';
  const normalizedTasks = normalizeDailyTasks(input.tasksWorked || []);
  const normalizedClients = normalizeClientNames([
    ...(input.clientNames || []),
    ...normalizedTasks.map((t) => t.clientName || '').filter(Boolean),
  ]);
  const cleanBlockers = sanitizeText(input.blockers || '', 2000);
  const cleanNextPlan = sanitizeText(input.nextDayPlan || '', 2000);
  const cleanHours =
    typeof input.hoursSpent === 'number' && Number.isFinite(input.hoursSpent)
      ? Math.min(24, Math.max(0, Math.round(input.hoursSpent * 10) / 10))
      : null;

  try {
    const existingSnap = await getDoc(reportRef);
    const now = serverTimestamp();

    if (existingSnap.exists()) {
      await updateDoc(reportRef, {
        userName: fullName,
        department: sanitizeText(actor.department || '', 120) || null,
        achievements: cleanAchievements,
        tasksWorked: normalizedTasks,
        clientNames: normalizedClients,
        blockers: cleanBlockers || null,
        nextDayPlan: cleanNextPlan || null,
        hoursSpent: cleanHours,
        updatedAt: now,
      });
    } else {
      await setDoc(reportRef, {
        userId: actor.uid,
        userName: fullName,
        department: sanitizeText(actor.department || '', 120) || null,
        localDate,
        achievements: cleanAchievements,
        tasksWorked: normalizedTasks,
        clientNames: normalizedClients,
        blockers: cleanBlockers || null,
        nextDayPlan: cleanNextPlan || null,
        hoursSpent: cleanHours,
        workspaceVisibility: 'company',
        createdAt: now,
        updatedAt: now,
      });
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorName: fullName,
      action: existingSnap.exists() ? 'daily_work_report_updated' : 'daily_work_report_submitted',
      entityType: 'daily_report',
      entityId: reportId,
      metadata: {
        localDate,
        tasksCount: normalizedTasks.length,
        clientsCount: normalizedClients.length,
      },
    });

    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeMyDailyWorkReports(
  uid: string,
  onData: (reports: DailyWorkReport[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'dailyWorkReports';
  const q = query(collection(db, path), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyWorkReport, 'id'>) }))
        .sort((a, b) => b.localDate.localeCompare(a.localDate));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

export function subscribeCompanyDailyWorkReports(
  onData: (reports: DailyWorkReport[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'dailyWorkReports';
  const q = query(collection(db, path), where('workspaceVisibility', '==', 'company'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyWorkReport, 'id'>) }))
        .sort(
          (a, b) =>
            b.localDate.localeCompare(a.localDate) ||
            (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0)
        );
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}
