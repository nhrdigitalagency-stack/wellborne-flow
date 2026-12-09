const LAST_ROUTE_PREFIX = 'wellborneflow_last_route_';
const ACTIVE_SESSION_ROUTE_KEY = 'wellborneflow_active_route';
const PENDING_REDIRECT_KEY = 'wellborneflow_redirect_after_login';

const PUBLIC_OR_AUTH_PATHS = new Set([
  '/',
  '/connexion',
  '/inscription',
  '/mot-de-passe-oublie',
  '/verification-email',
  '/compte-en-attente',
]);

export function isRestorableAppRoute(path: string | null | undefined): path is string {
  if (!path || typeof path !== 'string') return false;
  const trimmed = path.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  const pathnameOnly = trimmed.split('?')[0].split('#')[0];
  return !PUBLIC_OR_AUTH_PATHS.has(pathnameOnly);
}

export function saveLastAuthenticatedRoute(uid: string | undefined, fullPath: string): void {
  if (!isRestorableAppRoute(fullPath)) return;
  try {
    sessionStorage.setItem(ACTIVE_SESSION_ROUTE_KEY, fullPath);
    if (uid) {
      localStorage.setItem(`${LAST_ROUTE_PREFIX}${uid}`, fullPath);
    }
  } catch {
    // Ignorer si le stockage navigateur est restreint
  }
}

export function savePendingAuthRedirect(fullPath: string): void {
  if (!isRestorableAppRoute(fullPath)) return;
  try {
    sessionStorage.setItem(PENDING_REDIRECT_KEY, fullPath);
  } catch {
    // Ignorer si le stockage navigateur est restreint
  }
}

export function getRestorableRoute(
  uid?: string,
  stateFrom?: { pathname?: string; search?: string; hash?: string } | null
): string | null {
  if (stateFrom?.pathname) {
    const candidate = `${stateFrom.pathname}${stateFrom.search || ''}${stateFrom.hash || ''}`;
    if (isRestorableAppRoute(candidate)) {
      return candidate;
    }
  }

  try {
    const pending = sessionStorage.getItem(PENDING_REDIRECT_KEY);
    if (isRestorableAppRoute(pending)) {
      return pending;
    }
  } catch {
    // Ignorer
  }

  try {
    const active = sessionStorage.getItem(ACTIVE_SESSION_ROUTE_KEY);
    if (isRestorableAppRoute(active)) {
      return active;
    }
  } catch {
    // Ignorer
  }

  if (uid) {
    try {
      const saved = localStorage.getItem(`${LAST_ROUTE_PREFIX}${uid}`);
      if (isRestorableAppRoute(saved)) {
        return saved;
      }
    } catch {
      // Ignorer
    }
  }

  return null;
}

export function clearPendingAuthRedirect(): void {
  try {
    sessionStorage.removeItem(PENDING_REDIRECT_KEY);
  } catch {
    // Ignorer
  }
}

export function clearSessionRouteOnLogout(uid?: string): void {
  try {
    sessionStorage.removeItem(ACTIVE_SESSION_ROUTE_KEY);
    sessionStorage.removeItem(PENDING_REDIRECT_KEY);
    if (uid) {
      localStorage.removeItem(`${LAST_ROUTE_PREFIX}${uid}`);
    }
  } catch {
    // Ignorer
  }
}
