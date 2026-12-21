import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardEdit,
  ExternalLink,
  MessageSquare,
  Target,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace, type LiveScreenPopup } from '../../context/WorkspaceContext';
import { markNotificationRead } from '../../services/notifications/notificationService';
import type { AppNotification, NotificationType } from '../../types';

export function resolveNotificationRoute(
  notif: Pick<AppNotification, 'type' | 'entityType' | 'entityId'>,
  role?: string | null
): string {
  if (notif.type === 'daily_checkin_15h30' || notif.entityType === 'daily_report') {
    return '/bilan-journalier';
  }
  if (notif.type === 'daily_tomorrow_plan_20h') {
    return '/taches/nouvelle?date=demain';
  }
  if (notif.type === 'unsettled_tasks_21h') {
    return role === 'admin' ? '/validations?tab=unsettled' : '/mes-taches?reglement=unsettled';
  }
  if (notif.type === 'task_first_validated' && role === 'admin') {
    return '/validations?tab=pending';
  }
  if (notif.entityType === 'message' || notif.entityId?.startsWith('dm_')) {
    return notif.entityId ? `/messagerie?channel=${encodeURIComponent(notif.entityId)}` : '/messagerie';
  }
  if (notif.entityType === 'task' && notif.entityId) {
    return `/taches/${notif.entityId}`;
  }
  if (notif.entityType === 'assignment') {
    return notif.type === 'work_submitted' || notif.type === 'task_first_validated'
      ? '/validations'
      : '/mes-missions';
  }
  if (notif.entityType === 'mission') {
    return role === 'employee' ? '/mes-missions' : '/toutes-les-missions';
  }
  if (notif.entityType === 'report') {
    return '/mes-rapports';
  }
  if (notif.entityType === 'account') {
    return '/profil';
  }
  return '/notifications';
}

export interface NotificationVisualStyle {
  badge: string;
  accentBg: string;
  ctaLabel: string;
  popupSurface: string;
  badgeTextColor: string;
  ctaBg: string;
  listBorderAccent: string;
  listUnreadBg: string;
  listBadgeClasses: string;
  listIconColor: string;
  Icon: React.ComponentType<{ className?: string }>;
}

