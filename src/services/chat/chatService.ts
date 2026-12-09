import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { ChatAttachment, ChatMessage, UserPrivate } from '../../types';
import { sanitizeText } from '../../utils/taskUtils';
import { auth, db, handleFirestoreError, logFirestoreError, OperationType } from '../firebase/config';
import { createNotification } from '../notifications/notificationService';

export const MAX_CHAT_ATTACHMENTS_COUNT = 10;
export const MAX_CHAT_ATTACHMENTS_BYTES = 650 * 1024; // ~650 Ko bruts (< 900 Ko en base64, limite Firestore 1 Mo)

export interface SendMessageInput {
  channelId: string; // 'general' or 'dm_uid1_uid2'
  recipientId?: string | null;
  content: string;
  attachments?: ChatAttachment[];
}

export function getAttachmentsPayloadBytes(attachments: ChatAttachment[]): number {
  return attachments.reduce((sum, att) => sum + (att.size || 0), 0);
}

export async function sendChatMessage(
  sender: UserPrivate,
  input: SendMessageInput
): Promise<string> {
  const path = 'messages';
  if (sender.accountStatus !== 'active') {
    throw new Error('Votre compte doit être actif pour envoyer un message.');
  }

  const cleanContent = sanitizeText(input.content, 4000);
  const attachments = input.attachments || [];

  if (!cleanContent && attachments.length === 0) {
    throw new Error('Veuillez saisir un message ou joindre au moins un fichier.');
  }

  if (attachments.length > MAX_CHAT_ATTACHMENTS_COUNT) {
    throw new Error(`Maximum ${MAX_CHAT_ATTACHMENTS_COUNT} fichiers joints par message.`);
  }

  if (getAttachmentsPayloadBytes(attachments) > MAX_CHAT_ATTACHMENTS_BYTES) {
    throw new Error(
      'La taille totale des fichiers joints dépasse la limite autorisée de 650 Ko par message.'
    );
  }

  const normalizedAttachments = attachments.slice(0, MAX_CHAT_ATTACHMENTS_COUNT).map((att, idx) => {
    if (!att.url || att.url.length > 950000) {
      throw new Error(
        `Le fichier « ${att.name || 'joint'} » dépasse la taille encodée maximale autorisée par Firestore.`
      );
    }
    return {
      id: sanitizeText(att.id || '', 128) || `att_${idx}_${Date.now()}`,
      name: sanitizeText(att.name || '', 160) || `fichier_${idx + 1}`,
      url: att.url,
      type: sanitizeText(att.type || 'application/octet-stream', 80) || 'application/octet-stream',
      size: Math.min(700000, Math.max(0, Math.round(att.size || 0))),
    };
  });

  const senderName = sanitizeText(`${sender.firstName} ${sender.lastName}`.trim(), 160) || 'Collaborateur';
  const senderPhotoURL = sanitizeText(sender.photoURL || '', 500) || null;
  const ref = doc(collection(db, path));
  const now = serverTimestamp();
  const isGeneral = !input.recipientId || input.channelId === 'general';
  const recipientId = isGeneral ? null : sanitizeText(input.recipientId!, 128);
  const channelId = isGeneral ? 'general' : sanitizeText(input.channelId, 260) || `dm_${sender.uid}_${recipientId}`;
  const participants = isGeneral
    ? ['company']
    : Array.from(new Set([sender.uid, recipientId!]));

  if (!auth.currentUser) {
    throw new Error('Session expirée. Veuillez vous reconnecter pour envoyer un message.');
  }
  if (!auth.currentUser.emailVerified) {
    throw new Error('Veuillez vérifier votre adresse e-mail avant d’envoyer un message.');
  }

  const payload = {
    senderId: auth.currentUser.uid,
    senderName,
    senderPhotoURL,
    recipientId,
    channelId,
    participants,
    content: cleanContent,
    attachments: normalizedAttachments,
    createdAt: now,
  };

  try {
    await setDoc(ref, payload);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied' && auth.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.CREATE, path);
      }
    } else {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  // Notification non bloquante si c'est un message direct (DM)
  if (!isGeneral && recipientId && recipientId !== sender.uid) {
    try {
      await createNotification({
        recipientId,
        type: 'comment_added',
        title: `Nouveau message de ${senderName}`,
        message: cleanContent ? cleanContent.slice(0, 140) : 'Fichier(s) joint(s)',
        entityType: 'message',
        entityId: channelId.slice(0, 128),
      });
    } catch {
      // Le message a bien été envoyé même si la notification échoue
    }
  }

  return ref.id;
}

export async function deleteChatMessage(messageId: string): Promise<void> {
  const path = `messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'messages', messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeChatMessages(
  channelId: string,
  currentUid: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'messages';
  // Canal général : filtrage direct par channelId == 'general'
  // Messagerie directe : filtrage par participants array-contains currentUid conforme aux règles allow list
  const q =
    channelId === 'general'
      ? query(collection(db, path), where('channelId', '==', 'general'))
      : query(collection(db, path), where('participants', 'array-contains', currentUid));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }))
        .filter((m) => m.channelId === channelId)
        .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      onError?.(error);
    }
  );
}

/**
 * Convertit un fichier sélectionné en base64 pour stockage direct et robuste dans Firestore.
 */
export async function fileToChatAttachment(file: File): Promise<ChatAttachment> {
  if (file.size > MAX_CHAT_ATTACHMENTS_BYTES) {
    throw new Error(
      `Le fichier « ${file.name} » (${Math.round(file.size / 1024)} Ko) dépasse la limite de 650 Ko.`
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        id: `att_${Math.random().toString(36).slice(2, 11)}_${Date.now()}`,
        name: file.name,
        url: reader.result as string,
        type: file.type || 'application/octet-stream',
        size: file.size,
      });
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
}
