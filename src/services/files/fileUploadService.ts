import type { ChatAttachment } from '../../types';
import { auth } from '../firebase/config';

export const MAX_ATTACHMENT_COUNT = 10;
export const MAX_ATTACHMENT_BYTES = 1024 * 1024 * 1024; // 1 Go (1 073 741 824 octets)
export const INLINE_FALLBACK_MAX_BYTES = 600 * 1024; // 600 Ko (repli base64 si hors-ligne/statique)
const DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024; // 4 Mo par morceau

export function formatAttachmentSize(bytes?: number): string {
  if (bytes === undefined || bytes === null || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

async function getActiveIdToken(forceRefresh = false): Promise<string> {
  if (!auth.currentUser) {
    throw new Error('Veuillez vous connecter pour téléverser des fichiers.');
  }
  return auth.currentUser.getIdToken(forceRefresh);
}

/**
 * Téléverse un fichier (jusqu'à 1 Go) par morceaux de 4 Mo en streaming vers `/api/files/*`.
 * Repli automatique en base64 uniquement pour les petits fichiers (< 600 Ko) si le serveur est indisponible.
 */
export async function uploadAttachmentFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<ChatAttachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `Le fichier « ${file.name} » (${formatAttachmentSize(file.size)}) dépasse la limite maximale de 1 Go.`
    );
  }

  const safeType = (file.type || 'application/octet-stream').slice(0, 128);
  const safeName = (file.name || 'fichier').slice(0, 160);

  let token = await getActiveIdToken(false);

  let initResp: globalThis.Response;
  try {
    initResp = await fetch('/api/files/init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: safeName,
        type: safeType,
        size: file.size,
      }),
    });

    if (initResp.status === 401) {
      token = await getActiveIdToken(true);
      initResp = await fetch('/api/files/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: safeName,
          type: safeType,
          size: file.size,
        }),
      });
    }
  } catch (networkErr) {
    if (file.size <= INLINE_FALLBACK_MAX_BYTES) {
      const dataUrl = await readAsDataUrl(file);
      onProgress?.(100);
      return {
        id: `att_${Math.random().toString(36).slice(2, 11)}_${Date.now()}`,
        name: safeName,
        url: dataUrl,
        type: safeType,
        size: file.size,
      };
    }
    throw networkErr instanceof Error
      ? networkErr
      : new Error('Serveur de transfert inaccessible pour un fichier volumineux.');
  }

  if (!initResp.ok) {
    // Si l'API fichiers n'est pas montée (environnement statique) et fichier < 600 Ko, repli base64
    if (initResp.status === 404 && file.size <= INLINE_FALLBACK_MAX_BYTES) {
      const dataUrl = await readAsDataUrl(file);
      onProgress?.(100);
      return {
        id: `att_${Math.random().toString(36).slice(2, 11)}_${Date.now()}`,
        name: safeName,
        url: dataUrl,
        type: safeType,
        size: file.size,
      };
    }
    const errBody = (await initResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Erreur initialisation transfert (${initResp.status}).`);
  }

  const initData = (await initResp.json()) as {
    fileId: string;
    chunkSize?: number;
  };
  const fileId = initData.fileId;
  const chunkSize = initData.chunkSize || DEFAULT_CHUNK_BYTES;

  onProgress?.(file.size === 0 ? 100 : 1);

  let offset = 0;
  while (offset < file.size) {
    const end = Math.min(file.size, offset + chunkSize);
    const slice = file.slice(offset, end);

    let uploaded = false;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt > 0) {
          token = await getActiveIdToken(true);
        }
        const chunkResp = await fetch(`/api/files/upload/${encodeURIComponent(fileId)}/chunk?offset=${offset}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/octet-stream',
          },
          body: slice,
        });
        if (!chunkResp.ok) {
          const errJson = (await chunkResp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Échec envoi morceau (${chunkResp.status}).`);
        }
        uploaded = true;
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!uploaded) {
      throw lastErr instanceof Error ? lastErr : new Error('Échec du transfert d’un morceau du fichier.');
    }

    offset = end;
    const pct = Math.min(99, Math.round((offset / file.size) * 100));
    onProgress?.(pct);
  }

  const completeResp = await fetch(`/api/files/complete/${encodeURIComponent(fileId)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  if (!completeResp.ok) {
    const errJson = (await completeResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || 'Erreur lors de la finalisation du fichier.');
  }

  const completed = (await completeResp.json()) as {
    id: string;
    name: string;
    type: string;
    size: number;
    url: string;
  };
  onProgress?.(100);

  return {
    id: completed.id,
    name: completed.name,
    url: completed.url,
    type: completed.type,
    size: completed.size,
  };
}

export async function deleteUploadedAttachment(url: string): Promise<void> {
  if (!url.startsWith('/api/files/')) return;
  const fileId = url.replace('/api/files/', '').split('?')[0];
  if (!fileId || !auth.currentUser) return;
  try {
    const token = await auth.currentUser.getIdToken();
    await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Nettoyage non bloquant
  }
}
