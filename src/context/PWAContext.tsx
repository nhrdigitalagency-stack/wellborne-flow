import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DesktopPlatform = 'windows' | 'macos' | 'linux' | 'ios' | 'android' | 'other';

interface PWAContextValue {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isDesktop: boolean;
  platform: DesktopPlatform;
  isInIframe: boolean;
  installing: boolean;
  install: () => Promise<boolean>;
}

const PWAContext = createContext<PWAContextValue | undefined>(undefined);

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isClassicIOS = /iphone|ipad|ipod/.test(ua);
  const isModernIPadOS =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isClassicIOS || isModernIPadOS;
}

function detectPlatform(): DesktopPlatform {
  if (typeof window === 'undefined') return 'other';
  if (detectIOS()) return 'ios';
  const ua = window.navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/win/.test(ua)) return 'windows';
  if (/mac/.test(ua)) return 'macos';
  if (/linux|x11/.test(ua)) return 'linux';
  return 'other';
}

function detectIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function PWAProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return (window.__wellborneDeferredInstallPrompt as BeforeInstallPromptEvent | null) || null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [isIOS] = useState<boolean>(() => detectIOS());
  const [platform] = useState<DesktopPlatform>(() => detectPlatform());
  const [isInIframe] = useState<boolean>(() => detectIframe());
  const [installing, setInstalling] = useState(false);

  const isDesktop = platform === 'windows' || platform === 'macos' || platform === 'linux';

  useEffect(() => {
    setIsInstalled(detectStandalone());

    const earlyPrompt = window.__wellborneDeferredInstallPrompt as BeforeInstallPromptEvent | undefined;
    if (earlyPrompt) {
      setDeferredPrompt(earlyPrompt);
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const wcoQuery = window.matchMedia('(display-mode: window-controls-overlay)');
    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
        window.__wellborneDeferredInstallPrompt = null;
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__wellborneDeferredInstallPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__wellborneDeferredInstallPrompt = null;
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayModeChange);
    wcoQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayModeChange);
      wcoQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    const promptEvent =
      deferredPrompt ||
      ((typeof window !== 'undefined'
        ? window.__wellborneDeferredInstallPrompt
        : null) as BeforeInstallPromptEvent | null);
    if (!promptEvent) return false;
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        window.__wellborneDeferredInstallPrompt = null;
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt]);

  const value = useMemo(
    () => ({
      isInstallable: Boolean(deferredPrompt),
      isInstalled,
      isIOS,
      isDesktop,
      platform,
      isInIframe,
      installing,
      install,
    }),
    [deferredPrompt, isInstalled, isIOS, isDesktop, platform, isInIframe, installing, install]
  );

  return <PWAContext.Provider value={value}>{children}</PWAContext.Provider>;
}

export function usePWAInstall(): PWAContextValue {
  const ctx = useContext(PWAContext);
  if (!ctx) {
    throw new Error('usePWAInstall doit être utilisé dans un PWAProvider.');
  }
  return ctx;
}