export function getNotificationVisualStyle(
  notificationType?: NotificationType,
  kind: 'notification' | 'chat' = 'notification'
): NotificationVisualStyle {
  if (kind === 'chat') {
    return {
      badge: 'Messagerie',
      accentBg: 'bg-[#128C7E]',
      ctaLabel: 'Répondre',
      popupSurface: 'bg-[#0E2623] border-[#25D366]/55 border-l-4 border-l-[#25D366]',
      badgeTextColor: 'text-emerald-300',
      ctaBg: 'bg-[#16A36A] hover:bg-[#138758]',
      listBorderAccent: 'border-l-4 border-l-[#16A36A]',
      listUnreadBg: 'bg-emerald-50/75 dark:bg-emerald-950/35',
      listBadgeClasses: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
      listIconColor: 'text-[#16A36A] dark:text-emerald-400',
      Icon: MessageSquare,
    };
  }

  switch (notificationType) {
    case 'mission_assigned':
      return {
        badge: 'Mission affectée',
        accentBg: 'bg-[#2563EB]',
        ctaLabel: 'Voir la mission',
        popupSurface: 'bg-[#122645] border-[#3B82F6]/60 border-l-4 border-l-[#3B82F6]',
        badgeTextColor: 'text-sky-300',
        ctaBg: 'bg-[#2563EB] hover:bg-[#1D4ED8]',
        listBorderAccent: 'border-l-4 border-l-[#2563EB]',
        listUnreadBg: 'bg-blue-50/80 dark:bg-blue-950/40',
        listBadgeClasses: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
        listIconColor: 'text-[#2563EB] dark:text-blue-400',
        Icon: Target,
      };
    case 'task_assigned':
      return {
        badge: 'Tâche affectée',
        accentBg: 'bg-[#2563EB]',
        ctaLabel: 'Voir la tâche',
        popupSurface: 'bg-[#122645] border-[#3B82F6]/60 border-l-4 border-l-[#3B82F6]',
        badgeTextColor: 'text-sky-300',
        ctaBg: 'bg-[#2563EB] hover:bg-[#1D4ED8]',
        listBorderAccent: 'border-l-4 border-l-[#2563EB]',
        listUnreadBg: 'bg-blue-50/80 dark:bg-blue-950/40',
        listBadgeClasses: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
        listIconColor: 'text-[#2563EB] dark:text-blue-400',
        Icon: ClipboardEdit,
      };
    case 'mission_accepted':
    case 'task_accepted':
      return {
        badge: notificationType === 'task_accepted' ? 'Tâche acceptée' : 'Mission acceptée',
        accentBg: 'bg-[#16A36A]',
        ctaLabel: notificationType === 'task_accepted' ? 'Voir la tâche' : 'Suivre la mission',
        popupSurface: 'bg-[#0D2A20] border-[#16A36A]/65 border-l-4 border-l-[#16A36A]',
        badgeTextColor: 'text-emerald-300',
        ctaBg: 'bg-[#16A36A] hover:bg-[#128455]',
        listBorderAccent: 'border-l-4 border-l-[#16A36A]',
        listUnreadBg: 'bg-emerald-50/80 dark:bg-emerald-950/35',
        listBadgeClasses: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        listIconColor: 'text-[#16A36A] dark:text-emerald-400',
        Icon: CheckCircle2,
      };
    case 'mission_rejected':
    case 'task_rejected':
    case 'changes_requested':
      return {
        badge:
          notificationType === 'mission_rejected'
            ? 'Mission refusée'
            : notificationType === 'task_rejected'
            ? 'Tâche refusée'
            : 'Corrections demandées',
        accentBg: 'bg-[#DC4545]',
        ctaLabel: 'Examiner',
        popupSurface: 'bg-[#2B1218] border-[#DC4545]/65 border-l-4 border-l-[#DC4545]',
        badgeTextColor: 'text-rose-300',
        ctaBg: 'bg-[#DC4545] hover:bg-[#B93232]',
        listBorderAccent: 'border-l-4 border-l-[#DC4545]',
        listUnreadBg: 'bg-red-50/80 dark:bg-red-950/35',
        listBadgeClasses: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
        listIconColor: 'text-[#DC4545] dark:text-red-400',
        Icon: AlertTriangle,
      };
    case 'work_submitted':
    case 'task_first_validated':
      return {
        badge: notificationType === 'work_submitted' ? 'Travail soumis' : 'Validation 1/2',
        accentBg: 'bg-[#0D9488]',
        ctaLabel: 'Valider',
        popupSurface: 'bg-[#0D272A] border-[#14B8A6]/65 border-l-4 border-l-[#14B8A6]',
        badgeTextColor: 'text-teal-300',
        ctaBg: 'bg-[#0D9488] hover:bg-[#0F766E]',
        listBorderAccent: 'border-l-4 border-l-[#0D9488]',
        listUnreadBg: 'bg-teal-50/80 dark:bg-teal-950/35',
        listBadgeClasses: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
        listIconColor: 'text-[#0D9488] dark:text-teal-400',
        Icon: ClipboardCheck,
      };
    case 'work_approved':
    case 'task_final_validated':
    case 'account_activated':
    case 'task_settlement_updated':
      return {
        badge:
          notificationType === 'task_final_validated'
            ? 'Validation finale'
            : notificationType === 'work_approved'
            ? 'Travail approuvé'
            : notificationType === 'task_settlement_updated'
            ? 'Règlement mis à jour'
            : 'Compte activé',
        accentBg: 'bg-[#16A36A]',
        ctaLabel: 'Ouvrir',
        popupSurface: 'bg-[#0D2A20] border-[#16A36A]/65 border-l-4 border-l-[#16A36A]',
        badgeTextColor: 'text-emerald-300',
        ctaBg: 'bg-[#16A36A] hover:bg-[#128455]',
        listBorderAccent: 'border-l-4 border-l-[#16A36A]',
        listUnreadBg: 'bg-emerald-50/75 dark:bg-emerald-950/35',
        listBadgeClasses: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        listIconColor: 'text-[#16A36A] dark:text-emerald-400',
        Icon: CheckCircle2,
      };
    case 'daily_checkin_15h30':
      return {
        badge: 'Bilan 15h30',
        accentBg: 'bg-[#0284C7]',
        ctaLabel: 'Faire mon bilan',
        popupSurface: 'bg-[#0E2538] border-[#0EA5E9]/60 border-l-4 border-l-[#0EA5E9]',
        badgeTextColor: 'text-sky-300',
        ctaBg: 'bg-[#0284C7] hover:bg-[#0369A1]',
        listBorderAccent: 'border-l-4 border-l-[#0284C7]',
        listUnreadBg: 'bg-sky-50/80 dark:bg-sky-950/35',
        listBadgeClasses: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
        listIconColor: 'text-[#0284C7] dark:text-sky-400',
        Icon: ClipboardEdit,
      };
    case 'daily_tomorrow_plan_20h':
      return {
        badge: 'Planification 20h00',
        accentBg: 'bg-[#4F46E5]',
        ctaLabel: 'Planifier demain',
        popupSurface: 'bg-[#1A1D42] border-[#6366F1]/60 border-l-4 border-l-[#6366F1]',
        badgeTextColor: 'text-indigo-300',
        ctaBg: 'bg-[#4F46E5] hover:bg-[#4338CA]',
        listBorderAccent: 'border-l-4 border-l-[#4F46E5]',
        listUnreadBg: 'bg-indigo-50/80 dark:bg-indigo-950/35',
        listBadgeClasses: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
        listIconColor: 'text-[#4F46E5] dark:text-indigo-400',
        Icon: CalendarPlus,
      };
    case 'unsettled_tasks_21h':
    case 'task_overdue':
    case 'task_due_soon':
    case 'daily_reminder':
      return {
        badge:
          notificationType === 'unsettled_tasks_21h'
            ? 'Contrôle 21h00'
            : notificationType === 'task_overdue'
            ? 'En retard'
            : 'Rappel prioritaire',
        accentBg: 'bg-[#D97706]',
        ctaLabel: 'Consulter',
        popupSurface: 'bg-[#2B1F0D] border-[#F59E0B]/60 border-l-4 border-l-[#F59E0B]',
        badgeTextColor: 'text-amber-300',
        ctaBg: 'bg-[#D97706] hover:bg-[#B45309]',
        listBorderAccent: 'border-l-4 border-l-[#D97706]',
        listUnreadBg: 'bg-amber-50/80 dark:bg-amber-950/35',
        listBadgeClasses: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
        listIconColor: 'text-[#D97706] dark:text-amber-400',
        Icon: BellRing,
      };
    case 'comment_added':
      return {
        badge: 'Commentaire',
        accentBg: 'bg-[#475569]',
        ctaLabel: 'Répondre',
        popupSurface: 'bg-[#172133] border-slate-500/60 border-l-4 border-l-slate-400',
        badgeTextColor: 'text-slate-300',
        ctaBg: 'bg-[#3578C8] hover:bg-[#2a63a8]',
        listBorderAccent: 'border-l-4 border-l-slate-400',
        listUnreadBg: 'bg-slate-100/80 dark:bg-slate-800/60',
        listBadgeClasses: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
        listIconColor: 'text-slate-600 dark:text-slate-300',
        Icon: MessageSquare,
      };
    default:
      return {
        badge: 'Notification',
        accentBg: 'bg-[#3578C8]',
        ctaLabel: 'Ouvrir',
        popupSurface: 'bg-[#111C2E] border-slate-700/90 border-l-4 border-l-[#3578C8]',
        badgeTextColor: 'text-sky-300',
        ctaBg: 'bg-[#3578C8] hover:bg-[#2a63a8]',
        listBorderAccent: 'border-l-4 border-l-[#3578C8]',
        listUnreadBg: 'bg-[#EAF2FC]/45 dark:bg-[#172A45]/60',
        listBadgeClasses: 'bg-[#EAF2FC] text-[#172D4D] dark:bg-blue-950 dark:text-blue-300',
        listIconColor: 'text-[#3578C8] dark:text-blue-400',
        Icon: BellRing,
      };
  }
}

