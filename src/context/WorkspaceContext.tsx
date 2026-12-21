import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { subscribeAuditLogs } from '../services/audit/auditService';
import { subscribeTeamDirectory } from '../services/auth/authService';
import { subscribeChatMessages } from '../services/chat/chatService';
import { subscribeClients } from '../services/clients/clientService';
import {
  subscribeEmployeeMissions,
  subscribeManagedAssignments,
  subscribeManagedMissions,
  subscribeMyAssignments,
} from '../services/missions/missionService';
import {
  playNotificationChime,
  runDailyCheckin15h30NotificationCycle,
  runTomorrowPlanning20hNotificationCycle,
  runUnsettledTasks21hNotificationCycle,
  subscribeUserNotifications,
} from '../services/notifications/notificationService';
import {
  subscribeCompanyDailyWorkReports,
  subscribeMyDailyWorkReports,
} from '../services/reports/dailyWorkReportService';
import { subscribeSavedReports } from '../services/reports/reportService';
import { subscribeTaskLabels } from '../services/tasks/labelService';
import { subscribeMyTasks, subscribePublishedTasks } from '../services/tasks/taskService';
import type {
  ActivityReport,
  AppNotification,
  AuditLog,
  ClientRecord,
  DailyWorkReport,
  Mission,
  MissionAssignment,
  NotificationType,
  Task,
  TaskLabel,
  UserPublic,
} from '../types';
import { getCurrentTimeDouala, getTodayDoualaISO, isAfterOrEqualLocalTime } from '../utils/dateUtils';
import { isFirestoreOfflineOrUnavailable } from '../services/firebase/config';
import { useAuth } from './AuthContext';

export interface LiveScreenPopup {
  id: string;
  kind: 'notification' | 'chat';
  notificationId?: string;
  notificationType?: NotificationType;
  entityType?: AppNotification['entityType'];
  entityId?: string;
  title: string;
  message: string;
  timeLabel: string;
  targetRoute?: string;
}

interface WorkspaceContextValue {
  myTasks: Task[];
  publishedTasks: Task[];
  taskLabels: TaskLabel[];
  taskLabelMap: Map<string, TaskLabel>;
  clients: ClientRecord[];
  clientMap: Map<string, ClientRecord>;
  teamDirectory: UserPublic[];
  myAssignments: MissionAssignment[];
  managedAssignments: MissionAssignment[];
  managedMissions: Mission[];
  employeeMissions: Mission[];
  notifications: AppNotification[];
  unreadCount: number;
  myDailyWorkReports: DailyWorkReport[];
  companyDailyWorkReports: DailyWorkReport[];
  auditLogs: AuditLog[];
  savedReports: ActivityReport[];
  dataReady: boolean;
  syncError: string | null;
  retrySync: () => Promise<void>;
  globalSearchQuery: string;
  setGlobalSearchQuery: (query: string) => void;
  livePopups: LiveScreenPopup[];
  dismissLivePopup: (id: string) => void;
  soundEnabled: boolean;
  toggleSoundEnabled: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);
const SOUND_PREF_KEY = 'wellborne_notif_sound_enabled';

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'permission-denied') return true;
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && message.toLowerCase().includes('permission');
}

