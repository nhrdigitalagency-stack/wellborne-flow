import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { ChatAttachment, ChatMessage, UserPrivate } from '../../types';
import { sanitizeText } from '../../utils/taskUtils';
import { db, handleFirestoreError, logFirestoreError, OperationType } from '../firebase/config';
import { createNotification } from '../notifications/notificationService';

export interface SendMessageInput {
  channelId: string; // 'general' or 'uid1_uid2'
  recipientId?: string | null;
  content: string;
  attachments?: ChatAttachment[];
}

export async function sendChatMessage(
  sender: UserPrivate,
  input: SendMessageInput
): Promise<string> {
  const path = 'messages';
  const cleanContent = sanitizeText(input.content, 4000);
  const attachments = input.attachments || [];

  if (!cleanContent && attachments.length === 0) {
    throw new Error('Veuillez saisir un message ou joindre au moins un fichier.');
  }

  const senderName = `${sender.firstName} ${sender.lastName}`.trim();
  const ref = doc(collection(db, path));
  const now = serverTimestamp();

  try {
    await setDoc(ref, {
      senderId: sender.uid,
      senderName: sanitizeText(senderName, 160),
      senderPhotoURL: sender.photoURL || null,
      recipientId: input.recipientId || null,
      channelId: sanitizeText(input.channelId || 'general', 128),
      content: cleanContent,
      attachments: attachments.map((att) => ({
        id: att.id,
        name: sanitizeText(att.name, 160),
        url: att.url,
        type: sanitizeText(att.type, 80),
        size: att.size || 0,
      })),
      createdAt: now,
    });

    // Notifier le destinataire si c'est un message direct (DM)
    if (input.recipientId && input.recipientId !== sender.uid) {
      await createNotification({
        recipientId: input.recipientId,
        type: 'comment_added',
        title: `Nouveau message de ${senderName}`,
        message: cleanContent ? cleanContent.slice(0, 140) : 'Fichier(s) joint(s)',
        entityType: 'report', // fallback entity
        entityId: input.channelId,
      });
    }

    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeChatMessages(
  channelId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'messages';
  // Requête mono-champ pour éviter tout index composite manquant
  const q = query(collection(db, path), where('channelId', '==', channelId));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }))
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
