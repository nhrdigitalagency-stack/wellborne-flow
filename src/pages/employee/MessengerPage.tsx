import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Download,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import { UserAvatar } from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  deleteChatMessage,
  fileToChatAttachment,
  MAX_CHAT_ATTACHMENTS_BYTES,
  MAX_CHAT_ATTACHMENTS_COUNT,
  sendChatMessage,
  subscribeChatMessages,
} from '../../services/chat/chatService';
import { deleteUploadedAttachment, formatAttachmentSize } from '../../services/files/fileUploadService';
import type { ChatAttachment, ChatMessage, UserPublic } from '../../types';

function getChatDownloadHref(url: string): string {
  if (url.startsWith('/api/files/')) {
    return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
  }
  return url;
}

function MessageSenderAvatar({ name, photoURL }: { name: string; photoURL?: string | null }) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [photoURL]);

  if (photoURL && !imgFailed) {
    return (
      <img
        src={photoURL}
        alt={name || 'Collaborateur'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 mt-1"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="w-8 h-8 rounded-full bg-[#EAF2FC] dark:bg-blue-950 text-[#3578C8] font-bold flex items-center justify-center text-xs shrink-0 mt-1"
    >
      {(name?.[0] || 'U').toUpperCase()}
    </div>
  );
}

export function MessengerPage() {
  const { profile, emailVerified, tokenReady } = useAuth();
  const { teamDirectory } = useWorkspace();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedChannelId, setSelectedChannelId] = useState<string>('general');
  const [selectedRecipient, setSelectedRecipient] = useState<UserPublic | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ filename: string; percent: number } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [sending, setSending] = useState(false);

  const canChat = Boolean(
    profile?.uid && emailVerified && tokenReady && profile.accountStatus === 'active'
  );

  const colleagues = useMemo(
    () =>
      teamDirectory.filter(
        (u) => u.accountStatus === 'active' && u.uid !== profile?.uid
      ),
    [teamDirectory, profile?.uid]
  );

  // Synchroniser le canal depuis ?channel= (ex. clic depuis une notification de message direct)
  const requestedChannel = searchParams.get('channel');
  useEffect(() => {
    if (!requestedChannel) return;
    if (requestedChannel === 'general') {
      setSelectedChannelId('general');
      setSelectedRecipient(null);
      return;
    }
    if (requestedChannel.startsWith('dm_') && profile?.uid) {
      const match = colleagues.find((c) => {
        const sortedIds = [profile.uid, c.uid].sort();
        return `dm_${sortedIds[0]}_${sortedIds[1]}` === requestedChannel;
      });
      if (match) {
        setSelectedRecipient(match);
        setSelectedChannelId(requestedChannel);
      }
    }
  }, [requestedChannel, colleagues, profile?.uid]);

  const filteredMessages = useMemo(() => {
    if (!messageSearchQuery.trim()) return messages;
    const q = messageSearchQuery.toLowerCase();
    return messages.filter((msg) => {
      const matchContent = msg.content?.toLowerCase().includes(q);
      const matchSender = msg.senderName?.toLowerCase().includes(q);
      const matchAttachments = msg.attachments?.some(
        (att) => att.name.toLowerCase().includes(q) || att.type.toLowerCase().includes(q)
      );
      return matchContent || matchSender || matchAttachments;
    });
  }, [messages, messageSearchQuery]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // S'abonner aux messages du canal sélectionné
  useEffect(() => {
    if (!profile?.uid || !emailVerified || !tokenReady || profile.accountStatus !== 'active') {
      return;
    }
    const unsubscribe = subscribeChatMessages(
      selectedChannelId,
      profile.uid,
      (data) => setMessages(data),
      () => {
        showToast('Impossible de charger les messages de ce canal.', 'error');
      }
    );
    return () => unsubscribe();
  }, [selectedChannelId, profile?.uid, profile?.accountStatus, emailVerified, tokenReady, showToast]);

  // Auto-scroll vers le bas
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSelectGeneral = () => {
    setSelectedChannelId('general');
    setSelectedRecipient(null);
    if (searchParams.has('channel')) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleSelectDirectMessage = (colleague: UserPublic) => {
    if (!profile || colleague.uid === profile.uid) return;
    setSelectedRecipient(colleague);
    const sortedIds = [profile.uid, colleague.uid].sort();
    const dmChannelId = `dm_${sortedIds[0]}_${sortedIds[1]}`;
    setSelectedChannelId(dmChannelId);
    setSearchParams({ channel: dmChannelId }, { replace: true });
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingFile(true);
    try {
      if (attachments.length + files.length > MAX_CHAT_ATTACHMENTS_COUNT) {
        showToast(
          `Vous pouvez joindre au maximum ${MAX_CHAT_ATTACHMENTS_COUNT} fichiers par message.`,
          'error'
        );
        return;
      }

      const newAtts: ChatAttachment[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > MAX_CHAT_ATTACHMENTS_BYTES) {
          showToast(
            `Le fichier « ${file.name} » (${formatAttachmentSize(file.size)}) dépasse la limite de 1 Go par fichier (« ignoré »).`,
            'error'
          );
          continue;
        }
        setUploadStatus({ filename: file.name, percent: 0 });
        const att = await fileToChatAttachment(file, (percent) => {
          setUploadStatus({ filename: file.name, percent });
        });
        newAtts.push(att);
      }

      if (newAtts.length > 0) {
        setAttachments((prev) => [...prev, ...newAtts]);
        showToast(`${newAtts.length} fichier(s) joint(s).`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors du chargement des fichiers.',
        'error'
      );
    } finally {
      setUploadingFile(false);
      setUploadStatus(null);
      e.target.value = '';
    }
  };

  const handleRemoveAttachment = (id: string) => {
    const target = attachments.find((a) => a.id === id);
    if (target?.url) {
      void deleteUploadedAttachment(target.url);
    }
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await deleteChatMessage(messageId);
      showToast('Message supprimé.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de supprimer ce message.',
        'error'
      );
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!emailVerified || !tokenReady || profile.accountStatus !== 'active') {
      showToast('Votre session doit être active et vérifiée pour envoyer un message.', 'error');
      return;
    }
    if ((!inputText.trim() && attachments.length === 0) || sending) return;

    setSending(true);
    try {
      await sendChatMessage(profile, {
        channelId: selectedChannelId,
        recipientId: selectedRecipient ? selectedRecipient.uid : null,
        content: inputText.trim(),
        attachments,
      });
      setInputText('');
      setAttachments([]);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors de l’envoi du message.',
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  const filteredColleagues = colleagues.filter((c) =>
    `${c.firstName} ${c.lastName} ${c.department || ''} ${c.position || ''}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172D4D] dark:text-slate-100 flex items-center gap-2.5">
          <MessageSquare className="w-7 h-7 text-[#3578C8]" />
          Messagerie Interne WELLBORNEFLOW
        </h1>
        <p className="text-sm text-[#667085] dark:text-slate-400 mt-1">
          Discutez en temps réel avec vos collaborateurs, échangez des directives et partagez des fichiers de tous types (jusqu’à 1 Go par fichier).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden min-h-[640px]">
        {/* Sidebar des canaux & collègues */}
        <div className="lg:col-span-1 border-r border-slate-200 dark:border-slate-800 flex flex-col bg-slate-50/50 dark:bg-[#0E1626]">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Rechercher un collaborateur..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#17243B] border border-slate-200 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#3578C8]"
              />
            </div>
          </div>

          <div className="p-3 overflow-y-auto flex-1 space-y-1">
            <p className="px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Canaux d'entreprise
            </p>
            <button
              type="button"
              onClick={handleSelectGeneral}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                selectedChannelId === 'general'
                  ? 'bg-[#3578C8] text-white shadow-xs'
                  : 'text-[#172D4D] dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <div className="text-left truncate">
                <p className="font-semibold truncate">Général Entreprise</p>
                <p className={`text-[10px] truncate ${selectedChannelId === 'general' ? 'text-blue-100' : 'text-slate-400'}`}>
                  Canal collaboratif global
                </p>
              </div>
            </button>

            <p className="px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mt-6 mb-2">
              Messages Directs ({filteredColleagues.length})
            </p>

            {filteredColleagues.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-400">
                Aucun autre collaborateur actif trouvé.
              </p>
            ) : (
              filteredColleagues.map((colleague) => {
                const isSelected = selectedRecipient?.uid === colleague.uid;
                return (
                  <button
                    key={colleague.uid}
                    type="button"
                    onClick={() => handleSelectDirectMessage(colleague)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#3578C8] text-white shadow-xs'
                        : 'text-[#172D4D] dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        firstName={colleague.firstName}
                        lastName={colleague.lastName}
                        photoURL={colleague.photoURL}
                        size="sm"
                      />
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 border-white dark:border-[#0E1626] rounded-full" />
                    </div>

                    <div className="text-left truncate flex-1">
                      <p className="font-semibold truncate">
                        {colleague.firstName} {colleague.lastName}
                      </p>
                      <p className={`text-[10px] truncate ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                        {colleague.position || colleague.department || colleague.role}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Zone de conversation */}
        <div className="lg:col-span-3 flex flex-col justify-between bg-white dark:bg-[#111C2E]">
          {/* Header de la conversation */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {selectedRecipient ? (
                <>
                  <div className="relative shrink-0">
                    <UserAvatar
                      firstName={selectedRecipient.firstName}
                      lastName={selectedRecipient.lastName}
                      photoURL={selectedRecipient.photoURL}
                      size="md"
                    />
                    <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-[#111C2E] rounded-full" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                      {selectedRecipient.firstName} {selectedRecipient.lastName}
                    </h2>
                    <p className="text-xs text-[#667085] dark:text-slate-400">
                      {selectedRecipient.position || selectedRecipient.department || 'Collaborateur'} • Discussion directe
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-10 h-10 rounded-xl bg-[#EAF2FC] dark:bg-blue-950/80 text-[#3578C8] flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                      Canal Général WELLBORNEFLOW
                    </h2>
                    <p className="text-xs text-[#667085] dark:text-slate-400">
                      Espace d'échange officiel de l'entreprise
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-[#667085] dark:text-slate-400 bg-slate-100 dark:bg-slate-800/60 px-3 py-1.5 rounded-lg">
                {filteredMessages.length} / {messages.length} message(s)
              </span>
            </div>
          </div>

          {/* Barre de recherche rapide des messages / fichiers */}
          <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-[#0E1626] border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="Rechercher dans les messages ou fichiers joints (ex: pdf, image, json, nom...)"
              value={messageSearchQuery}
              onChange={(e) => setMessageSearchQuery(e.target.value)}
              className="w-full text-xs bg-transparent border-none text-[#172D4D] dark:text-slate-100 placeholder-slate-400 focus:outline-none"
            />
            {messageSearchQuery && (
              <button
                type="button"
                onClick={() => setMessageSearchQuery('')}
                className="text-xs font-medium text-[#3578C8] hover:underline shrink-0 cursor-pointer"
              >
                Effacer
              </button>
            )}
          </div>

          {/* Liste des messages */}
          <div className="p-4 overflow-y-auto flex-1 space-y-4 max-h-[440px]">
            {filteredMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
                <MessageSquare className="w-12 h-12 stroke-1 mb-3 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {messageSearchQuery ? 'Aucun message ne correspond à votre recherche.' : 'Aucun message dans cette conversation.'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {messageSearchQuery ? 'Essayez un autre mot-clé ou effacez le filtre.' : 'Envoyez un message ou partagez des fichiers pour démarrer l’échange.'}
                </p>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const isMe = msg.senderId === profile?.uid;
                const canDelete = isMe || profile?.role === 'admin';
                const timeStr = msg.createdAt?.toDate
                  ? msg.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : 'À l’instant';

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    <MessageSenderAvatar
                      name={msg.senderName}
                      photoURL={msg.senderPhotoURL}
                    />

                    <div className={`max-w-[75%] space-y-1.5 ${isMe ? 'items-end' : 'items-start'}`}>
                      <div className={`flex items-center gap-2 text-[11px] ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <span className="font-semibold text-[#172D4D] dark:text-slate-200">
                          {isMe ? 'Moi' : msg.senderName}
                        </span>
                        <span className="text-slate-400">{timeStr}</span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(msg.id)}
                            title="Supprimer ce message"
                            aria-label="Supprimer ce message"
                            className="text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div
                        className={`p-3.5 rounded-2xl text-xs space-y-2.5 ${
                          isMe
                            ? 'bg-[#3578C8] text-white rounded-tr-xs'
                            : 'bg-slate-100 dark:bg-[#17243B] text-[#172D4D] dark:text-slate-100 rounded-tl-xs'
                        }`}
                      >
                        {msg.content && <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>}

                        {/* Pièces jointes du message */}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="space-y-2 pt-1">
                            {msg.attachments.map((att) => {
                              const isImg = att.type.startsWith('image/');
                              const isVid = att.type.startsWith('video/');

                              return (
                                <div
                                  key={att.id}
                                  className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border ${
                                    isMe
                                      ? 'bg-blue-600/40 border-blue-400/30 text-white'
                                      : 'bg-white dark:bg-[#0E1626] border-slate-200 dark:border-slate-700 text-[#172D4D] dark:text-slate-100'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    {isImg ? (
                                      <img
                                        src={att.url}
                                        alt={att.name}
                                        className="w-9 h-9 object-cover rounded border border-white/20 shrink-0"
                                      />
                                    ) : isVid ? (
                                      <Video className="w-5 h-5 shrink-0 text-blue-400" />
                                    ) : (
                                      <FileText className="w-5 h-5 shrink-0 text-slate-400" />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <p className="font-semibold truncate text-[11px]">{att.name}</p>
                                      <p className={`text-[10px] ${isMe ? 'text-blue-100' : 'text-slate-400'}`}>
                                        {formatAttachmentSize(att.size) || 'Fichier joint'}
                                      </p>
                                    </div>
                                  </div>

                                  <a
                                    href={getChatDownloadHref(att.url)}
                                    download={att.name}
                                    title="Télécharger"
                                    className={`p-1.5 rounded hover:bg-black/10 transition-colors shrink-0 ${
                                      isMe ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    <Download className="w-4 h-4" />
                                  </a>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Progression du téléversement */}
          {uploadingFile && uploadStatus && (
            <div className="px-4 py-2 bg-[#EAF2FC]/70 dark:bg-blue-950/30 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#172D4D] dark:text-slate-200">
                <span className="truncate font-medium">Téléversement : {uploadStatus.filename}</span>
                <span className="font-mono-num font-semibold shrink-0 ml-2">{uploadStatus.percent}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#3578C8] transition-all duration-150"
                  style={{ width: `${uploadStatus.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Aperçu des pièces jointes prêtes à l'envoi */}
          {attachments.length > 0 && (
            <div className="px-4 py-2 bg-slate-50 dark:bg-[#0E1626] border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
              <span className="text-xs font-medium text-slate-500 shrink-0">Pièces jointes ({attachments.length}):</span>
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 bg-white dark:bg-[#17243B] border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-lg text-xs shrink-0"
                >
                  <span className="truncate max-w-[140px] font-medium text-[#172D4D] dark:text-slate-200">
                    {att.name}
                  </span>
                  {att.size !== undefined && (
                    <span className="text-[10px] text-slate-400 shrink-0">
                      ({formatAttachmentSize(att.size)})
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    aria-label={`Retirer ${att.name}`}
                    className="text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Barre de saisie */}
          <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-white dark:bg-[#111C2E]">
            <label
              className={`p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#17243B] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors shrink-0 ${uploadingFile ? 'opacity-50 pointer-events-none' : ''}`}
              title="Joindre des fichiers (images, vidéos, JSON, documents — max. 1 Go par fichier)"
            >
              {uploadingFile ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#3578C8]" />
              ) : (
                <Paperclip className="w-4 h-4" />
              )}
              <input
                type="file"
                multiple
                onChange={handleFileAttach}
                disabled={uploadingFile}
                className="hidden"
              />
            </label>

            <input
              type="text"
              placeholder={`Envoyer un message ${selectedRecipient ? `à ${selectedRecipient.firstName}` : 'sur le canal général'}...`}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-[#17243B] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-[#172D4D] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#3578C8]"
            />

            <button
              type="submit"
              disabled={!canChat || sending || (!inputText.trim() && attachments.length === 0)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#3578C8] hover:bg-[#2b64a8] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Envoyer</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
