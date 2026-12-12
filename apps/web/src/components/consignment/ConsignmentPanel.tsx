import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CalendarClock, HandCoins, PackageOpen, Plus, Truck, Wallet, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  computeConsignmentLots,
  computeSupplierConsignmentSummaries,
  dueSettlements,
  settlementRemaining,
  validateSettlementPayment,
  validateSettlementSchedule,
  type SupplierConsignmentSummary,
} from '../../lib/consignment';
import { roundMoney } from '../../lib/calculations';
import { createId, formatCurrency, formatDateBR, formatNumber, getTodayISO } from '../../lib/formatters';
import type { ConsignmentSettlement, Supplier } from '../../types';
import { KpiCard } from '../ui/KpiCard';
import { DetailModal } from '../ui/DetailModal';
import { StatusBadge } from '../ui/StatusBadge';
import { ModalOverlay, MODAL_PANEL_SCROLL } from '../ui/ModalOverlay';

const PAYMENT_OPTIONS = [
  { value: 'pix', label: 'Pix' },
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'transferencia', label: 'Transferência' },
  { value: 'outro', label: 'Outro' },
];

const EMPTY_SUPPLIER: Supplier = {
  id: '',
  nome: '',
  telefone: '',
  observacao: '',
  ativo: true,
  atualizadoEm: '',
};

