import React, { useState } from 'react';
import { Download, FileText, Paperclip, Trash2, Video } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export const MAX_ATTACHMENTS_COUNT = 10;
export const MAX_ATTACHMENTS_BYTES = 650 * 1024; // ~650 Ko bruts (< 900 Ko en base64)

export interface TaskAttachmentItem {
  id: string;
  name: string;
  url: string;
  type: string;
  size?: number;
}

interface TaskAttachmentsProps {
  attachments: TaskAttachmentItem[];
  onChange?: (attachments: TaskAttachmentItem[]) => void;
  editable?: boolean;
  label?: string;
}

export function fileToAttachmentItem(file: File): Promise<TaskAttachmentItem> {
  if (file.size > MAX_ATTACHMENTS_BYTES) {
    return Promise.reject(
      new Error(
        `Le fichier « ${file.name} » (${Math.round(file.size / 1024)} Ko) dépasse la limite de 650 Ko.`
      )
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
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

export function TaskAttachments({
  attachments = [],
  onChange,
  editable = true,
  label = 'Fichiers joints',
}: TaskAttachmentsProps) {
  const { showToast } = useToast();
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      if (attachments.length + files.length > MAX_ATTACHMENTS_COUNT) {
        showToast(
          `Maximum ${MAX_ATTACHMENTS_COUNT} pièces jointes par élément.`,
          'error'
        );
        return;
      }

      const newItems: TaskAttachmentItem[] = [];
      let runningBytes = attachments.reduce((sum, a) => sum + (a.size || 0), 0);

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (runningBytes + file.size > MAX_ATTACHMENTS_BYTES) {
          showToast(
            `La taille cumulée des fichiers ne peut pas dépasser 650 Ko (« ${file.name} » ignoré).`,
            'error'
          );
          continue;
        }
        const item = await fileToAttachmentItem(file);
        runningBytes += file.size;
        newItems.push(item);
      }

      if (newItems.length > 0) {
        onChange?.([...attachments, ...newItems]);
        showToast(`${newItems.length} fichier(s) joint(s) avec succès.`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors du chargement des fichiers joints.',
        'error'
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRemove = (id: string) => {
    onChange?.(attachments.filter((a) => a.id !== id));
  };

  const formatSize = (bytes?: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200">
            {label} ({attachments.length})
          </span>
          {editable && (
            <span className="text-[11px] text-[#667085] dark:text-slate-400">
              Images, PDF, JSON, vidéos ou documents (max. 10 fichiers, 650 Ko au total)
            </span>
          )}
        </div>
        {editable && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#3578C8] dark:text-blue-400 bg-[#EAF2FC] dark:bg-blue-950/50 hover:bg-[#dce9fa] dark:hover:bg-blue-950 rounded-lg cursor-pointer transition-colors shrink-0">
            <Paperclip className="w-3.5 h-3.5" />
            <span>{uploading ? 'Ajout…' : 'Joindre des fichiers'}</span>
            <input
              type="file"
              multiple
              onChange={handleFileChange}
              disabled={uploading}
              className="hidden"
            />
          </label>
        )}
      </div>

      {attachments.length === 0 ? (
        <p className="text-xs text-[#667085] dark:text-slate-400 italic">
          Aucun fichier joint.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {attachments.map((att) => {
            const isImage = att.type.startsWith('image/');
            const isVideo = att.type.startsWith('video/');

            return (
              <div
                key={att.id}
                className="flex items-center justify-between gap-3 p-3 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700/80 rounded-lg group"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {isImage ? (
                    <img
                      src={att.url}
                      alt={att.name}
                      className="w-10 h-10 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : isVideo ? (
                    <div className="w-10 h-10 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-500 shrink-0">
                      <Video className="w-5 h-5" />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#172D4D] dark:text-slate-100 truncate">
                      {att.name}
                    </p>
                    <p className="text-[11px] text-[#667085] dark:text-slate-400">
                      {formatSize(att.size)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={att.url}
                    download={att.name}
                    title="Télécharger"
                    className="p-1.5 text-[#667085] dark:text-slate-400 hover:text-[#3578C8] dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => handleRemove(att.id)}
                      title="Supprimer la pièce jointe"
                      className="p-1.5 text-[#667085] dark:text-slate-400 hover:text-[#DC4545] dark:hover:text-red-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
