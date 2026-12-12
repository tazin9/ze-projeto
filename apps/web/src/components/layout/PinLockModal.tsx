import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export function PinLockModal() {
  const { isPinLocked, unlockWithPin, isLoading, errorMessage, updateSettings } = useApp();
  const [pinInput, setPinInput] = useState('');

  if (!isPinLocked) return null;

  // O backend bloqueia temporariamente após várias tentativas erradas (o PIN salvo não é apagado)
  const isTemporarilyBlocked = Boolean(errorMessage && errorMessage.startsWith('Muitas tentativas'));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pinInput.trim()) return;
    await unlockWithPin(pinInput.trim());
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-lock-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2
          id="pin-lock-title"
          className="mt-4 text-center text-lg font-bold text-slate-900 dark:text-slate-50"
        >
          Acesso Protegido
        </h2>
        <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
          Informe o PIN configurado no Google Apps Script para acessar os dados da empresa.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="pin-unlock-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              PIN de Acesso
            </label>
            <input
              id="pin-unlock-input"
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••••"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-center text-lg tracking-widest text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {errorMessage && isTemporarilyBlocked ? (
            <div
              role="alert"
              className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              <p className="font-semibold">Acesso temporariamente bloqueado</p>
              <p className="mt-0.5">{errorMessage}</p>
            </div>
          ) : errorMessage ? (
            <p
              role="alert"
              className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {errorMessage}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={isLoading || !pinInput.trim()}
            className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {isLoading ? 'Validando...' : 'Desbloquear'}
          </button>

          <button
            type="button"
            onClick={() => void updateSettings({ mode: 'demo' })}
            className="w-full rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Voltar para o Modo Demo
          </button>
        </form>
      </div>
    </div>
  );
}
