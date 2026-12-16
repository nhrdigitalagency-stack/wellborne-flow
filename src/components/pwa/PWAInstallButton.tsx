import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  MonitorDown,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../../context/PWAContext';

interface PWAInstallButtonProps {
  variant?: 'login' | 'header' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isDesktop, platform, isInIframe, installing, install } =
    usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    if (variant !== 'card') {
      return null;
    }
    return (
      <section className="bg-white dark:bg-[#111C2E] border border-emerald-200 dark:border-emerald-900/60 rounded-lg p-5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#16A36A] flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
            Application de bureau installée
          </h3>
          <p className="text-xs text-[#667085] dark:text-slate-400 mt-0.5">
            WELLBORNE FLOW est actuellement ouvert en mode application autonome sur votre appareil.
          </p>
        </div>
      </section>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  const buttonLabel = isDesktop
    ? 'Installer sur le bureau'
    : 'Installer l’application';

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <>
      {variant === 'login' ? (
        <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-700/80">
          <button
            type="button"
            onClick={handleClick}
            disabled={installing}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-[#3578C8]/40 dark:border-blue-400/40 bg-[#EAF2FC]/70 dark:bg-[#172A45] text-[#172D4D] dark:text-blue-100 hover:bg-[#dce9fa] dark:hover:bg-[#1e3557] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {installing ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#3578C8] dark:text-blue-400 shrink-0" />
            ) : (
              <MonitorDown className="w-4 h-4 text-[#3578C8] dark:text-blue-400 shrink-0" />
            )}
            <span>
              {installing
                ? 'Installation en cours…'
                : 'Installer l’application sur votre bureau'}
            </span>
          </button>
          <p className="mt-2 text-center text-[11px] text-[#667085] dark:text-slate-400">
            Accès direct depuis le bureau ou l’écran d’accueil (Windows, Mac, Linux, Android, iPhone).
          </p>
        </div>
      ) : variant === 'card' ? (
        <section className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#EAF2FC] dark:bg-[#172A45] text-[#3578C8] dark:text-blue-400 flex items-center justify-center shrink-0">
              <MonitorDown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                Application de bureau & raccourci PWA
              </h3>
              <p className="text-xs text-[#667085] dark:text-slate-400 mt-1 leading-relaxed">
                Installez WELLBORNE FLOW sur votre ordinateur (Windows, Mac, Linux) ou téléphone
                pour l’ouvrir dans sa propre fenêtre avec icône sur le bureau et lancement rapide.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClick}
            disabled={installing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#172D4D] dark:bg-[#3578C8] text-white text-xs font-semibold hover:bg-[#1e3a63] dark:hover:bg-[#2a63a8] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {installing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{installing ? 'Installation…' : buttonLabel}</span>
          </button>
        </section>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          disabled={installing}
          title={buttonLabel}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#3578C8]/30 dark:border-blue-500/40 bg-[#EAF2FC]/80 dark:bg-[#172A45] text-xs font-semibold text-[#172D4D] dark:text-blue-100 hover:bg-[#dce9fa] dark:hover:bg-[#1e3658] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {installing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3578C8] dark:text-blue-400" />
          ) : (
            <MonitorDown className="w-3.5 h-3.5 text-[#3578C8] dark:text-blue-400" />
          )}
          <span className="hidden lg:inline">{buttonLabel}</span>
          <span className="hidden sm:inline lg:hidden">Installer</span>
        </button>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172D4D]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#EAF2FC] dark:bg-[#172A45] text-[#3578C8] dark:text-blue-400 flex items-center justify-center shrink-0">
                  {isIOS ? <Smartphone className="w-5 h-5" /> : <MonitorDown className="w-5 h-5" />}
                </div>
                <div>
                  <h3
                    id="pwa-guide-title"
                    className="text-base font-bold font-display text-[#172D4D] dark:text-slate-100"
                  >
                    {isIOS
                      ? 'Installer sur iPhone / iPad'
                      : 'Installer WELLBORNE FLOW sur votre bureau'}
                  </h3>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Application Web Progressive (PWA) — Fenêtre dédiée & icône bureau
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Fermer les instructions d’installation"
                className="p-1.5 rounded-lg text-[#667085] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-[#172D4D] dark:text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Appuyez sur le bouton <strong className="inline-flex items-center gap-1">Partager <Share className="w-3.5 h-3.5 inline" /></strong> dans la barre d’outils de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Faites défiler vers le bas puis touchez <strong>Sur l’écran d’accueil</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Confirmez avec <strong>Ajouter</strong> : l’application WELLBORNE FLOW apparaîtra comme une application native.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-[#172D4D] dark:text-slate-200">
                {isInIframe && (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3.5 py-2.5 text-xs text-[#172D4D] dark:text-amber-100 space-y-2">
                    <p>
                      Les navigateurs bloquent l’installation PWA depuis un aperçu intégré (iframe). Ouvrez l’application dans un onglet indépendant pour activer le bouton d’installation directe sur votre bureau :
                    </p>
                    <a
                      href={standaloneUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#3578C8] dark:text-blue-300 hover:underline"
                    >
                      Ouvrir dans un onglet indépendant
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

                <ol className="space-y-2.5">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      <strong>Google Chrome / Microsoft Edge / Brave</strong> : cliquez sur l’icône d’installation à droite de la barre d’adresse, ou ouvrez le menu (<strong>⋮</strong> / <strong>⋯</strong>) → <strong>Caster, enregistrer et partager</strong> (ou <strong>Applications</strong>) → <strong>Installer WELLBORNE FLOW</strong>.
                    </span>
                  </li>
                  {platform === 'macos' && (
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        2
                      </span>
                      <span>
                        <strong>Safari sur Mac</strong> : cliquez sur <strong>Fichier → Ajouter au Dock…</strong> (ou sur le bouton <strong>Partager → Ajouter au Dock</strong>).
                      </span>
                    </li>
                  )}
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {platform === 'macos' ? '3' : '2'}
                    </span>
                    <span>
                      Confirmez <strong>Installer</strong> : un raccourci est automatiquement créé sur votre bureau / barre des tâches et WELLBORNE FLOW s’ouvre dans sa propre fenêtre.
                    </span>
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="mt-5 w-full py-2.5 rounded-lg bg-[#172D4D] dark:bg-[#3578C8] hover:bg-[#1e3a63] dark:hover:bg-[#2a63a8] text-white text-sm font-semibold cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}
