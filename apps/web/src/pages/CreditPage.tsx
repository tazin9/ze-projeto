import { useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, MessageCircle, Search, Wallet, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildWhatsAppReminderUrl,
  computeInstallmentStatus,
  roundMoney,
} from '../lib/calculations';
import { formatCurrency, formatDateBR, formatNumber, getTodayISO } from '../lib/formatters';
import type { CreditInstallment } from '../types';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { CityBadge } from '../components/ui/CityBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { DetailModal } from '../components/ui/DetailModal';
import { filterInstallmentsByCity, resolveInstallmentCityName } from '../lib/cities';

type StatusFilter = 'open' | 'Atrasado' | 'Pago' | 'all';

export function CreditPage() {
  const { snapshot, settings, payInstallment, isSaving, activeCity, activeCityConfig } = useApp();
  const [filter, setFilter] = useState<StatusFilter>('open');
  const [search, setSearch] = useState('');
  const [payingTarget, setPayingTarget] = useState<CreditInstallment | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payDate, setPayDate] = useState<string>(() => getTodayISO());
  const [detailInst, setDetailInst] = useState<
    (CreditInstallment & { computedStatus: string; remaining: number }) | null
  >(null);

  const todayISO = getTodayISO();
  const activeCityName = activeCityConfig?.nome ?? activeCity;

  const saleById = useMemo(
    () => new Map(snapshot.sales.map((s) => [s.id, s])),
    [snapshot.sales]
  );

  const scopedInstallments = useMemo(
    () => filterInstallmentsByCity(snapshot.installments, snapshot.sales, activeCity, snapshot.cities),
    [snapshot.installments, snapshot.sales, activeCity, snapshot.cities]
  );

  const enriched = useMemo(() => {
    return scopedInstallments
      .map((inst) => {
        const computedStatus = computeInstallmentStatus(inst, todayISO);
        const remaining = roundMoney(Math.max(0, inst.valorPrevisto - inst.valorPago));
        return { ...inst, computedStatus, remaining };
      })
      .sort((a, b) => a.dataPrevista.localeCompare(b.dataPrevista));
  }, [scopedInstallments, todayISO]);

  const summary = useMemo(() => {
    let openTotal = 0;
    let overdueTotal = 0;
    let next7DaysTotal = 0;

    const d7 = new Date();
    d7.setDate(d7.getDate() + 7);
    const limit7ISO = `${d7.getFullYear()}-${String(d7.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(d7.getDate()).padStart(2, '0')}`;

    for (const item of enriched) {
      if (item.computedStatus === 'Pago') continue;
      openTotal = roundMoney(openTotal + item.remaining);
      if (item.computedStatus === 'Atrasado') {
        overdueTotal = roundMoney(overdueTotal + item.remaining);
      } else if (item.dataPrevista <= limit7ISO) {
        next7DaysTotal = roundMoney(next7DaysTotal + item.remaining);
      }
    }

    return { openTotal, overdueTotal, next7DaysTotal };
  }, [enriched]);

  const visibleList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((item) => {
      if (filter === 'open' && item.computedStatus === 'Pago') return false;
      if (filter === 'Atrasado' && item.computedStatus !== 'Atrasado') return false;
      if (filter === 'Pago' && item.computedStatus !== 'Pago') return false;
      if (q && !item.clienteNome.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [enriched, filter, search]);

  function openPayModal(inst: CreditInstallment & { remaining: number }) {
    setPayingTarget(inst);
    setPayAmount(inst.remaining);
    setPayDate(getTodayISO());
  }

  async function handleConfirmPayment(e: FormEvent) {
    e.preventDefault();
    if (!payingTarget || payAmount <= 0) return;
    await payInstallment(payingTarget.id, payAmount, payDate);
    setPayingTarget(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          {activeCity === 'all'
            ? 'Controle de Fiado'
            : `Controle de Fiado — ${activeCityName}`}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {activeCity === 'all'
            ? 'Acompanhe parcelas previstas de todas as cidades, registre pagamentos e envie lembretes.'
            : `Parcelas e cobranças isoladas da frente ${activeCityName}.`}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Total em Aberto"
          value={formatCurrency(summary.openTotal)}
          icon={<Wallet className="h-5 w-5" />}
          tone="amber"
        />
        <KpiCard
          label="Vencido (Em Atraso)"
          value={formatCurrency(summary.overdueTotal)}
          icon={<Wallet className="h-5 w-5" />}
          tone={summary.overdueTotal > 0 ? 'rose' : 'emerald'}
        />
        <KpiCard
          label="Vence nos Próximos 7 Dias"
          value={formatCurrency(summary.next7DaysTotal)}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="neutral"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              ['open', 'Em Aberto'],
              ['Atrasado', 'Atrasados'],
              ['Pago', 'Quitados'],
              ['all', 'Todos'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                filter === val
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por cliente..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
      </div>

      {visibleList.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6" />}
          title="Nenhuma parcela encontrada"
          description="Não há registros de fiado para o filtro selecionado."
        />
      ) : (
        <div className="space-y-3">
          {visibleList.map((inst) => {
            const whatsappUrl = buildWhatsAppReminderUrl(
              inst.clienteTelefone,
              inst.clienteNome,
              inst.remaining,
              inst.dataPrevista,
              settings.companyName
            );
            const badgeVariant =
              inst.computedStatus === 'Pago'
                ? 'emerald'
                : inst.computedStatus === 'Atrasado'
                ? 'rose'
                : inst.computedStatus === 'Parcial'
                ? 'amber'
                : 'slate';

            return (
              <div
                key={inst.id}
                onClick={() => setDetailInst(inst)}
                className="flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-emerald-300 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {inst.clienteNome}
                    </h3>
                    {activeCity === 'all' ? (
                      <CityBadge
                        city={resolveInstallmentCityName(inst, saleById, snapshot.cities)}
                        cities={snapshot.cities}
                        compact
                      />
                    ) : null}
                    <StatusBadge label={inst.computedStatus} variant={badgeVariant} />
                    <span className="text-[11px] text-slate-400">
                      Parcela {inst.numeroParcela}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Vencimento: <strong>{formatDateBR(inst.dataPrevista)}</strong> · Previsto:{' '}
                    {formatCurrency(inst.valorPrevisto)} · Pago:{' '}
                    {formatCurrency(inst.valorPago)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <div className="mr-2 text-left sm:text-right">
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">
                      Restante
                    </p>
                    <p className="text-base font-extrabold tabular-nums text-slate-900 dark:text-slate-50">
                      {formatCurrency(inst.remaining)}
                    </p>
                  </div>

                  {inst.computedStatus !== 'Pago' ? (
                    <>
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Lembrar
                      </a>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPayModal(inst);
                        }}
                        className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                      >
                        Registrar Pagamento
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Pago em {formatDateBR(inst.dataPagamento)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {payingTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmPayment}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold">Receber Pagamento — {payingTarget.clienteNome}</h2>
              <button
                type="button"
                onClick={() => setPayingTarget(null)}
                aria-label="Fechar"
                className="rounded-lg p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-medium">Valor Recebido Agora (R$)</label>
                <input
                  type="number"
                  min="0.01"
                  max={roundMoney(payingTarget.valorPrevisto - payingTarget.valorPago)}
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Você pode informar um valor parcial ou o saldo completo.
                </p>
              </div>

              <div>
                <label className="font-medium">Data do Recebimento</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Confirmar Recebimento
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <DetailModal
        open={Boolean(detailInst)}
        onClose={() => setDetailInst(null)}
        title={detailInst?.clienteNome ?? ''}
        subtitle={
          detailInst
            ? `Parcela ${detailInst.numeroParcela} · Vencimento ${formatDateBR(
                detailInst.dataPrevista
              )}`
            : undefined
        }
        badge={
          detailInst ? (
            <StatusBadge
              label={detailInst.computedStatus}
              variant={
                detailInst.computedStatus === 'Pago'
                  ? 'emerald'
                  : detailInst.computedStatus === 'Atrasado'
                  ? 'rose'
                  : detailInst.computedStatus === 'Parcial'
                  ? 'amber'
                  : 'slate'
              }
            />
          ) : null
        }
        footer={
          detailInst && detailInst.computedStatus !== 'Pago' ? (
            <>
              <a
                href={buildWhatsAppReminderUrl(
                  detailInst.clienteTelefone,
                  detailInst.clienteNome,
                  detailInst.remaining,
                  detailInst.dataPrevista,
                  settings.companyName
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Lembrar no WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  const target = detailInst;
                  setDetailInst(null);
                  openPayModal(target);
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Registrar Pagamento
              </button>
            </>
          ) : null
        }
      >
        {detailInst ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Previsto</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(detailInst.valorPrevisto)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Pago</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(detailInst.valorPago)}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/80 p-3 dark:bg-amber-950/40">
                <p className="text-[11px] text-amber-800 dark:text-amber-300">Restante</p>
                <p className="mt-1 font-bold tabular-nums text-amber-800 dark:text-amber-300">
                  {formatCurrency(detailInst.remaining)}
                </p>
              </div>
            </div>

            {detailInst.clienteTelefone ? (
              <p className="text-xs text-slate-500">
                Telefone / WhatsApp: <strong>{detailInst.clienteTelefone}</strong>
              </p>
            ) : null}

            <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
              <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                Itens da Venda Vinculada
              </p>
              <ul className="space-y-1">
                {snapshot.saleItems
                  .filter((si) => si.vendaId === detailInst.vendaId)
                  .map((si) => (
                    <li key={si.id} className="flex justify-between">
                      <span>
                        {formatNumber(si.quantidade)}x {si.itemNome}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(si.subtotal)}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        ) : null}
      </DetailModal>
    </div>
  );
}