function formatPopupClock(): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Africa/Douala',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toTimeString().slice(0, 5);
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const {
    firebaseUser,
    emailVerified,
    tokenReady,
    profile,
    isBootstrapAdmin,
    orgSettings,
    refreshAuthUser,
  } = useAuth();

  const [myTasks, setMyTasks] = useState<Task[]>([]);
  const [publishedTasks, setPublishedTasks] = useState<Task[]>([]);
  const [taskLabels, setTaskLabels] = useState<TaskLabel[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [teamDirectory, setTeamDirectory] = useState<UserPublic[]>([]);
  const [myAssignments, setMyAssignments] = useState<MissionAssignment[]>([]);
  const [managedAssignments, setManagedAssignments] = useState<MissionAssignment[]>([]);
  const [managedMissions, setManagedMissions] = useState<Mission[]>([]);
  const [employeeMissions, setEmployeeMissions] = useState<Mission[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [myDailyWorkReports, setMyDailyWorkReports] = useState<DailyWorkReport[]>([]);
  const [companyDailyWorkReports, setCompanyDailyWorkReports] = useState<DailyWorkReport[]>([]);
  const [dailyReportsLoaded, setDailyReportsLoaded] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [savedReports, setSavedReports] = useState<ActivityReport[]>([]);
  const [dataReady, setDataReady] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncEpoch, setSyncEpoch] = useState(0);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');

  const [livePopups, setLivePopups] = useState<LiveScreenPopup[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem(SOUND_PREF_KEY) !== 'false';
  });

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const tokenRecoveryAttemptedRef = useRef(false);
  const notifsInitializedRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const chatInitializedRef = useRef(false);
  const seenChatIdsRef = useRef<Set<string>>(new Set());

  const isAuthorizedActive = Boolean(
    firebaseUser &&
      emailVerified &&
      tokenReady &&
      profile &&
      profile.accountStatus === 'active'
  );

  const isManagerOrAdmin = Boolean(
    profile && (profile.role === 'manager' || profile.role === 'admin')
  );

  const toggleSoundEnabled = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem(SOUND_PREF_KEY, next ? 'true' : 'false');
      }
      return next;
    });
  }, []);

  const dismissLivePopup = useCallback((id: string) => {
    setLivePopups((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const pushLivePopup = useCallback((popup: LiveScreenPopup) => {
    setLivePopups((prev) => {
      if (prev.some((p) => p.id === popup.id)) return prev;
      return [popup, ...prev].slice(0, 4);
    });
    if (soundEnabledRef.current) {
      playNotificationChime();
    }
  }, []);

  useEffect(() => {
    tokenRecoveryAttemptedRef.current = false;
    notifsInitializedRef.current = false;
    seenNotifIdsRef.current = new Set();
    chatInitializedRef.current = false;
    seenChatIdsRef.current = new Set();
    setLivePopups([]);
  }, [profile?.uid]);

  const retrySync = useCallback(async () => {
    setSyncError(null);
    setDataReady(false);
    tokenRecoveryAttemptedRef.current = false;
    try {
      await refreshAuthUser();
    } catch {
      // Poursuivre la reconnexion même si le refresh échoue
    }
    setSyncEpoch((n) => n + 1);
  }, [refreshAuthUser]);

  useEffect(() => {
    if (!isAuthorizedActive || !profile) {
      setMyTasks([]);
      setPublishedTasks([]);
      setTaskLabels([]);
      setClients([]);
      setTeamDirectory([]);
      setMyAssignments([]);
      setManagedAssignments([]);
      setManagedMissions([]);
      setEmployeeMissions([]);
      setNotifications([]);
      setMyDailyWorkReports([]);
      setCompanyDailyWorkReports([]);
      setDailyReportsLoaded(false);
      setAuditLogs([]);
      setSavedReports([]);
      setGlobalSearchQuery('');
      setSyncError(null);
      setDataReady(false);
      return;
    }

    const uid = profile.uid;
    let active = true;
    const unsubs: Array<() => void> = [];

    const markReady = () => {
      if (active) setDataReady(true);
    };

    const handleListenerError = (source: string) => (error: unknown) => {
      if (!active) return;

      if (isPermissionDeniedError(error) && firebaseUser && !tokenRecoveryAttemptedRef.current) {
        tokenRecoveryAttemptedRef.current = true;
        firebaseUser
          .getIdToken(true)
          .then(() => {
            if (active) {
              setSyncEpoch((n) => n + 1);
            }
          })
          .catch(() => {
            if (active) {
              setSyncError(
                'La synchronisation Firestore a rencontré une erreur d’autorisation. Cliquez sur « Réessayer » ou reconnectez-vous.'
              );
              setDataReady(true);
            }
          });
        return;
      }

      if (isFirestoreOfflineOrUnavailable(error)) {
        setDataReady(true);
        return;
      }

      if (source === 'myTasks') {
        setSyncError(
          'Certaines données n’ont pas pu être synchronisées avec Firestore. Vérifiez votre connexion ou cliquez sur « Réessayer ».'
        );
      }
      setDataReady(true);
    };

    const handleOnlineReconnect = () => {
      if (active) {
        setSyncError(null);
      }
    };
    window.addEventListener('online', handleOnlineReconnect);

    const readyTimeout = window.setTimeout(() => {
      if (active) setDataReady(true);
    }, 4000);

    unsubs.push(
      subscribeMyTasks(
        uid,
        (items) => {
          if (!active) return;
          setMyTasks(items);
          setSyncError(null);
          markReady();
        },
        handleListenerError('myTasks')
      )
    );
    unsubs.push(
      subscribePublishedTasks(
        (items) => {
          if (!active) return;
          setPublishedTasks(items);
          markReady();
        },
        handleListenerError('publishedTasks')
      )
    );
    unsubs.push(
      subscribeTaskLabels(
        (items) => {
          if (active) setTaskLabels(items);
        },
        handleListenerError('taskLabels')
      )
    );
    unsubs.push(
      subscribeClients(
        (items) => {
          if (active) setClients(items);
        },
        handleListenerError('clients')
      )
    );
    unsubs.push(
      subscribeTeamDirectory(
        (items) => {
          if (active) setTeamDirectory(items);
        },
        handleListenerError('teamDirectory')
      )
    );
    unsubs.push(
      subscribeMyAssignments(
        uid,
        (items) => {
          if (active) setMyAssignments(items);
        },
        handleListenerError('myAssignments')
      )
    );
    unsubs.push(
      subscribeEmployeeMissions(
        uid,
        (items) => {
          if (active) setEmployeeMissions(items);
        },
        handleListenerError('employeeMissions')
      )
    );
    unsubs.push(
      subscribeUserNotifications(
        uid,
        (items) => {
          if (!active) return;
          setNotifications(items);

          if (!notifsInitializedRef.current) {
            items.forEach((n) => seenNotifIdsRef.current.add(n.id));
            notifsInitializedRef.current = true;
            return;
          }

          const freshUnread = items.filter(
            (n) => !n.readAt && !seenNotifIdsRef.current.has(n.id)
          );
          items.forEach((n) => seenNotifIdsRef.current.add(n.id));

          // Afficher à l'écran les notifications nouvellement reçues (style WhatsApp)
          freshUnread
            .slice(0, 3)
            .reverse()
            .forEach((n) => {
              pushLivePopup({
                id: `notif_${n.id}`,
                kind: 'notification',
                notificationId: n.id,
                notificationType: n.type,
                entityType: n.entityType,
                entityId: n.entityId,
                title: n.title,
                message: n.message,
                timeLabel: formatPopupClock(),
              });
            });
        },
        handleListenerError('notifications')
      )
    );
    // Surveiller le canal général pour afficher les nouveaux messages en direct façon WhatsApp
    unsubs.push(
      subscribeChatMessages(
        'general',
        uid,
        (messages) => {
          if (!active) return;
          if (!chatInitializedRef.current) {
            messages.forEach((m) => seenChatIdsRef.current.add(m.id));
            chatInitializedRef.current = true;
            return;
          }

          const freshMessages = messages.filter(
            (m) => m.senderId !== uid && !seenChatIdsRef.current.has(m.id)
          );
          messages.forEach((m) => seenChatIdsRef.current.add(m.id));

          if (
            typeof window !== 'undefined' &&
            window.location.pathname.startsWith('/messagerie')
          ) {
            return;
          }

          freshMessages.slice(-2).forEach((m) => {
            pushLivePopup({
              id: `chat_${m.id}`,
              kind: 'chat',
              title: `${m.senderName} — Canal général`,
              message: m.content || `${m.attachments.length} fichier(s) joint(s)`,
              timeLabel: formatPopupClock(),
              targetRoute: '/messagerie',
            });
          });
        },
        handleListenerError('generalChatPopups')
      )
    );
    unsubs.push(
      subscribeMyDailyWorkReports(
        uid,
        (items) => {
          if (!active) return;
          setMyDailyWorkReports(items);
          setDailyReportsLoaded(true);
        },
        handleListenerError('myDailyWorkReports')
      )
    );
    unsubs.push(
      subscribeAuditLogs(
        uid,
        isBootstrapAdmin,
        (items) => {
          if (active) setAuditLogs(items);
        },
        handleListenerError('auditLogs')
      )
    );
    unsubs.push(
      subscribeSavedReports(
        uid,
        isBootstrapAdmin,
        isManagerOrAdmin,
        (items) => {
          if (active) setSavedReports(items);
        },
        handleListenerError('savedReports')
      )
    );

    if (isManagerOrAdmin) {
      const isAdminActor = Boolean(profile.role === 'admin' || isBootstrapAdmin);
      unsubs.push(
        subscribeManagedAssignments(
          uid,
          isAdminActor,
          (items) => {
            if (active) setManagedAssignments(items);
          },
          handleListenerError('managedAssignments')
        )
      );
      unsubs.push(
        subscribeManagedMissions(
          uid,
          isAdminActor,
          (items) => {
            if (active) setManagedMissions(items);
          },
          handleListenerError('managedMissions')
        )
      );
      unsubs.push(
        subscribeCompanyDailyWorkReports(
          (items) => {
            if (active) setCompanyDailyWorkReports(items);
          },
          handleListenerError('companyDailyWorkReports')
        )
      );
    }

    return () => {
      active = false;
      window.clearTimeout(readyTimeout);
      window.removeEventListener('online', handleOnlineReconnect);
      unsubs.forEach((u) => u());
    };
  }, [
    isAuthorizedActive,
    firebaseUser,
    profile?.uid,
    profile?.role,
    isBootstrapAdmin,
    isManagerOrAdmin,
    syncEpoch,
    pushLivePopup,
  ]);

  // Déclencheur automatique du rappel quotidien de 15h30 (Africa/Douala)
  // pour inviter chaque collaborateur à renseigner son bilan concret des travaux
  const lastCheckinDayDoualaRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthorizedActive || !profile || !dataReady || !dailyReportsLoaded) return;

    const checkAndRun15h30Checkin = async () => {
      const isAdminActor = Boolean(profile.role === 'admin' || isBootstrapAdmin);
      if (isAdminActor && teamDirectory.length === 0) {
        return;
      }

      const todayISO = getTodayDoualaISO();
      const currentHHmm = getCurrentTimeDouala();
      const targetHHmm = orgSettings?.dailyCheckinTime || '15:30';

      if (!isAfterOrEqualLocalTime(currentHHmm, targetHHmm)) {
        return;
      }

      if (lastCheckinDayDoualaRef.current === todayISO) {
        return;
      }

      const reportsSource = isAdminActor ? companyDailyWorkReports : myDailyWorkReports;
      const submittedIds = new Set(
        reportsSource.filter((r) => r.localDate === todayISO).map((r) => r.userId)
      );

      lastCheckinDayDoualaRef.current = todayISO;
      try {
        await runDailyCheckin15h30NotificationCycle({
          directoryUsers: teamDirectory,
          submittedUserIdsToday: submittedIds,
          actorUid: profile.uid,
          isAdminActor,
          isManual: false,
        });
      } catch {
        // Idempotence protégée par reminderDeliveries
      }
    };

    void checkAndRun15h30Checkin();
    const interval = window.setInterval(() => void checkAndRun15h30Checkin(), 60000);
    return () => window.clearInterval(interval);
  }, [
    isAuthorizedActive,
    profile,
    dataReady,
    dailyReportsLoaded,
    orgSettings?.dailyCheckinTime,
    isBootstrapAdmin,
    teamDirectory,
    myDailyWorkReports,
    companyDailyWorkReports,
  ]);

  // Déclencheur automatique du rappel quotidien de 20h00 (Africa/Douala)
  // invitant chaque collaborateur à noter ses tâches à faire le lendemain
  const lastTomorrowPlanDayDoualaRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthorizedActive || !profile || !dataReady) return;

    const checkAndRun20hTomorrowPlan = async () => {
      const isAdminActor = Boolean(profile.role === 'admin' || isBootstrapAdmin);
      if (isAdminActor && teamDirectory.length === 0) {
        return;
      }

      const todayISO = getTodayDoualaISO();
      const currentHHmm = getCurrentTimeDouala();
      const targetHHmm = orgSettings?.reminderTime || '20:00';

      if (!isAfterOrEqualLocalTime(currentHHmm, targetHHmm)) {
        return;
      }

      if (lastTomorrowPlanDayDoualaRef.current === todayISO) {
        return;
      }

      const mergedMap = new Map(publishedTasks.map((t) => [t.id, t]));
      myTasks.forEach((t) => mergedMap.set(t.id, t));

      lastTomorrowPlanDayDoualaRef.current = todayISO;
      try {
        await runTomorrowPlanning20hNotificationCycle({
          tasks: Array.from(mergedMap.values()),
          directoryUsers: teamDirectory,
          actorUid: profile.uid,
          isAdminActor,
          isManual: false,
        });
      } catch {
        // Idempotence protégée par reminderDeliveries
      }
    };

    void checkAndRun20hTomorrowPlan();
    const interval = window.setInterval(() => void checkAndRun20hTomorrowPlan(), 60000);
    return () => window.clearInterval(interval);
  }, [
    isAuthorizedActive,
    profile,
    dataReady,
    orgSettings?.reminderTime,
    isBootstrapAdmin,
    publishedTasks,
    myTasks,
    teamDirectory,
  ]);

  // Déclencheur automatique de la notification quotidienne de 21h00 (Africa/Douala)
  // pour les tâches de la journée non soldées (paymentStatus !== 'settled')
  const lastNotifiedDayDoualaRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthorizedActive || !profile || !dataReady) return;

    const checkAndRunUnsettled21h = async () => {
      const isAdminActor = Boolean(profile.role === 'admin' || isBootstrapAdmin);
      if (isAdminActor && teamDirectory.length === 0) {
        return;
      }

      const todayISO = getTodayDoualaISO();
      const currentHHmm = getCurrentTimeDouala();
      const targetHHmm = orgSettings?.unsettledReminderTime || '21:00';

      if (!isAfterOrEqualLocalTime(currentHHmm, targetHHmm)) {
        return;
      }

      if (lastNotifiedDayDoualaRef.current === todayISO) {
        return;
      }

      const tasksToScan = isAdminActor
        ? publishedTasks.length > 0
          ? publishedTasks
          : myTasks
        : myTasks;

      if (tasksToScan.length === 0) return;

      lastNotifiedDayDoualaRef.current = todayISO;
      try {
        await runUnsettledTasks21hNotificationCycle({
          tasks: tasksToScan,
          directoryUsers: teamDirectory,
          actorUid: profile.uid,
          isAdminActor,
          isManual: false,
        });
      } catch {
        // En cas d'erreur transitoire, la collection reminderDeliveries protège l'idempotence
      }
    };

    void checkAndRunUnsettled21h();
    const interval = window.setInterval(() => void checkAndRunUnsettled21h(), 60000);
    return () => window.clearInterval(interval);
  }, [
    isAuthorizedActive,
    profile,
    dataReady,
    orgSettings?.unsettledReminderTime,
    isBootstrapAdmin,
    publishedTasks,
    myTasks,
    teamDirectory,
  ]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.readAt).length,
    [notifications]
  );

  const taskLabelMap = useMemo(
    () => new Map(taskLabels.map((l) => [l.id, l])),
    [taskLabels]
  );

  const clientMap = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients]
  );

  const value = useMemo(
    () => ({
      myTasks,
      publishedTasks,
      taskLabels,
      taskLabelMap,
      clients,
      clientMap,
      teamDirectory,
      myAssignments,
      managedAssignments,
      managedMissions,
      employeeMissions,
      notifications,
      unreadCount,
      myDailyWorkReports,
      companyDailyWorkReports,
      auditLogs,
      savedReports,
      dataReady,
      syncError,
      retrySync,
      globalSearchQuery,
      setGlobalSearchQuery,
      livePopups,
      dismissLivePopup,
      soundEnabled,
      toggleSoundEnabled,
    }),
    [
      myTasks,
      publishedTasks,
      taskLabels,
      taskLabelMap,
      clients,
      clientMap,
      teamDirectory,
      myAssignments,
      managedAssignments,
      managedMissions,
      employeeMissions,
      notifications,
      unreadCount,
      myDailyWorkReports,
      companyDailyWorkReports,
      auditLogs,
      savedReports,
      dataReady,
      syncError,
      retrySync,
      globalSearchQuery,
      livePopups,
      dismissLivePopup,
      soundEnabled,
      toggleSoundEnabled,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace doit être utilisé dans un WorkspaceProvider.');
  }
  return ctx;
}
