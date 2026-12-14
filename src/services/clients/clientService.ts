import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { ClientRecord, UserPrivate } from '../../types';
import { sanitizeText } from '../../utils/taskUtils';
import { recordAuditLog } from '../audit/auditService';
import { db, handleFirestoreError, logFirestoreError, OperationType } from '../firebase/config';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeClientCode(raw: string): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  const trimmed = ascii.slice(0, 12);
  if (trimmed.length >= 2) return trimmed;
  return `${trimmed}CL`.slice(0, 4);
}

export function suggestClientCode(clientName: string): string {
  const cleaned = clientName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return 'CLT';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const acronym = words
      .slice(0, 4)
      .map((w) => w.slice(0, words.length === 2 ? 3 : 2))
      .join('');
    return normalizeClientCode(acronym.slice(0, 8));
  }
  return normalizeClientCode(words[0].slice(0, 6));
}

function randomShortSuffix(length = 4): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

/**
 * Génère un code de tâche ou de mission lisible et traçable :
 * Exemple client : `WB-MTN-2612-K4P9`
 * Exemple interne : `WB-INT-2612-K4P9`
 */
export function generateStructuredTaskCode(params?: {
  clientCode?: string | null;
  prefix?: 'WB' | 'MS';
  dateISO?: string | null;
}): string {
  const prefix = params?.prefix || 'WB';
  const clientTag = params?.clientCode
    ? normalizeClientCode(params.clientCode).slice(0, 8)
    : 'INT';
  const cleanDate = (params?.dateISO || '').replace(/[^0-9]/g, '');
  const yymm = cleanDate.length >= 6 ? cleanDate.slice(2, 6) : new Date().toISOString().slice(2, 7).replace('-', '');
  const suffix = randomShortSuffix(4);
  return `${prefix}-${clientTag}-${yymm}-${suffix}`.slice(0, 40);
}

export interface CreateClientInput {
  name: string;
  code?: string;
  sector?: string;
  contactName?: string;
  contactEmail?: string;
}

export async function createClientRecord(
  actor: UserPrivate,
  input: CreateClientInput
): Promise<ClientRecord> {
  const cleanName = sanitizeText(input.name, 120);
  if (!cleanName) {
    throw new Error('Veuillez saisir le nom du client.');
  }

  const cleanCode = normalizeClientCode(input.code?.trim() || suggestClientCode(cleanName));
  const actorName = sanitizeText(`${actor.firstName} ${actor.lastName}`.trim(), 160) || 'Collaborateur';
  const clientRef = doc(collection(db, 'clients'));
  const now = serverTimestamp();

  const payload = {
    name: cleanName,
    code: cleanCode,
    sector: sanitizeText(input.sector || '', 80),
    contactName: sanitizeText(input.contactName || '', 120),
    contactEmail: sanitizeText(input.contactEmail || '', 254),
    workspaceVisibility: 'company' as const,
    createdBy: actor.uid,
    creatorName: actorName,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(clientRef, payload);

    await recordAuditLog({
      actorUid: actor.uid,
      actorName,
      action: 'client_created',
      entityType: 'client',
      entityId: clientRef.id,
      metadata: { name: cleanName, code: cleanCode },
    });

    return {
      id: clientRef.id,
      ...payload,
      createdAt: null as unknown as ClientRecord['createdAt'],
      updatedAt: null as unknown as ClientRecord['updatedAt'],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clients/${clientRef.id}`);
  }
}

export async function updateClientRecord(
  actor: UserPrivate,
  clientId: string,
  updates: Partial<CreateClientInput>
): Promise<void> {
  const path = `clients/${clientId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.name !== undefined) patch.name = sanitizeText(updates.name, 120);
  if (updates.code !== undefined) patch.code = normalizeClientCode(updates.code);
  if (updates.sector !== undefined) patch.sector = sanitizeText(updates.sector, 80);
  if (updates.contactName !== undefined) patch.contactName = sanitizeText(updates.contactName, 120);
  if (updates.contactEmail !== undefined) patch.contactEmail = sanitizeText(updates.contactEmail, 254);

  try {
    await updateDoc(doc(db, 'clients', clientId), patch);
    await recordAuditLog({
      actorUid: actor.uid,
      actorName: sanitizeText(`${actor.firstName} ${actor.lastName}`.trim(), 160),
      action: 'client_updated',
      entityType: 'client',
      entityId: clientId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeClients(
  onData: (clients: ClientRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'clients';
  const q = query(collection(db, path), where('workspaceVisibility', '==', 'company'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ClientRecord, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}
