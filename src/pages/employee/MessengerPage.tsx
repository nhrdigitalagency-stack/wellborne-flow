import React, { useEffect, useState, useRef } from 'react';
import { 
  Send, 
  Paperclip, 
  Users, 
  MessageSquare, 
  Search, 
  Image as ImageIcon, 
  FileText, 
  Video, 
  Download, 
  Trash2, 
  CheckCheck,
  Shield,
  Briefcase
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { sendChatMessage, subscribeChatMessages, fileToChatAttachment } from '../../services/chat/chatService';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../services/firebase/config';
import type { ChatMessage, ChatAttachment, UserPrivate } from '../../types';

export function MessengerPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [colleagues, setColleagues] = useState<UserPrivate[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('general');
  const [selectedRecipient, setSelectedRecipient] = useState<UserPrivate | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [sending, setSending] = useState(false);

  const filteredMessages = React.useMemo(() => {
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

  // Charger les collaborateurs de l'entreprise
  useEffect(() => {
    async function loadColleagues() {
      try {
        const q = query(collection(db, 'users'), where('accountStatus', '==', 'active'));
        const snap = await getDocs(q);
        const list = snap.docs.map((d) => d.data() as UserPrivate);
        // Exclure l'utilisateur actuel
        setColleagues(list.filter((c) => c.uid !== profile?.uid));
      } catch (err) {
        console.error('Erreur chargement collaborateurs:', err);
      }
    }
    if (profile?.uid) {
      loadColleagues();
    }
  }, [profile?.uid]);

  // S'abonner aux messages du canal sélectionné
  useEffect(() => {
    const unsubscribe = subscribeChatMessages(
      selectedChannelId,
      (data) => setMessages(data),
      (err) => {
        console.error('Erreur flux chat:', err);
      }
    );
    return () => unsubscribe();
  }, [selectedChannelId]);

  // Auto-scroll vers le bas
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Sélectionner un canal ou un DM
  const handleSelectGeneral = () => {
    setSelectedChannelId('general');
    setSelectedRecipient(null);
  };

  const handleSelectDirectMessage = (colleague: UserPrivate) => {
    if (!profile) return;
    setSelectedRecipient(colleague);
    // Créer un ID de canal unique et trié entre les deux UIDs
    const sortedIds = [profile.uid, colleague.uid].sort();
    const dmChannelId = `dm_${sortedIds[0]}_${sortedIds[1]}`;
    setSelectedChannelId(dmChannelId);
  };

  // Gestion des fichiers joints
  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingFile(true);
    try {
      const newAtts: ChatAttachment[] = [];
      for (let i = 0; i < files.length; i++) {
        const att = await fileToChatAttachment(files[i]);
        newAtts.push(att);
      }
      setAttachments((prev) => [...prev, ...newAtts]);
      showToast(`${newAtts.length} fichier(s) joint(s).`);
    } catch {
      showToast('Erreur lors du chargement des fichiers.', 'error');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  // Envoyer le message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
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
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l’envoi du message.', 'error');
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
          Discutez en temps réel avec vos collaborateurs, échangez des directives et partagez des fichiers de tous types.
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

            {filteredColleagues.map((colleague) => {
              const isSelected = selectedRecipient?.uid === colleague.uid;
              return (
                <button
                  key={colleague.uid}
                  onClick={() => handleSelectDirectMessage(colleague)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#3578C8] text-white shadow-xs'
                      : 'text-[#172D4D] dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="relative shrink-0">
                    {colleague.photoURL ? (
                      <img
                        src={colleague.photoURL}
                        alt={`${colleague.firstName} ${colleague.lastName}`}
                        className="w-8 h-8 rounded-full object-cover border border-slate-300 dark:border-slate-600"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#EAF2FC] dark:bg-blue-950 text-[#3578C8] dark:text-blue-300 font-bold flex items-center justify-center text-xs">
                        {colleague.firstName[0]}
                        {colleague.lastName[0]}
                      </div>
                    )}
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
            })}
          </div>
        </div>

        {/* Zone de conversation */}
        <div className="lg:col-span-3 flex flex-col justify-between bg-white dark:bg-[#111C2E]">
          {/* Header de la conversation */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {selectedRecipient ? (
                <>
                  <div className="relative">
                    {selectedRecipient.photoURL ? (
                      <img
                        src={selectedRecipient.photoURL}
                        alt=""
                        className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#EAF2FC] dark:bg-blue-950 text-[#3578C8] font-bold flex items-center justify-center text-sm">
                        {selectedRecipient.firstName[0]}
                        {selectedRecipient.lastName[0]}
                      </div>
                    )}
                    <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-[#111C2E] rounded-full" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#172D4D] dark:text-slate-100">
                      {selectedRecipient.firstName} {selectedRecipient.lastName}
                    </h2>
                    <p className="text-xs text-[#667085] dark:text-slate-400">
                      {selectedRecipient.position || selectedRecipient.department || 'Collaborateur'} • En ligne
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
              placeholder="Rechercher dans les messages ou fichiers joints (ex: pdf, image, nom...)"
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
                const timeStr = msg.createdAt?.toDate
                  ? msg.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : 'À l’instant';

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    {msg.senderPhotoURL ? (
                      <img
                        src={msg.senderPhotoURL}
                        alt=""
                        className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 mt-1"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#EAF2FC] dark:bg-blue-950 text-[#3578C8] font-bold flex items-center justify-center text-xs shrink-0 mt-1">
                        {msg.senderName?.[0] || 'U'}
                      </div>
                    )}

                    <div className={`max-w-[75%] space-y-1.5 ${isMe ? 'items-end' : 'items-start'}`}>
                      <div className={`flex items-center gap-2 text-[11px] ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <span className="font-semibold text-[#172D4D] dark:text-slate-200">
                          {isMe ? 'Moi' : msg.senderName}
                        </span>
                        <span className="text-slate-400">{timeStr}</span>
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
                                        alt=""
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
                                        {att.size ? `${(att.size / 1024).toFixed(1)} Ko` : 'Fichier joint'}
                                      </p>
                                    </div>
                                  </div>

                                  <a
                                    href={att.url}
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

          {/* Aperçu des pièces jointes prêtes à l'envoi */}
          {attachments.length > 0 && (
            <div className="px-4 py-2 bg-slate-50 dark:bg-[#0E1626] border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
              <span className="text-xs font-medium text-slate-500 shrink-0">Pièces jointes ({attachments.length}):</span>
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 bg-white dark:bg-[#17243B] border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-lg text-xs shrink-0"
                >
                  <span className="truncate max-w-[120px] font-medium text-[#172D4D] dark:text-slate-200">
                    {att.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    className="text-slate-400 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Barre de saisie */}
          <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-white dark:bg-[#111C2E]">
            <label className={`p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#17243B] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors shrink-0 ${uploadingFile ? 'opacity-50 pointer-events-none' : ''}`} title="Joindre des fichiers (images, vidéos, JSONs, documents...)">
              <Paperclip className="w-4 h-4" />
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
              disabled={sending || (!inputText.trim() && attachments.length === 0)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#3578C8] hover:bg-[#2b64a8] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors disabled:opacity-50 disabled:cursor-pointer shrink-0"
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
