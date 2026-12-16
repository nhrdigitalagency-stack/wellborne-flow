import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellRing,
  CalendarPlus,
  Check,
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
import type { AppNotification } from '../../types';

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

function getPopupMeta(popup: LiveScreenPopup): {
  badge: string;
  accentBg: string;
  ctaLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  if (popup.kind === 'chat') {
    return {
      badge: 'Messagerie',
      accentBg: 'bg-[#16A36A]',
      ctaLabel: 'Répondre',
      Icon: MessageSquare,
    };
  }
  switch (popup.notificationType) {
    case 'daily_checkin_15h30':
      return {
        badge: 'Bilan 15h30',
        accentBg: 'bg-[#16A36A]',
        ctaLabel: 'Faire mon bilan',
        Icon: ClipboardEdit,
      };
    case 'daily_tomorrow_plan_20h':
      return {
        badge: 'Planification 20h00',
        accentBg: 'bg-[#3578C8]',
        ctaLabel: 'Planifier demain',
        Icon: CalendarPlus,
      };
    case 'task_assigned':
      return {
        badge: 'Tâche attribuée',
        accentBg: 'bg-[#16A36A]',
        ctaLabel: 'Voir la tâche',
        Icon: BellRing,
      };
    case 'mission_assigned':
    case 'mission_accepted':
    case 'mission_rejected':
      return {
        badge: 'Mission',
        accentBg: 'bg-[#3578C8]',
        ctaLabel: 'Ouvrir',
        Icon: Target,
      };
    case 'unsettled_tasks_21h':
    case 'task_overdue':
      return {
        badge: 'Rappel prioritaire',
        accentBg: 'bg-[#D97706]',
        ctaLabel: 'Consulter',
        Icon: BellRing,
      };
    default:
      return {
        badge: 'Notification',
        accentBg: 'bg-[#3578C8]',
        ctaLabel: 'Ouvrir',
        Icon: BellRing,
      };
  }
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
            className="pointer-events-auto bg-[#111C2E] dark:bg-[#0E1829] text-white border border-slate-700/90 rounded-xl shadow-[0_14px_34px_rgba(11,19,32,0.34)] overflow-hidden transition-transform duration-200"
          >
            {/* Ligne supérieure type WhatsApp Desktop */}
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
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400 truncate">
                      {meta.badge}
                    </span>
                    <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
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
                        className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
                      >
                        {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => dismissLivePopup(popup.id)}
                      aria-label="Fermer cette notification"
                      className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-sm font-semibold text-white leading-snug mt-1 break-words">
                  {popup.title}
                </p>
                <p className="text-xs text-slate-300 leading-relaxed mt-1 line-clamp-3 break-words">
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#16A36A] hover:bg-[#138758] rounded-lg cursor-pointer"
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
