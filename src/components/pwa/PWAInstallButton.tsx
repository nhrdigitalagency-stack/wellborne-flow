import React, { useState } from 'react';
import { Download, Loader2, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../context/PWAContext';

interface PWAInstallButtonProps {
  variant?: 'login' | 'header';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, installing, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  // Dans le header applicatif : n'afficher que si l'invite native ou le flux iOS est disponible
  if (variant === 'header' && !isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted && isIOS) {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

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
              <Download className="w-4 h-4 text-[#3578C8] dark:text-blue-400 shrink-0" />
            )}
            <span>
              {installing
                ? 'Installation en cours…'
                : 'Installer l’application sur cet appareil'}
            </span>
          </button>
          <p className="mt-2 text-center text-[11px] text-[#667085] dark:text-slate-400">
            Accès direct depuis l’écran d’accueil ou le bureau (Android, iPhone, Windows, Mac).
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          disabled={installing}
          title="Installer WELLBORNE FLOW sur cet appareil"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-semibold text-[#172D4D] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {installing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3578C8] dark:text-blue-400" />
          ) : (
            <Download className="w-3.5 h-3.5 text-[#3578C8] dark:text-blue-400" />
          )}
          <span className="hidden md:inline">Installer l’app</span>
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
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="pwa-guide-title"
                    className="text-base font-bold font-display text-[#172D4D] dark:text-slate-100"
                  >
                    {isIOS
                      ? 'Installer sur iPhone / iPad'
                      : 'Installer WELLBORNE FLOW sur cet appareil'}
                  </h3>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Application Web Progressive (PWA)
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
                  <p className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-2 text-xs text-[#172D4D] dark:text-amber-100">
                    La fenêtre d’installation directe est bloquée à l’intérieur d’un aperçu intégré. Ouvrez l’adresse du site directement dans votre navigateur (Chrome, Edge ou Safari).
                  </p>
                )}
                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      Dans Chrome ou Edge, cliquez sur l’icône d’installation dans la barre d’adresse ou ouvrez le menu du navigateur (<strong>⋮</strong>).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#3578C8] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      Sélectionnez <strong>Installer WELLBORNE FLOW</strong> (ou <strong>Ajouter à l’écran d’accueil</strong> sur mobile).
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