function settlementBadge(s: ConsignmentSettlement, today: string) {
  if (s.status === 'cancelado') return <StatusBadge label="Cancelado" variant="slate" />;
  if (s.status === 'pago') return <StatusBadge label="Pago" variant="emerald" />;
  if (s.dataPrevista < today) return <StatusBadge label="Atrasado" variant="rose" />;
  if (s.dataPrevista === today) return <StatusBadge label="Vence hoje" variant="amber" />;
  if (s.status === 'parcial') return <StatusBadge label="Parcial" variant="amber" />;
  return <StatusBadge label="Agendado" variant="blue" />;
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950/60">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`mt-0.5 tabular-nums ${strong ? 'font-extrabold' : 'font-bold'}`}>{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs">
      <span className="font-medium text-slate-600 dark:text-slate-300">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950';

type Dialog =
  | { kind: 'supplier'; supplier: Supplier }
  | { kind: 'schedule'; fornecedorId: string }
  | { kind: 'pay'; fornecedorId: string; settlement?: ConsignmentSettlement };

/**
 * Painel do consignado na tela de Fornecedores: quanto deve a cada fornecedor, o que
 * ainda está com o cliente, extrato e acertos (agendar, pagar, cancelar).
 */
export function ConsignmentPanel() {
  const { snapshot, saveSupplier, scheduleSettlement, paySettlement, cancelSettlement, isSaving } =
    useApp();
  const today = getTodayISO();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const summaries = useMemo(
    () =>
      computeSupplierConsignmentSummaries(
        snapshot.suppliers,
        snapshot.consignmentMoves,
        snapshot.settlements
      ),
    [snapshot.suppliers, snapshot.consignmentMoves, snapshot.settlements]
  );
  const totalDeve = roundMoney(summaries.reduce((s, x) => s + Math.max(0, x.deve), 0));
  const totalComigo = roundMoney(summaries.reduce((s, x) => s + x.valorComigo, 0));
  const due = dueSettlements(snapshot.settlements, today);
  const detail = summaries.find((s) => s.fornecedorId === detailId) ?? null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">Consignado</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            O que você pegou de cada fornecedor, o que vendeu e quanto falta repassar.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDialog({ kind: 'supplier', supplier: { ...EMPTY_SUPPLIER } })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
        >
          <Plus className="h-3.5 w-3.5" />
          Novo fornecedor
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <KpiCard
          label="A repassar"
          value={formatCurrency(totalDeve)}
          hint="Vendido e ainda não pago"
          icon={<HandCoins className="h-5 w-5" />}
          tone={totalDeve > 0 ? 'amber' : 'neutral'}
        />
        <KpiCard
          label="Consignado comigo"
          value={formatCurrency(totalComigo)}
          hint="Mercadoria ainda não vendida"
          icon={<PackageOpen className="h-5 w-5" />}
          tone="neutral"
        />
        <div className="col-span-2 sm:col-span-1">
          <KpiCard
            label="Acertos para hoje"
            value={String(due.length)}
            hint={due.length > 0 ? 'Hoje ou atrasados' : 'Nada vencendo'}
            icon={<CalendarClock className="h-5 w-5" />}
            tone={due.some((d) => d.dataPrevista < today) ? 'rose' : due.length > 0 ? 'amber' : 'neutral'}
          />
        </div>
      </div>

      {summaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40">
          Cadastre um fornecedor e registre uma retirada em Lançar &gt; Consignado.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {summaries.map((s) => (
            <button
              type="button"
              key={s.fornecedorId}
              onClick={() => setDetailId(s.fornecedorId)}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                  <Truck className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="truncate">{s.fornecedorNome}</span>
                </span>
                {s.proximoAcerto ? settlementBadge(s.proximoAcerto, today) : null}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <Stat label="Pegou" value={formatNumber(s.pegou)} />
                <Stat label="Vendeu" value={formatNumber(s.vendeu)} />
                <Stat label="Está comigo" value={formatNumber(s.comigo)} />
                <Stat label="Pago" value={formatCurrency(s.pago)} />
                <div className="col-span-2">
                  <Stat label="Deve" value={formatCurrency(s.deve)} strong />
                </div>
              </div>
              {s.proximoAcerto ? (
                <p className="mt-2 text-[11px] text-slate-500">
                  Próximo acerto: {formatDateBR(s.proximoAcerto.dataPrevista)} ·{' '}
                  {formatCurrency(settlementRemaining(s.proximoAcerto))}
                </p>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {detail ? (
        <SupplierStatement
          summary={detail}
          today={today}
          onClose={() => setDetailId(null)}
          onEdit={() => {
            const supplier = snapshot.suppliers.find((x) => x.id === detail.fornecedorId);
            if (supplier) setDialog({ kind: 'supplier', supplier });
          }}
          onSchedule={() => setDialog({ kind: 'schedule', fornecedorId: detail.fornecedorId })}
          onPay={(settlement) =>
            setDialog({ kind: 'pay', fornecedorId: detail.fornecedorId, settlement })
          }
          onCancel={(settlement) => {
            void cancelSettlement(settlement.id).catch(() => undefined);
          }}
          isSaving={isSaving}
        />
      ) : null}

      {dialog?.kind === 'supplier' ? (
        <SupplierFormModal
          initial={dialog.supplier}
          onClose={() => setDialog(null)}
          onSave={async (supplier) => {
            await saveSupplier(supplier);
            setDialog(null);
          }}
          isSaving={isSaving}
        />
      ) : null}

      {dialog?.kind === 'schedule' ? (
        <ScheduleModal
          summary={summaries.find((s) => s.fornecedorId === dialog.fornecedorId)!}
          onClose={() => setDialog(null)}
          onSave={async (input) => {
            await scheduleSettlement(input);
            setDialog(null);
          }}
          isSaving={isSaving}
        />
      ) : null}

      {dialog?.kind === 'pay' ? (
        <PayModal
          summary={summaries.find((s) => s.fornecedorId === dialog.fornecedorId)!}
          settlement={dialog.settlement}
          onClose={() => setDialog(null)}
          onSave={async (input) => {
            await paySettlement(input);
            setDialog(null);
          }}
          isSaving={isSaving}
        />
      ) : null}
    </section>
  );
}

function SupplierStatement({
  summary,
  today,
  onClose,
  onEdit,
  onSchedule,
  onPay,
  onCancel,
  isSaving,
}: {
  summary: SupplierConsignmentSummary;
  today: string;
  onClose: () => void;
  onEdit: () => void;
  onSchedule: () => void;
  onPay: (settlement?: ConsignmentSettlement) => void;
  onCancel: (settlement: ConsignmentSettlement) => void;
  isSaving: boolean;
}) {
  const { snapshot } = useApp();
  const id = summary.fornecedorId;

  const byProduct = useMemo(() => {
    const map = new Map<string, { nome: string; pegou: number; vendeu: number; devolveu: number; comigo: number; devido: number }>();
    for (const m of snapshot.consignmentMoves) {
      if (m.fornecedorId !== id) continue;
      const e = map.get(m.produtoId) ?? { nome: m.produtoNome, pegou: 0, vendeu: 0, devolveu: 0, comigo: 0, devido: 0 };
      if (m.tipo === 'retirada') e.pegou += m.quantidade;
      if (m.tipo === 'venda' || m.tipo === 'estorno') e.vendeu -= m.quantidade;
      if (m.tipo === 'devolucao') e.devolveu -= m.quantidade;
      e.comigo += m.quantidade;
      e.devido = roundMoney(e.devido + m.valorDevido);
      map.set(m.produtoId, e);
    }
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }, [snapshot.consignmentMoves, id]);

  const lots = useMemo(
    () => computeConsignmentLots(snapshot.consignmentMoves).filter((l) => l.fornecedorId === id && l.saldo > 0),
    [snapshot.consignmentMoves, id]
  );

  const timeline = useMemo(() => {
    type Row = { key: string; data: string; label: string; detail: string; valor?: number; badge?: ReactNode; settlement?: ConsignmentSettlement };
    const rows: Row[] = [];
    const grouped = new Map<string, { data: string; tipo: string; itens: string[]; valor: number }>();
    for (const m of snapshot.consignmentMoves) {
      if (m.fornecedorId !== id) continue;
      const key = `${m.tipo}:${m.registroId || m.id}`;
      const g = grouped.get(key) ?? { data: m.data, tipo: m.tipo, itens: [], valor: 0 };
      g.itens.push(`${formatNumber(Math.abs(m.quantidade))}x ${m.produtoNome}`);
      g.valor = roundMoney(g.valor + (m.tipo === 'retirada' ? m.quantidade * m.precoRepasse : m.valorDevido));
      grouped.set(key, g);
    }
    const labels: Record<string, string> = {
      retirada: 'Retirada',
      venda: 'Venda',
      devolucao: 'Devolução',
      ajuste: 'Ajuste',
      estorno: 'Estorno',
    };
    for (const [key, g] of grouped) {
      rows.push({
        key,
        data: g.data,
        label: labels[g.tipo] ?? g.tipo,
        detail: g.itens.join(', '),
        valor: g.tipo === 'devolucao' ? undefined : g.valor,
      });
    }
    for (const s of snapshot.settlements) {
      if (s.fornecedorId !== id) continue;
      rows.push({
        key: `acerto:${s.id}`,
        data: s.status === 'pago' && s.dataPagamento ? s.dataPagamento : s.dataPrevista,
        label: s.status === 'pago' ? 'Pagamento' : 'Acerto agendado',
        detail:
          s.status === 'pago'
            ? `${s.formaPagamento ? s.formaPagamento + ' · ' : ''}${s.observacao}`
            : `Pago ${formatCurrency(s.valorPago)} de ${formatCurrency(s.valorPrevisto)}${s.observacao ? ' · ' + s.observacao : ''}`,
        valor: s.status === 'pago' ? s.valorPago : s.valorPrevisto,
        badge: settlementBadge(s, today),
        settlement: s,
      });
    }
    return rows.sort((a, b) => (a.data === b.data ? 0 : a.data < b.data ? 1 : -1));
  }, [snapshot.consignmentMoves, snapshot.settlements, id, today]);

  return (
    <DetailModal
      open
      onClose={onClose}
      title={summary.fornecedorNome}
      subtitle="Extrato do consignado"
      badge={<StatusBadge label={`Deve ${formatCurrency(summary.deve)}`} variant={summary.deve > 0 ? 'amber' : 'emerald'} />}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-700"
          >
            Editar fornecedor
          </button>
          <button
            type="button"
            onClick={onSchedule}
            disabled={summary.deve - summary.agendado <= 0.01}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-40 dark:text-emerald-400"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Agendar acerto
          </button>
          <button
            type="button"
            onClick={() => onPay(undefined)}
            disabled={summary.deve <= 0.01}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
          >
            <Wallet className="h-3.5 w-3.5" />
            Registrar pagamento
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Pegou" value={formatNumber(summary.pegou)} />
          <Stat label="Vendeu" value={formatNumber(summary.vendeu)} />
          <Stat label="Devolveu" value={formatNumber(summary.devolveu)} />
          <Stat label="Está comigo" value={`${formatNumber(summary.comigo)} (${formatCurrency(summary.valorComigo)})`} />
          <Stat label="Pago" value={formatCurrency(summary.pago)} />
          <Stat label="Deve" value={formatCurrency(summary.deve)} strong />
        </div>

        <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Por produto</p>
          {byProduct.length === 0 ? (
            <p className="text-slate-500">Nenhuma retirada ainda.</p>
          ) : (
            <table className="w-full text-left">
              <thead className="text-[11px] text-slate-500">
                <tr>
                  <th className="py-1 font-medium">Produto</th>
                  <th className="py-1 text-right font-medium">Pegou</th>
                  <th className="py-1 text-right font-medium">Vendeu</th>
                  <th className="py-1 text-right font-medium">Comigo</th>
                  <th className="py-1 text-right font-medium">Devido</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {byProduct.map((p) => (
                  <tr key={p.nome} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5 pr-2">{p.nome}</td>
                    <td className="py-1.5 text-right">{formatNumber(p.pegou)}</td>
                    <td className="py-1.5 text-right">{formatNumber(p.vendeu)}</td>
                    <td className="py-1.5 text-right">{formatNumber(p.comigo)}</td>
                    <td className="py-1.5 text-right font-semibold">{formatCurrency(p.devido)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {lots.length > 0 ? (
            <p className="mt-2 text-[11px] text-slate-500">
              Lotes com saldo:{' '}
              {lots
                .map((l) => `${formatNumber(l.saldo)}x ${l.produtoNome} a ${formatCurrency(l.precoRepasse)} (${formatDateBR(l.data)})`)
                .join(' · ')}
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Movimentos e acertos</p>
          {timeline.length === 0 ? (
            <p className="text-slate-500">Sem movimentos.</p>
          ) : (
            <div className="space-y-2">
              {timeline.map((row) => (
                <div key={row.key} className="rounded-lg bg-slate-50/80 p-2.5 dark:bg-slate-950/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-semibold">
                      {formatDateBR(row.data)} · {row.label}
                      {row.badge}
                    </span>
                    {row.valor !== undefined ? (
                      <span className="font-bold tabular-nums">{formatCurrency(row.valor)}</span>
                    ) : null}
                  </div>
                  {row.detail ? <p className="mt-1 text-[11px] text-slate-500">{row.detail}</p> : null}
                  {row.settlement && settlementRemaining(row.settlement) > 0 ? (
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => onPay(row.settlement)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                      >
                        Marcar como pago
                      </button>
                      {row.settlement.valorPago <= 0 ? (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => onCancel(row.settlement!)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          Cancelar
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DetailModal>
  );
}

function ModalShell({
  title,
  onClose,
  onSubmit,
  children,
  submitLabel,
  isSaving,
  error,
}: {
  title: string;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
  submitLabel: string;
  isSaving: boolean;
  error: string | null;
}) {
  return (
    <ModalOverlay onClose={onClose} zClassName="z-[60]">
      <form
        onSubmit={onSubmit}
        className={`${MODAL_PANEL_SCROLL} w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
        {error ? (
          <div role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
            {error}
          </div>
        ) : null}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-700">
            Voltar
          </button>
          <button type="submit" disabled={isSaving} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {submitLabel}
          </button>
        </div>
      </form>
    </ModalOverlay>
  );
}

function SupplierFormModal({
  initial,
  onClose,
  onSave,
  isSaving,
}: {
  initial: Supplier;
  onClose: () => void;
  onSave: (s: Supplier) => Promise<void>;
  isSaving: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell
      title={initial.id ? 'Editar fornecedor' : 'Novo fornecedor'}
      onClose={onClose}
      isSaving={isSaving}
      error={error}
      submitLabel="Salvar"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        onSave(draft).catch((err) => setError(err instanceof Error ? err.message : 'Erro ao salvar.'));
      }}
    >
      <Field label="Nome">
        <input required autoFocus value={draft.nome} onChange={(e) => setDraft({ ...draft, nome: e.target.value })} placeholder="Ex: Distribuidora Boa Safra" className={inputClass} />
      </Field>
      <Field label="Telefone / WhatsApp">
        <input value={draft.telefone} onChange={(e) => setDraft({ ...draft, telefone: e.target.value })} className={inputClass} />
      </Field>
      <Field label="Observação">
        <input value={draft.observacao} onChange={(e) => setDraft({ ...draft, observacao: e.target.value })} className={inputClass} />
      </Field>
    </ModalShell>
  );
}

function ScheduleModal({
  summary,
  onClose,
  onSave,
  isSaving,
}: {
  summary: SupplierConsignmentSummary;
  onClose: () => void;
  onSave: (input: { id: string; fornecedorId: string; dataPrevista: string; valorPrevisto: number; observacao: string }) => Promise<void>;
  isSaving: boolean;
}) {
  const livre = roundMoney(summary.deve - summary.agendado);
  const idRef = useRef(createId('acerto'));
  const [data, setData] = useState(getTodayISO());
  const [valor, setValor] = useState(livre);
  const [obs, setObs] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell
      title={`Agendar acerto · ${summary.fornecedorNome}`}
      onClose={onClose}
      isSaving={isSaving}
      error={error}
      submitLabel="Agendar"
      onSubmit={(e) => {
        e.preventDefault();
        const msg = validateSettlementSchedule(summary, valor);
        if (msg) return setError(msg);
        setError(null);
        onSave({ id: idRef.current, fornecedorId: summary.fornecedorId, dataPrevista: data, valorPrevisto: valor, observacao: obs }).catch(
          (err) => setError(err instanceof Error ? err.message : 'Erro ao agendar.')
        );
      }}
    >
      <p className="text-xs text-slate-500">
        Deve {formatCurrency(summary.deve)}; {formatCurrency(livre)} ainda sem data marcada.
      </p>
      <Field label="Data do pagamento">
        <input type="date" required value={data} onChange={(e) => setData(e.target.value)} className={inputClass} />
      </Field>
      <Field label="Valor (R$)">
        <input type="number" min="0.01" step="0.01" required value={valor} onChange={(e) => setValor(Number(e.target.value))} className={inputClass} />
      </Field>
      <Field label="Observação">
        <input value={obs} onChange={(e) => setObs(e.target.value)} className={inputClass} />
      </Field>
    </ModalShell>
  );
}

function PayModal({
  summary,
  settlement,
  onClose,
  onSave,
  isSaving,
}: {
  summary: SupplierConsignmentSummary;
  settlement?: ConsignmentSettlement;
  onClose: () => void;
  onSave: (input: { id: string; fornecedorId: string; valorPago: number; dataPagamento: string; formaPagamento: string; observacao: string }) => Promise<void>;
  isSaving: boolean;
}) {
  const idRef = useRef(settlement?.id ?? createId('pgto'));
  const pagoAntes = settlement?.valorPago ?? 0;
  const [valorAgora, setValorAgora] = useState(
    settlement ? settlementRemaining(settlement) : Math.max(0, summary.deve)
  );
  const [data, setData] = useState(getTodayISO());
  const [forma, setForma] = useState(settlement?.formaPagamento || 'pix');
  const [obs, setObs] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell
      title={`Pagar ${summary.fornecedorNome}`}
      onClose={onClose}
      isSaving={isSaving}
      error={error}
      submitLabel="Registrar pagamento"
      onSubmit={(e) => {
        e.preventDefault();
        const total = roundMoney(pagoAntes + valorAgora);
        const msg = validateSettlementPayment(summary, total, pagoAntes);
        if (msg) return setError(msg);
        setError(null);
        onSave({ id: idRef.current, fornecedorId: summary.fornecedorId, valorPago: total, dataPagamento: data, formaPagamento: forma, observacao: obs }).catch(
          (err) => setError(err instanceof Error ? err.message : 'Erro ao registrar pagamento.')
        );
      }}
    >
      <p className="text-xs text-slate-500">
        {settlement
          ? `Acerto de ${formatDateBR(settlement.dataPrevista)}: ${formatCurrency(settlement.valorPrevisto)}${pagoAntes > 0 ? `, já pago ${formatCurrency(pagoAntes)}` : ''}.`
          : `Deve ${formatCurrency(summary.deve)} a este fornecedor.`}
      </p>
      <Field label="Valor pago agora (R$)">
        <input type="number" min="0.01" step="0.01" required value={valorAgora} onChange={(e) => setValorAgora(Number(e.target.value))} className={inputClass} />
      </Field>
      <Field label="Data do pagamento">
        <input type="date" required value={data} onChange={(e) => setData(e.target.value)} className={inputClass} />
      </Field>
      <Field label="Forma de pagamento">
        <select value={forma} onChange={(e) => setForma(e.target.value)} className={inputClass}>
          {PAYMENT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Observação">
        <input value={obs} onChange={(e) => setObs(e.target.value)} className={inputClass} />
      </Field>
    </ModalShell>
  );
}
