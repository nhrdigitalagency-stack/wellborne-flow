import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react';
import { Modal } from '../ui/Primitives';
import type { PaymentStatus, Task, UserPrivate } from '../../types';
import { formatDateFR, formatTimestampFR } from '../../utils/dateUtils';
import { sanitizeText } from '../../utils/taskUtils';

interface FinalValidationModalProps {
  open: boolean;
  task: Task | null;
  currentAdmin: UserPrivate | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onFinalize: (
    task: Task,
    decision: 'approved' | 'changes_requested',
    options: { paymentStatus?: PaymentStatus; reviewComment?: string }
  ) => Promise<void>;
}

export function FinalValidationModal({
  open,
  task,
  currentAdmin,
  onClose,
  onSuccess,
  onFinalize,
}: FinalValidationModalProps) {
  const [decision, setDecision] = useState<'approved' | 'changes_requested'>('approved');
  const [paymentChoice, setPaymentChoice] = useState<PaymentStatus | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open || !task) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (decision === 'approved' && !paymentChoice) {
      setErrorMsg('Veuillez sélectionner l’une des deux options : « Déjà payé / soldé » ou « Non soldé ».');
      return;
    }

    if (decision === 'changes_requested' && sanitizeText(reviewComment, 2000).length < 3) {
      setErrorMsg('Veuillez préciser les corrections attendues pour le collaborateur (au moins 3 caractères).');
      return;
    }

    setSubmitting(true);
    try {
      await onFinalize(task, decision, {
        paymentStatus: decision === 'approved' ? paymentChoice || 'unsettled' : undefined,
        reviewComment: sanitizeText(reviewComment, 2000),
      });
      onSuccess(
        decision === 'approved'
          ? `Tâche validée (2/2) et archivée comme « ${paymentChoice === 'settled' ? 'Déjà payé / soldé' : 'Non soldé'} ».`
          : 'Demande de corrections transmise au collaborateur.'
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Une erreur est survenue lors de la validation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="2ème Validation finale & Archivage (Administrateur)"
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Résumé de la tâche */}
        <div className="p-3.5 bg-[#F4F6FA] dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
          <div className="flex items-center justify-between text-xs text-[#667085] dark:text-slate-400">
            <span>{task.category || 'Opérations'}</span>
            <span>Échéance : {formatDateFR(task.dueAt)}</span>
          </div>
          <h3 className="text-base font-bold text-[#172D4D] dark:text-slate-100">{task.title}</h3>
          <p className="text-xs text-[#172D4D] dark:text-slate-300">
            Collaborateur responsable : <strong>{task.ownerName}</strong> ({task.source === 'mission' ? 'Mission attribuée' : 'Tâche personnelle'})
          </p>
        </div>

        {/* Bilan de la 1ère validation collaborateur */}
        <div className="p-3.5 bg-blue-50/70 dark:bg-[#13233A] border border-blue-200 dark:border-blue-900/50 rounded-lg text-xs space-y-1">
          <p className="font-semibold text-[#172D4D] dark:text-blue-100 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#3578C8] dark:text-blue-400" />
            1ère validation effectuée par : {task.firstValidatedByName || task.ownerName}
          </p>
          {task.firstValidatedAt && (
            <p className="text-[#667085] dark:text-slate-300">
              Validée le {formatTimestampFR(task.firstValidatedAt)}
            </p>
          )}
          {task.submissionNote && (
            <p className="text-[#172D4D] dark:text-slate-200 mt-1 italic whitespace-pre-wrap">
              « {task.submissionNote} »
            </p>
          )}
        </div>

        {/* Choix d'action : Approbation finale ou Demande de corrections */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#172D4D] dark:text-slate-200">
            Décision administrative
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDecision('approved');
                setErrorMsg(null);
              }}
              className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                decision === 'approved'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                  : 'bg-white dark:bg-[#111C2E] border-slate-200 dark:border-slate-700 text-[#667085] dark:text-slate-400'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              Valider (2/2) & Archiver
            </button>
            <button
              type="button"
              onClick={() => {
                setDecision('changes_requested');
                setErrorMsg(null);
              }}
              className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                decision === 'changes_requested'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 text-amber-800 dark:text-amber-300'
                  : 'bg-white dark:bg-[#111C2E] border-slate-200 dark:border-slate-700 text-[#667085] dark:text-slate-400'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              Demander des corrections
            </button>
          </div>
        </div>

        {/* 2 CASES À COCHER OBLIGATOIRES LORS DE LA VALIDATION FINALE */}
        {decision === 'approved' && (
          <div className="space-y-2.5 p-4 bg-slate-50 dark:bg-[#0D1524] border-2 border-slate-300 dark:border-slate-700 rounded-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#172D4D] dark:text-slate-100 uppercase tracking-wide">
                Statut financier du règlement <span className="text-[#DC4545]">*</span>
              </span>
              <span className="text-[11px] text-[#667085] dark:text-slate-400 italic">
                (Cochez l'un des deux choix)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Option 1: Déjà payé / soldé */}
              <label
                className={`relative flex items-start gap-3 p-3.5 rounded-lg border-2 cursor-pointer transition-all ${
                  paymentChoice === 'settled'
                    ? 'border-[#16A36A] bg-emerald-50/80 dark:bg-emerald-950/40 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C2E] hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  name="paymentChoice"
                  checked={paymentChoice === 'settled'}
                  onChange={() => {
                    setPaymentChoice('settled');
                    setErrorMsg(null);
                  }}
                  className="mt-0.5 w-4 h-4 accent-[#16A36A] text-[#16A36A] rounded cursor-pointer"
                />
                <div className="text-left">
                  <span className="block text-xs font-bold text-[#16A36A] dark:text-emerald-400">
                    Déjà payé / soldé
                  </span>
                  <span className="block text-[11px] text-[#667085] dark:text-slate-400 mt-0.5 leading-snug">
                    Règlement effectué. La tâche sera classée sous « Soldées ».
                  </span>
                </div>
              </label>

              {/* Option 2: Non soldé */}
              <label
                className={`relative flex items-start gap-3 p-3.5 rounded-lg border-2 cursor-pointer transition-all ${
                  paymentChoice === 'unsettled'
                    ? 'border-[#D97706] bg-amber-50/80 dark:bg-amber-950/40 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C2E] hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  name="paymentChoice"
                  checked={paymentChoice === 'unsettled'}
                  onChange={() => {
                    setPaymentChoice('unsettled');
                    setErrorMsg(null);
                  }}
                  className="mt-0.5 w-4 h-4 accent-[#D97706] text-[#D97706] rounded cursor-pointer"
                />
                <div className="text-left">
                  <span className="block text-xs font-bold text-[#D97706] dark:text-amber-400">
                    Non soldé
                  </span>
                  <span className="block text-[11px] text-[#667085] dark:text-slate-400 mt-0.5 leading-snug">
                    En attente de paiement. Notifiée chaque jour à 21h00 jusqu'au règlement.
                  </span>
                </div>
              </label>
            </div>
          </div>
        )}

        {/* Observation / Commentaire de révision */}
        <div>
          <label
            htmlFor="validation-comment"
            className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1"
          >
            Observation {decision === 'changes_requested' ? '(obligatoire)' : '(facultatif)'}
          </label>
          <textarea
            id="validation-comment"
            rows={3}
            maxLength={2000}
            required={decision === 'changes_requested'}
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder={
              decision === 'approved'
                ? 'Remarque pour le collaborateur ou référence de paiement…'
                : 'Précisez les points à corriger ou compléter…'
            }
            className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-xs font-medium text-[#172D4D] dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={submitting || (decision === 'approved' && !paymentChoice)}
            className={`px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
              decision === 'approved'
                ? 'bg-[#16A36A] hover:bg-[#138a59]'
                : 'bg-[#D97706] hover:bg-[#b45309]'
            }`}
          >
            {submitting
              ? 'Traitement…'
              : decision === 'approved'
              ? 'Confirmer la 2ème validation & archiver'
              : 'Transmettre la demande de corrections'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