function getPopupMeta(popup: LiveScreenPopup): NotificationVisualStyle {
  return getNotificationVisualStyle(popup.notificationType, popup.kind);
}

export function WhatsAppNotificationCenter() {
  const { profile } = useAuth();
  const { livePopups, dismissLivePopup, soundEnabled, toggleSoundEnabled } = useWorkspace();
  const navigate = useNavigate();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (livePopups.length === 0) return;

    const timers = livePopups.map((popup) => {
      if (hoveredId === popup.id) return null;
      const timeoutMs =
        popup.notificationType === 'daily_checkin_15h30' ||
        popup.notificationType === 'daily_tomorrow_plan_20h'
          ? 28000
          : 14000;
      return window.setTimeout(() => {
        dismissLivePopup(popup.id);
      }, timeoutMs);
    });

    return () => {
      timers.forEach((id) => {
        if (id !== null) window.clearTimeout(id);
      });
    };
  }, [livePopups, hoveredId, dismissLivePopup]);

  if (livePopups.length === 0) return null;

  const handleOpen = async (popup: LiveScreenPopup) => {
    if (popup.notificationId) {
      await markNotificationRead(popup.notificationId).catch(() => undefined);
    }
    dismissLivePopup(popup.id);
    if (popup.targetRoute) {
      navigate(popup.targetRoute);
      return;
    }
    if (popup.notificationType && popup.entityType && popup.entityId) {
      navigate(
        resolveNotificationRoute(
          {
            type: popup.notificationType,
            entityType: popup.entityType,
            entityId: popup.entityId,
          },
          profile?.role
        )
      );
    } else {
      navigate('/notifications');
    }
  };

  const handleMarkReadOnly = async (popup: LiveScreenPopup) => {
    if (popup.notificationId) {
      await markNotificationRead(popup.notificationId).catch(() => undefined);
    }
    dismissLivePopup(popup.id);
  };

  return (
    <section
      aria-label="Notifications en direct à l'écran"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[390px] flex flex-col gap-2.5 pointer-events-none no-print"
    >
      {livePopups.map((popup, index) => {
        const meta = getPopupMeta(popup);
        const Icon = meta.Icon;

        return (
          <article
            key={popup.id}
            onMouseEnter={() => setHoveredId(popup.id)}
            onMouseLeave={() => setHoveredId((prev) => (prev === popup.id ? null : prev))}
            className={`pointer-events-auto ${meta.popupSurface} text-white border rounded-xl shadow-[0_14px_34px_rgba(11,19,32,0.34)] overflow-hidden transition-all duration-200`}
          >
            {/* Ligne supérieure type messagerie instantanée avec couleur dédiée par étape */}
            <div className="px-3.5 pt-3 pb-2.5 flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-full ${meta.accentBg} text-white flex items-center justify-center shrink-0 mt-0.5`}
                aria-hidden="true"
              >
                <Icon className="w-4 h-4" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`text-[11px] font-semibold uppercase tracking-wide ${meta.badgeTextColor} truncate`}>
                      {meta.badge}
                    </span>
                    <span className="text-[11px] font-mono-num text-slate-300/80 shrink-0">
                      {popup.timeLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {index === 0 && (
                      <button
                        type="button"
                        onClick={toggleSoundEnabled}
                        title={soundEnabled ? 'Couper le son des notifications' : 'Activer le son des notifications'}
                        aria-label={soundEnabled ? 'Couper le son' : 'Activer le son'}
                        className="p-1 text-slate-300 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
                      >
                        {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => dismissLivePopup(popup.id)}
                      aria-label="Fermer cette notification"
                      className="p-1 text-slate-300 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-sm font-semibold text-white leading-snug mt-1 break-words">
                  {popup.title}
                </p>
                <p className="text-xs text-slate-200/90 leading-relaxed mt-1 line-clamp-3 break-words">
                  {popup.message}
                </p>

                <div className="mt-3 flex items-center justify-end gap-2">
                  {popup.notificationId && (
                    <button
                      type="button"
                      onClick={() => void handleMarkReadOnly(popup)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:text-white bg-white/10 hover:bg-white/15 rounded-lg cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      Marquer lu
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleOpen(popup)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white ${meta.ctaBg} rounded-lg cursor-pointer`}
                  >
                    {meta.ctaLabel}
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}
