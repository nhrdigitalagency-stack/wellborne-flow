import React, { useMemo, useState } from 'react';
import { Briefcase, Loader2, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  createClientRecord,
  generateStructuredTaskCode,
  normalizeClientCode,
  suggestClientCode,
} from '../../services/clients/clientService';

interface ClientSelectorFieldProps {
  clientId: string | null;
  clientName: string | null;
  clientCode: string | null;
  codeValue: string;
  prefix?: 'WB' | 'MS';
  dateISO?: string;
  disabled?: boolean;
  onClientChange: (next: {
    clientId: string | null;
    clientName: string | null;
    clientCode: string | null;
  }) => void;
  onCodeChange: (nextCode: string) => void;
}

export function ClientSelectorField({
  clientId,
  clientName,
  clientCode,
  codeValue,
  prefix = 'WB',
  dateISO,
  disabled = false,
  onClientChange,
  onCodeChange,
}: ClientSelectorFieldProps) {
  const { profile } = useAuth();
  const { clients } = useWorkspace();
  const { showToast } = useToast();

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newCodeEdited, setNewCodeEdited] = useState(false);
  const [newSector, setNewSector] = useState('');
  const [savingClient, setSavingClient] = useState(false);

  const sortedClients = useMemo(
    () => [...clients].sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [clients]
  );

  const handleSelectChange = (selectedId: string) => {
    if (!selectedId) {
      onClientChange({ clientId: null, clientName: null, clientCode: null });
      onCodeChange(
        generateStructuredTaskCode({ clientCode: null, prefix, dateISO })
      );
      return;
    }
    const found = sortedClients.find((c) => c.id === selectedId);
    if (!found) return;
    onClientChange({
      clientId: found.id,
      clientName: found.name,
      clientCode: found.code,
    });
    onCodeChange(
      generateStructuredTaskCode({ clientCode: found.code, prefix, dateISO })
    );
  };

  const handleRegenerateCode = () => {
    onCodeChange(
      generateStructuredTaskCode({
        clientCode: clientCode || null,
        prefix,
        dateISO,
      })
    );
  };

  const handleCreateClient = async () => {
    if (!profile) return;
    const cleanName = newName.trim();
    if (!cleanName) {
      showToast('Veuillez saisir le nom du client.', 'error');
      return;
    }
    setSavingClient(true);
    try {
      const created = await createClientRecord(profile, {
        name: cleanName,
        code: newCode.trim() || suggestClientCode(cleanName),
        sector: newSector.trim(),
      });
      onClientChange({
        clientId: created.id,
        clientName: created.name,
        clientCode: created.code,
      });
      onCodeChange(
        generateStructuredTaskCode({ clientCode: created.code, prefix, dateISO })
      );
      setNewName('');
      setNewCode('');
      setNewCodeEdited(false);
      setNewSector('');
      setCreating(false);
      showToast(`Client « ${created.name} » (${created.code}) ajouté au répertoire.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible d’ajouter le client.',
        'error'
      );
    } finally {
      setSavingClient(false);
    }
  };

  const codeLabel = prefix === 'MS' ? 'Code mission' : 'Code tâche';

  return (
    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A]/70 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-[#3578C8] dark:text-blue-400" />
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-[#172D4D] dark:text-slate-100">
              Codification & Client concerné
            </h2>
            <p className="text-[11px] text-[#667085] dark:text-slate-400">
              Identifiez immédiatement pour quel client ou dossier interne ce travail est réalisé.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#3578C8] dark:text-blue-300 bg-[#EAF2FC] dark:bg-[#172A45] rounded-lg hover:bg-[#dcebfa] dark:hover:bg-[#1E3A5F] cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          {creating ? 'Fermer' : 'Nouveau client'}
        </button>
      </div>

      {creating && (
        <div className="p-3.5 rounded-lg bg-white dark:bg-[#111C2E] border border-[#3578C8]/30 dark:border-blue-500/30 space-y-3">
          <p className="text-xs font-semibold text-[#172D4D] dark:text-slate-100">
            Ajouter un nouveau client au répertoire partagé
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label
                htmlFor="new-client-name"
                className="block text-[11px] font-semibold text-[#667085] dark:text-slate-400 mb-1"
              >
                Nom du client / entreprise *
              </label>
              <input
                id="new-client-name"
                type="text"
                maxLength={120}
                value={newName}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewName(val);
                  if (!newCodeEdited) {
                    setNewCode(val.trim() ? suggestClientCode(val) : '');
                  }
                }}
                placeholder="Ex. MTN Cameroon"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-3">
              <label
                htmlFor="new-client-code"
                className="block text-[11px] font-semibold text-[#667085] dark:text-slate-400 mb-1"
              >
                Code court (2-12 car.)
              </label>
              <input
                id="new-client-code"
                type="text"
                maxLength={12}
                value={newCode}
                onChange={(e) => {
                  setNewCodeEdited(true);
                  setNewCode(e.target.value.toUpperCase());
                }}
                placeholder="Ex. MTN"
                className="w-full px-3 py-2 text-xs font-mono-num uppercase bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-4">
              <label
                htmlFor="new-client-sector"
                className="block text-[11px] font-semibold text-[#667085] dark:text-slate-400 mb-1"
              >
                Secteur (optionnel)
              </label>
              <input
                id="new-client-sector"
                type="text"
                maxLength={80}
                value={newSector}
                onChange={(e) => setNewSector(e.target.value)}
                placeholder="Ex. Télécoms, Banque…"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-3 py-1.5 text-xs font-medium text-[#667085] dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={savingClient || !newName.trim()}
              onClick={handleCreateClient}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#172D4D] dark:bg-[#3578C8] rounded-lg hover:bg-[#1e3a63] dark:hover:bg-[#2a63a8] cursor-pointer disabled:opacity-50"
            >
              {savingClient && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Enregistrer ce client
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
        <div className="sm:col-span-7">
          <label
            htmlFor="client-select"
            className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5"
          >
            Client associé
          </label>
          <select
            id="client-select"
            disabled={disabled}
            value={clientId || ''}
            onChange={(e) => handleSelectChange(e.target.value)}
            className="w-full px-3 py-2.5 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
          >
            <option value="">Travail interne WELLBORNE (sans client externe)</option>
            {sortedClients.map((c) => (
              <option key={c.id} value={c.id}>
                [{c.code}] {c.name}
                {c.sector ? ` — ${c.sector}` : ''}
              </option>
            ))}
          </select>
          {clientName && clientCode && !sortedClients.some((c) => c.id === clientId) && (
            <p className="text-[11px] text-[#667085] dark:text-slate-400 mt-1">
              Client actuel : <strong>{clientName}</strong> ({clientCode})
            </p>
          )}
        </div>

        <div className="sm:col-span-5">
          <label
            htmlFor="structured-code-input"
            className="block text-xs font-semibold text-[#172D4D] dark:text-slate-200 mb-1.5"
          >
            {codeLabel} *
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="structured-code-input"
              type="text"
              maxLength={40}
              disabled={disabled}
              value={codeValue}
              onChange={(e) => onCodeChange(e.target.value.toUpperCase())}
              onBlur={() => {
                if (!codeValue.trim()) {
                  handleRegenerateCode();
                } else {
                  onCodeChange(codeValue.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '-'));
                }
              }}
              placeholder={`${prefix}-${clientCode ? normalizeClientCode(clientCode) : 'INT'}-2612-XXXX`}
              className="flex-1 min-w-0 px-3 py-2.5 text-sm font-mono-num font-semibold uppercase bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg text-[#172D4D] dark:text-slate-100"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={handleRegenerateCode}
              title="Régénérer un code unique"
              aria-label="Régénérer un code unique"
              className="p-2.5 bg-white dark:bg-[#111C2E] border border-slate-300 dark:border-slate-700 rounded-lg text-[#667085] dark:text-slate-300 hover:text-[#172D4D] dark:hover:text-white cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
