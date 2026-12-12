import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  FileText,
  Loader2,
  MapPin,
  PackagePlus,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  addDaysToISO,
  buildPresetInstallmentSchedule,
  MONEY_TOLERANCE,
  roundMoney,
  validateInstallmentPlan,
} from '../lib/calculations';
import { createId, formatCurrency, formatDateBR, getTodayISO } from '../lib/formatters';
import { compressImageFile, type CompressedImage } from '../lib/imageUtils';
import { CITY_COLOR_META, findCityById, findCityConfig, resolveCityId } from '../lib/cities';
import type { EntryOrigin, PaymentMethod, Product, StockSource } from '../types';
import {
  applySaleToStock,
  computeConsignedStockByProduct,
  computeConsignmentLots,
  planSaleLineStock,
} from '../lib/consignment';
import { ConsignmentEntryForm } from '../components/consignment/ConsignmentEntryForm';
import { StatusBadge } from '../components/ui/StatusBadge';
import { CityBadge } from '../components/ui/CityBadge';
import { ModalOverlay, MODAL_PANEL_SCROLL } from '../components/ui/ModalOverlay';

interface DraftLine {
  key: string;
  tipo: 'produto' | 'cesta';
  itemId: string;
  itemNome: string;
  quantidade: number;
  valorUnitario: number;
  confidence?: number;
  rawName?: string;
  isUnmatched?: boolean;
  /** Venda: de qual estoque sai (padrão: consignado primeiro). */
  estoqueOrigem?: StockSource;
  fornecedorId?: string;
}

type EntryMode = 'venda' | 'compra' | 'consignado';

interface DraftInstallment {
  key: string;
  presetDays: number | 'custom';
  dataPrevista: string;
  valorPrevisto: number;
}

const PRESET_DAY_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: 'Hoje' },
  { value: 30, label: '30 dias' },
  { value: 60, label: '60 dias' },
  { value: 90, label: '90 dias' },
  { value: 120, label: '120 dias' },
  { value: 150, label: '150 dias' },
  { value: 180, label: '180 dias' },
];

export function EntryPage() {
  const {
    snapshot,
    settings,
    activeCity,
    extractFromImage,
    recordSale,
    recordPurchase,
    saveProduct,
    isSaving,
    setActiveTab,
  } = useApp();

  const [mode, setMode] = useState<EntryMode>('venda');
  const [origin, setOrigin] = useState<EntryOrigin>('foto');
  const [date, setDate] = useState<string>(() => getTodayISO());
  const [partyName, setPartyName] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [cityId, setCityId] = useState<string>(() => (activeCity !== 'all' ? activeCity : ''));
  const [cityTouchedManually, setCityTouchedManually] = useState(false);
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [installmentCount, setInstallmentCount] = useState<number>(1);
  const [firstDueDays, setFirstDueDays] = useState<number>(0);
  const [initialPaid, setInitialPaid] = useState<number>(0);
  const [notes, setNotes] = useState('');

  const [photo, setPhoto] = useState<CompressedImage | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [ocrDone, setOcrDone] = useState(false);

  const [lines, setLines] = useState<DraftLine[]>([]);

  // Idempotência: id do lançamento gerado uma vez por formulário e reaproveitado em
  // reenvios (erro de rede, retry); só é renovado após sucesso ou limpeza do formulário.
  const pendingEntryIdRef = useRef<string | null>(null);
  // Guarda síncrona contra duplo clique/duplo submit enquanto um envio está em andamento.
  const submittingRef = useRef(false);

  const [installments, setInstallments] = useState<DraftInstallment[]>([
    { key: 'inst_1', presetDays: 0, dataPrevista: getTodayISO(), valorPrevisto: 0 },
  ]);
  const [hasCustomInstallments, setHasCustomInstallments] = useState(false);

  const [quickModalLineKey, setQuickModalLineKey] = useState<string | null>(null);
  const [quickDraft, setQuickDraft] = useState<{
    nome: string;
    categoria: string;
    unidade: string;
    custo: number;
    precoVenda: number;
    estoqueMinimo: number;
  } | null>(null);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);

  const [openSections, setOpenSections] = useState({
    photo: false,
    details: true,
    schedule: true,
    items: true,
  });

  function toggleSection(key: keyof typeof openSections) {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const activeProducts = useMemo(
    () => snapshot.products.filter((p) => p.ativo),
    [snapshot.products]
  );
  const activeBaskets = useMemo(
    () => snapshot.baskets.filter((b) => b.ativo),
    [snapshot.baskets]
  );
  const activeCities = useMemo(
    () => snapshot.cities.filter((c) => c.ativa),
    [snapshot.cities]
  );

  const selectedCityObj = useMemo(
    () => findCityById(cityId, snapshot.cities),
    [cityId, snapshot.cities]
  );

  const clientCatalog = useMemo(() => {
    const map = new Map<
      string,
      { id: string; nome: string; telefone: string; cidadeId: string; cidade: string }
    >();
    for (const c of snapshot.clients) {
      const k = `id:${c.id}`;
      const cCityId = resolveCityId(c.cidadeId, c.cidade, snapshot.cities);
      const cCityObj = findCityById(cCityId, snapshot.cities);
      map.set(k, {
        id: c.id,
        nome: c.nome.trim(),
        telefone: c.telefone,
        cidadeId: cCityId,
        cidade: cCityObj?.nome ?? c.cidade,
      });
    }
    const nameCitySeen = new Set(
      Array.from(map.values()).map((c) => `${c.nome.toLowerCase()}::${c.cidadeId}`)
    );
    for (const s of snapshot.sales) {
      const cleanName = s.clienteNome.trim();
      const lower = cleanName.toLowerCase();
      if (!lower || lower === 'consumidor final' || lower === 'cliente avulso') continue;
      if (s.clienteId && map.has(`id:${s.clienteId}`)) continue;
      const sCityId = resolveCityId(s.cidadeId, s.cidade, snapshot.cities);
      const sig = `${lower}::${sCityId}`;
      if (nameCitySeen.has(sig)) continue;
      nameCitySeen.add(sig);
      const sCityObj = findCityById(sCityId, snapshot.cities);
      map.set(`sale:${sig}`, {
        id: s.clienteId || '',
        nome: cleanName,
        telefone: s.clienteTelefone || '',
        cidadeId: sCityId,
        cidade: sCityObj?.nome ?? s.cidade,
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (activeCity !== 'all') {
        const aMatch = a.cidadeId === activeCity ? 0 : 1;
        const bMatch = b.cidadeId === activeCity ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
      }
      return a.nome.localeCompare(b.nome);
    });
  }, [snapshot.clients, snapshot.sales, snapshot.cities, activeCity]);

  const matchingClients = useMemo(() => {
    if (mode !== 'venda') return [];
    const q = partyName.trim().toLowerCase();
    const list = q
      ? clientCatalog.filter(
          (c) =>
            c.nome.toLowerCase().includes(q) ||
            c.cidade.toLowerCase().includes(q)
        )
      : clientCatalog;
    return list.slice(0, 6);
  }, [clientCatalog, mode, partyName]);

  useEffect(() => {
    if (cityTouchedManually) return;
    setCityId(activeCity !== 'all' ? activeCity : '');
  }, [activeCity, cityTouchedManually]);

  const totalAmount = useMemo(
    // Soma dos subtotais já arredondados, igual ao Code.gs/modo demo (evita diferença de centavos
    // entre o saldo mostrado aqui e o saldo usado para validar as parcelas).
    () => roundMoney(lines.reduce((s, l) => s + roundMoney(l.quantidade * l.valorUnitario), 0)),
    [lines]
  );

  useEffect(() => {
    if (mode !== 'venda' || hasCustomInstallments) return;
    const remaining = Math.max(0, roundMoney(totalAmount - initialPaid));
    const generated = buildPresetInstallmentSchedule(
      date,
      installmentCount,
      firstDueDays,
      remaining
    );
    setInstallments(
      generated.map((g, idx) => ({
        key: `auto_${idx}_${g.presetDays}`,
        presetDays: g.presetDays,
        dataPrevista: g.dataPrevista,
        valorPrevisto: g.valorPrevisto,
      }))
    );
  }, [mode, totalAmount, initialPaid, date, installmentCount, firstDueDays, hasCustomInstallments]);

  // Aviso ao vivo quando a soma das parcelas não fecha com o saldo (total − entrada).
  const installmentsGap = useMemo(() => {
    const saldo = roundMoney(Math.max(0, totalAmount - initialPaid));
    if (saldo <= MONEY_TOLERANCE) return null;
    const soma = roundMoney(installments.reduce((acc, inst) => acc + roundMoney(inst.valorPrevisto || 0), 0));
    return Math.abs(soma - saldo) > MONEY_TOLERANCE + 1e-9 ? { soma, saldo } : null;
  }, [installments, totalAmount, initialPaid]);

  // Estoque consignado por produto (para mostrar disponibilidade e escolher a origem na venda).
  const consignedByProduct = useMemo(
    () => computeConsignedStockByProduct(snapshot.consignmentMoves),
    [snapshot.consignmentMoves]
  );

  /** Fornecedores com consignado relevante para a linha (produto ou componentes da cesta). */
  function lineSuppliers(line: DraftLine) {
    const ids =
      line.tipo === 'produto'
        ? [line.itemId]
        : snapshot.basketItems.filter((bi) => bi.cestaId === line.itemId).map((bi) => bi.produtoId);
    const map = new Map<string, string>();
    for (const id of ids) {
      for (const f of consignedByProduct.get(id)?.porFornecedor ?? []) map.set(f.fornecedorId, f.fornecedorNome);
    }
    return [...map.entries()].map(([id, nome]) => ({ id, nome }));
  }

  // Simula a baixa da venda (consignado primeiro, depois próprio) para mostrar de onde sai
  // cada linha e o lucro real estimado, com as mesmas regras do Code.gs.
  const salePreview = useMemo(() => {
    if (mode !== 'venda') return null;
    const valid = lines.filter((l) => l.itemId && l.quantidade > 0);
    const productsById = new Map(snapshot.products.map((p) => [p.id, p]));
    const lots = computeConsignmentLots(snapshot.consignmentMoves);
    const perLine = new Map<string, { consignado: number; proprio: number; fornecedores: string[] }>();
    for (const l of valid) {
      const plan = planSaleLineStock(
        { tipo: l.tipo, itemId: l.itemId, quantidade: l.quantidade, estoqueOrigem: l.estoqueOrigem, fornecedorId: l.fornecedorId },
        productsById,
        snapshot.basketItems,
        lots
      );
      const consignado = plan.draws.reduce((s, d) => s + d.consignado.reduce((a, c) => a + c.quantidade, 0), 0);
      const proprio = plan.draws.reduce((s, d) => s + d.doProprio, 0);
      const fornecedores = [...new Set(plan.draws.flatMap((d) => d.consignado.map((c) => c.lot.fornecedorNome)))];
      perLine.set(l.key, { consignado, proprio, fornecedores });
    }
    let custoTotal = 0;
    try {
      custoTotal = applySaleToStock(
        snapshot.products,
        valid.map((l) => ({
          tipo: l.tipo,
          itemId: l.itemId,
          itemNome: l.itemNome,
          quantidade: l.quantidade,
          precoUnitario: l.valorUnitario,
          estoqueOrigem: l.estoqueOrigem === 'fornecedor' && !l.fornecedorId ? 'auto' : l.estoqueOrigem,
          fornecedorId: l.fornecedorId,
        })),
        snapshot.basketItems,
        snapshot.consignmentMoves,
        { vendaId: 'preview', data: date, timestampISO: date },
        () => 'preview'
      ).custoTotal;
    } catch {
      custoTotal = 0;
    }
    return { perLine, custoTotal };
  }, [mode, lines, snapshot.products, snapshot.basketItems, snapshot.consignmentMoves, date]);

  const estimatedProfit = useMemo(() => {
    if (mode !== 'venda' || !salePreview) return 0;
    return roundMoney(totalAmount - salePreview.custoTotal);
  }, [mode, salePreview, totalAmount]);

  function switchMode(nextMode: EntryMode) {
    pendingEntryIdRef.current = null;
    setMode(nextMode);
    setOcrDone(false);
    setOcrError(null);
    setLines([]);
  }

  function resolveCityFromPartyOrOcr(rawPartyName: string, rawOcrCity?: string) {
    const matchedCity = findCityConfig(rawOcrCity, activeCities);
    if (matchedCity) {
      setCityId(matchedCity.id);
      return;
    }
    const clientMatch = clientCatalog.find(
      (c) =>
        c.nome.toLowerCase() === rawPartyName.trim().toLowerCase() &&
        (!cityId || !c.cidadeId || c.cidadeId === cityId)
    );
    if (clientMatch) {
      if (clientMatch.id) setSelectedClientId(clientMatch.id);
      if (clientMatch.cidadeId) setCityId(clientMatch.cidadeId);
    }
  }

  function applyClientSuggestion(client: {
    id: string;
    nome: string;
    telefone: string;
    cidadeId: string;
    cidade: string;
  }) {
    setSelectedClientId(client.id);
    setPartyName(client.nome);
    if (client.telefone) setPartyPhone(client.telefone);
    if (client.cidadeId) {
      setCityId(client.cidadeId);
      setCityTouchedManually(true);
      setFormError(null);
    }
    setShowClientSuggestions(false);
  }

  async function processPhotoFile(file: File) {
    // Nova foto substitui o conteúdo do formulário: trata como um novo lançamento.
    pendingEntryIdRef.current = null;
    setOcrError(null);
    setFormError(null);
    setIsExtracting(true);
    setOcrDone(false);
    try {
      const compressed = await compressImageFile(file);
      setPhoto(compressed);
      setOrigin('foto');
      const result = await extractFromImage(
        mode === 'compra' ? 'compra' : 'venda',
        compressed.base64,
        compressed.mimeType
      );
      setDate(result.date || getTodayISO());
      setPartyName(result.partyName || '');
      setPartyPhone(result.partyPhone || '');
      setNotes(result.notes || '');
      if (mode === 'venda') {
        setPaymentMethod(result.paymentMethod || 'pix');
        setInitialPaid(result.paidAmount || 0);
        resolveCityFromPartyOrOcr(result.partyName || '', result.city);
      }

      const mappedLines: DraftLine[] = result.items.map((item, idx) => {
        const matchedProd = snapshot.products.find((p) => p.id === item.matchedId);
        const matchedBasket = snapshot.baskets.find((b) => b.id === item.matchedId);
        const isNovo =
          item.matchedType === 'novo' || (!matchedProd && !matchedBasket);
        const tipo: 'produto' | 'cesta' =
          mode === 'compra'
            ? 'produto'
            : matchedBasket
            ? 'cesta'
            : 'produto';
        const resolvedId = isNovo
          ? ''
          : tipo === 'cesta'
          ? matchedBasket?.id ?? ''
          : matchedProd?.id ?? '';
        const resolvedName = isNovo
          ? item.rawName
          : tipo === 'cesta'
          ? matchedBasket?.nome ?? item.rawName
          : matchedProd?.nome ?? item.rawName;

        return {
          key: `ocr_${idx}_${Date.now()}`,
          tipo,
          itemId: resolvedId,
          itemNome: resolvedName,
          quantidade: Math.max(0.01, item.quantity || 1),
          valorUnitario: Math.max(0, item.unitPrice || 0),
          confidence: item.confidence,
          rawName: item.rawName,
          isUnmatched: isNovo,
        };
      });

      if (mappedLines.length > 0) {
        setLines(mappedLines);
      }

      if (result.dueDates && result.dueDates.length > 0) {
        setHasCustomInstallments(true);
        setInstallmentCount(result.dueDates.length);
        setFirstDueDays(30);
        setInstallments(
          result.dueDates.map((d, idx) => ({
            key: `inst_${idx}_${Date.now()}`,
            presetDays: 'custom',
            dataPrevista: d.date || getTodayISO(),
            valorPrevisto: roundMoney(d.amount || 0),
          }))
        );
      }
      setOcrDone(true);
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : 'Não foi possível ler a imagem.'
      );
    } finally {
      setIsExtracting(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processPhotoFile(file);
    }
  }

  async function handleDemoSimulateOcr() {
    pendingEntryIdRef.current = null;
    setOcrError(null);
    setFormError(null);
    setIsExtracting(true);
    try {
      const result = await extractFromImage(mode === 'compra' ? 'compra' : 'venda', '', 'image/jpeg');
      setOrigin('foto');
      setDate(result.date || getTodayISO());
      setPartyName(result.partyName || '');
      setPartyPhone(result.partyPhone || '');
      setNotes(result.notes || '');
      if (mode === 'venda') {
        setPaymentMethod(result.paymentMethod);
        setInitialPaid(result.paidAmount || 0);
        resolveCityFromPartyOrOcr(result.partyName || '', result.city);
      }
      setLines(
        result.items.map((item, idx) => {
          const isNovo = item.matchedType === 'novo' || !item.matchedId;
          return {
            key: `sim_${idx}_${Date.now()}`,
            tipo: item.matchedType === 'cesta' && mode === 'venda' ? 'cesta' : 'produto',
            itemId: isNovo ? '' : item.matchedId,
            itemNome: item.rawName,
            quantidade: item.quantity,
            valorUnitario: item.unitPrice,
            confidence: item.confidence,
            rawName: item.rawName,
            isUnmatched: isNovo,
          };
        })
      );
      if (result.dueDates.length > 0) {
        setHasCustomInstallments(true);
        setInstallmentCount(result.dueDates.length);
        setFirstDueDays(30);
        setInstallments(
          result.dueDates.map((d, idx) => ({
            key: `sim_i_${idx}`,
            presetDays: 'custom',
            dataPrevista: d.date,
            valorPrevisto: d.amount,
          }))
        );
      }
      setOcrDone(true);
    } finally {
      setIsExtracting(false);
    }
  }

  function addLine() {
    const defaultBasket = mode === 'venda' ? activeBaskets[0] : undefined;
    const defaultProd = activeProducts[0];
    if (defaultBasket) {
      setLines((prev) => [
        ...prev,
        {
          key: `l_${Date.now()}_${prev.length}`,
          tipo: 'cesta',
          itemId: defaultBasket.id,
          itemNome: defaultBasket.nome,
          quantidade: 1,
          valorUnitario: defaultBasket.precoVenda,
        },
      ]);
      return;
    }
    if (defaultProd) {
      setLines((prev) => [
        ...prev,
        {
          key: `l_${Date.now()}_${prev.length}`,
          tipo: 'produto',
          itemId: defaultProd.id,
          itemNome: defaultProd.nome,
          quantidade: 1,
          valorUnitario:
            mode === 'venda' ? defaultProd.precoVenda : defaultProd.ultimoCusto,
        },
      ]);
    }
  }

  function updateLineSelection(key: string, encodedValue: string) {
    if (!encodedValue || !encodedValue.includes(':')) {
      setLines((prev) =>
        prev.map((line) =>
          line.key === key ? { ...line, itemId: '', isUnmatched: true } : line
        )
      );
      return;
    }
    const [tipo, id] = encodedValue.split(':') as ['produto' | 'cesta', string];
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        if (tipo === 'cesta') {
          const b = activeBaskets.find((item) => item.id === id);
          if (!b) return line;
          return {
            ...line,
            tipo: 'cesta',
            itemId: b.id,
            itemNome: b.nome,
            valorUnitario: b.precoVenda,
            isUnmatched: false,
          };
        }
        const p = activeProducts.find((item) => item.id === id);
        if (!p) return line;
        return {
          ...line,
          tipo: 'produto',
          itemId: p.id,
          itemNome: p.nome,
          valorUnitario: mode === 'venda' ? p.precoVenda : p.ultimoCusto || p.custoMedio,
          isUnmatched: false,
        };
      })
    );
  }

  function openQuickProductModal(line?: DraftLine) {
    const unitVal = line?.valorUnitario ?? 0;
    const estCost =
      mode === 'compra' ? unitVal : roundMoney(unitVal * 0.7);
    const estSale =
      mode === 'venda' ? unitVal : roundMoney(unitVal * 1.35);

    setQuickModalLineKey(line?.key ?? null);
    setQuickDraft({
      nome: line?.rawName || '',
      categoria: 'Mercearia',
      unidade: 'un',
      custo: estCost,
      precoVenda: estSale,
      estoqueMinimo: 5,
    });
  }

  async function handleQuickCreateProduct(e: FormEvent) {
    e.preventDefault();
    if (!quickDraft || !quickDraft.nome.trim()) return;
    setIsCreatingProduct(true);
    try {
      const newProd: Product = {
        id: createId('prod'),
        nome: quickDraft.nome.trim(),
        categoria: quickDraft.categoria.trim() || 'Mercearia',
        unidade: quickDraft.unidade.trim() || 'un',
        estoqueAtual: 0,
        estoqueMinimo: Math.max(0, quickDraft.estoqueMinimo),
        custoMedio: Math.max(0, roundMoney(quickDraft.custo)),
        ultimoCusto: Math.max(0, roundMoney(quickDraft.custo)),
        precoVenda: Math.max(0, roundMoney(quickDraft.precoVenda)),
        ativo: true,
        atualizadoEm: getTodayISO(),
      };

      await saveProduct(newProd);

      if (quickModalLineKey) {
        setLines((prev) =>
          prev.map((l) =>
            l.key === quickModalLineKey
              ? {
                  ...l,
                  tipo: 'produto',
                  itemId: newProd.id,
                  itemNome: newProd.nome,
                  valorUnitario:
                    l.valorUnitario > 0
                      ? l.valorUnitario
                      : mode === 'venda'
                      ? newProd.precoVenda
                      : newProd.ultimoCusto,
                  isUnmatched: false,
                }
              : l
          )
        );
      } else {
        setLines((prev) => [
          ...prev,
          {
            key: `l_${Date.now()}_${prev.length}`,
            tipo: 'produto',
            itemId: newProd.id,
            itemNome: newProd.nome,
            quantidade: 1,
            valorUnitario:
              mode === 'venda' ? newProd.precoVenda : newProd.ultimoCusto,
            isUnmatched: false,
          },
        ]);
      }

      setQuickDraft(null);
      setQuickModalLineKey(null);
    } finally {
      setIsCreatingProduct(false);
    }
  }

  function addInstallmentRow() {
    setHasCustomInstallments(true);
    const pendingTotal = Math.max(0, roundMoney(totalAmount - initialPaid));
    const currentSum = installments.reduce((s, i) => s + i.valorPrevisto, 0);
    const remaining = Math.max(0, roundMoney(pendingTotal - currentSum));
    const nextDays = (installments.length + 1) * 30;
    setInstallments((prev) => [
      ...prev,
      {
        key: `inst_${Date.now()}_${prev.length}`,
        presetDays: PRESET_DAY_OPTIONS.some((o) => o.value === nextDays) ? nextDays : 'custom',
        dataPrevista: addDaysToISO(date, nextDays),
        valorPrevisto: remaining,
      },
    ]);
  }

  function applySchedulePreset(nextCount: number, nextFirstDays: number) {
    setHasCustomInstallments(false);
    setInstallmentCount(nextCount);
    setFirstDueDays(nextFirstDays);
    const remaining = Math.max(0, roundMoney(totalAmount - initialPaid));
    const generated = buildPresetInstallmentSchedule(
      date,
      nextCount,
      nextFirstDays,
      remaining
    );
    setInstallments(
      generated.map((g, idx) => ({
        key: `sched_${idx}_${Date.now()}`,
        presetDays: g.presetDays,
        dataPrevista: g.dataPrevista,
        valorPrevisto: g.valorPrevisto,
      }))
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (lines.some((l) => !l.itemId)) {
      const msg = 'Associe ou cadastre todos os itens novos antes de salvar o lançamento.';
      setOcrError(msg);
      setFormError(msg);
      return;
    }
    const validLines = lines.filter((l) => l.itemId && l.quantidade > 0);
    if (validLines.length === 0) return;

    if (mode === 'venda' && !cityId) {
      setOpenSections((prev) => ({ ...prev, details: true }));
      setFormError('Selecione a cidade desta venda antes de salvar.');
      return;
    }

    // Parcelas da venda: calculadas e validadas ANTES de enviar (mesma regra do Code.gs).
    const isFiado = paymentMethod === 'fiado';
    let cleanInstallments: Array<{ dataPrevista: string; valorPrevisto: number }> = [];
    if (mode === 'venda') {
      if (isFiado && initialPaid < 0) {
        setFormError('A entrada paga na hora não pode ser negativa.');
        return;
      }
      const pending = roundMoney(Math.max(0, totalAmount - initialPaid));
      if (isFiado && pending > 0.01) {
        if (installments.some((inst) => !(inst.valorPrevisto > 0))) {
          setOpenSections((prev) => ({ ...prev, schedule: true }));
          setFormError('Cada parcela precisa ter valor maior que zero. Ajuste ou remova a parcela zerada.');
          return;
        }
        cleanInstallments = installments.map((inst) => ({
          dataPrevista: inst.dataPrevista,
          valorPrevisto: inst.valorPrevisto,
        }));
        if (cleanInstallments.length === 0) {
          cleanInstallments = buildPresetInstallmentSchedule(
            date,
            installmentCount,
            firstDueDays || 30,
            pending
          ).map((inst) => ({
            dataPrevista: inst.dataPrevista,
            valorPrevisto: inst.valorPrevisto,
          }));
        }
        const installmentsError = validateInstallmentPlan(
          totalAmount,
          Math.min(totalAmount, initialPaid),
          cleanInstallments
        );
        if (installmentsError) {
          setOpenSections((prev) => ({ ...prev, schedule: true }));
          setFormError(installmentsError);
          return;
        }
      }
    }

    if (submittingRef.current) return;
    submittingRef.current = true;
    if (!pendingEntryIdRef.current) {
      pendingEntryIdRef.current = createId(mode === 'venda' ? 'vnd' : 'comp');
    }
    const entryId = pendingEntryIdRef.current;

    try {
      if (mode === 'compra') {
        await recordPurchase({
          id: entryId,
          data: date,
          fornecedor: partyName.trim() || 'Fornecedor avulso',
          observacao: notes.trim(),
          origem: origin,
          photoBase64: photo?.base64,
          photoMimeType: photo?.mimeType,
          items: validLines.map((l) => ({
            produtoId: l.itemId,
            produtoNome: l.itemNome,
            quantidade: l.quantidade,
            custoUnitario: l.valorUnitario,
          })),
        });
      } else {
        const scheduleNoteParts: string[] = [];
        if (installmentCount > 1 || firstDueDays > 0) {
          const daysLabel = installments
            .map((inst) =>
              inst.presetDays === 'custom'
                ? formatDateBR(inst.dataPrevista)
                : inst.presetDays === 0
                ? 'Hoje'
                : `${inst.presetDays}d`
            )
            .join('/');
          scheduleNoteParts.push(`${installments.length}x (${daysLabel})`);
        }
        const combinedNotes = [notes.trim(), ...scheduleNoteParts]
          .filter(Boolean)
          .join(' | ');

        await recordSale({
          id: entryId,
          data: date,
          clienteId: selectedClientId || undefined,
          clienteNome: partyName.trim() || 'Consumidor Final',
          clienteTelefone: partyPhone.trim(),
          cidadeId: cityId,
          cidade: selectedCityObj?.nome ?? '',
          formaPagamento: paymentMethod,
          valorPagoInicial: isFiado ? initialPaid : totalAmount,
          observacao: combinedNotes,
          origem: origin,
          photoBase64: photo?.base64,
          photoMimeType: photo?.mimeType,
          items: validLines.map((l) => ({
            tipo: l.tipo,
            itemId: l.itemId,
            itemNome: l.itemNome,
            quantidade: l.quantidade,
            precoUnitario: l.valorUnitario,
            estoqueOrigem: l.estoqueOrigem ?? 'auto',
            fornecedorId: l.estoqueOrigem === 'fornecedor' ? l.fornecedorId : undefined,
          })),
          parcelas: cleanInstallments,
        });
      }
    } catch {
      // Erro já exibido pelo AppContext; mantém o mesmo id para o reenvio ser idempotente.
      return;
    } finally {
      submittingRef.current = false;
    }

    pendingEntryIdRef.current = null;
    setActiveTab('history');
  }

  return (
    <div className="space-y-6 pb-40 lg:pb-24">
      {/* Header & Mode Switch */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            Novo Lançamento
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Envie a foto da anotação manual para leitura automática ou preencha direto.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => switchMode('venda')}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              mode === 'venda'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Nova Venda
          </button>
          <button
            type="button"
            onClick={() => switchMode('compra')}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              mode === 'compra'
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Nova Compra (Estoque)
          </button>
          <button
            type="button"
            onClick={() => switchMode('consignado')}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              mode === 'consignado'
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Consignado
          </button>
        </div>
      </div>

      {mode === 'consignado' ? (
        <ConsignmentEntryForm />
      ) : (
      <>

      {/* Photo Upload / AI Extraction Card (Sanfona) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          aria-expanded={openSections.photo || isExtracting || ocrDone}
          onClick={() => toggleSection('photo')}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
              Leitura por Foto (IA)
            </span>
            {photo ? (
              <StatusBadge label="Foto anexada" variant="emerald" />
            ) : (
              <StatusBadge label="Opcional" variant="slate" />
            )}
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
              openSections.photo || isExtracting || ocrDone ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openSections.photo || isExtracting || ocrDone ? (
          <div className="border-t border-slate-100 p-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {settings.mode === 'demo'
                  ? 'No Modo Demo você pode enviar uma foto ou simular a extração automática.'
                  : 'A foto é lida pelo Gemini e arquivada na pasta Comprovantes do Drive.'}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700">
                  <Camera className="h-4 w-4" />
                  <span>{photo ? 'Trocar Foto' : 'Tirar / Enviar Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>

                {settings.mode === 'demo' ? (
                  <button
                    type="button"
                    onClick={() => void handleDemoSimulateOcr()}
                    disabled={isExtracting}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Simular Foto Demo
                  </button>
                ) : null}
              </div>
            </div>

            {isExtracting ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                <Loader2 className="h-4 w-4 animate-spin" />
                Lendo itens, preços e datas na anotação...
              </div>
            ) : null}

            {ocrError ? (
              <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
                {ocrError}
              </div>
            ) : null}

            {ocrDone ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Dados extraídos abaixo! Revise os itens, quantidades e valores antes de confirmar.
              </div>
            ) : null}

            {photo ? (
              <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                <img
                  src={photo.dataUrl}
                  alt="Pré-visualização da anotação"
                  className="max-h-64 w-full object-contain"
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Review & Save Form */}
      <form id="entry-main-form" onSubmit={handleSubmit} className="space-y-4">
        {/* 1. Dados da Venda / Compra (Sanfona) */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openSections.details}
            onClick={() => toggleSection('details')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                {mode === 'venda' ? '1. Dados da Venda' : '1. Dados da Compra'}
              </span>
              {mode === 'venda' ? (
                <div className="flex items-center gap-1.5">
                  <CityBadge city={selectedCityObj?.nome} cities={snapshot.cities} compact />
                  <StatusBadge label={paymentMethod.toUpperCase()} variant={paymentMethod === 'fiado' ? 'amber' : 'slate'} />
                </div>
              ) : null}
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                openSections.details ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.details ? (
            <div className="border-t border-slate-100 p-5 dark:border-slate-800">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="entry-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Data
              </label>
              <input
                id="entry-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="relative">
              <label htmlFor="entry-party" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {mode === 'venda' ? 'Cliente' : 'Fornecedor / Atacado'}
              </label>
              <input
                id="entry-party"
                type="text"
                value={partyName}
                onFocus={() => mode === 'venda' && setShowClientSuggestions(true)}
                onBlur={() => setTimeout(() => setShowClientSuggestions(false), 160)}
                onChange={(e) => {
                  const val = e.target.value;
                  setPartyName(val);
                  if (mode === 'venda') {
                    setShowClientSuggestions(true);
                    const matchesByName = clientCatalog.filter(
                      (c) => c.nome.toLowerCase() === val.trim().toLowerCase()
                    );
                    const exact =
                      matchesByName.find((c) => cityId && c.cidadeId === cityId) ??
                      (matchesByName.length === 1 ? matchesByName[0] : undefined);
                    if (exact) {
                      setSelectedClientId(exact.id);
                      if (!partyPhone && exact.telefone) setPartyPhone(exact.telefone);
                      if (exact.cidadeId && !cityTouchedManually) {
                        setCityId(exact.cidadeId);
                      }
                    } else {
                      setSelectedClientId('');
                    }
                  }
                }}
                placeholder={mode === 'venda' ? 'Ex: Maria Silva' : 'Ex: Atacadão'}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              {mode === 'venda' && showClientSuggestions && matchingClients.length > 0 ? (
                <div className="absolute right-0 left-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {matchingClients.map((c) => (
                    <button
                      key={`${c.id || c.nome}_${c.cidadeId}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyClientSuggestion(c);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-emerald-50 dark:hover:bg-slate-800"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                        {c.nome}
                      </span>
                      <CityBadge city={c.cidade} cities={snapshot.cities} compact />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {mode === 'venda' ? (
              <>
                <div>
                  <label htmlFor="entry-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    WhatsApp / Telefone (opcional)
                  </label>
                  <input
                    id="entry-phone"
                    type="tel"
                    value={partyPhone}
                    onChange={(e) => setPartyPhone(e.target.value)}
                    placeholder="(11) 99999-8888"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label htmlFor="entry-payment" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Forma de Pagamento
                  </label>
                  <select
                    id="entry-payment"
                    value={paymentMethod}
                    onChange={(e) => {
                      const nextMethod = e.target.value as PaymentMethod;
                      setPaymentMethod(nextMethod);
                      const nextFirst =
                        nextMethod === 'fiado' && firstDueDays === 0 ? 30 : firstDueDays;
                      applySchedulePreset(installmentCount, nextFirst);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="pix">Pix</option>
                    <option value="dinheiro">Dinheiro</option>
                    <option value="cartao">Cartão</option>
                    <option value="fiado">Fiado (A prazo)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="entry-installments" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Número de Vezes
                  </label>
                  <select
                    id="entry-installments"
                    value={installmentCount}
                    onChange={(e) => {
                      const nextCount = Number(e.target.value);
                      const nextFirst =
                        nextCount > 1 && firstDueDays === 0 ? 30 : firstDueDays;
                      applySchedulePreset(nextCount, nextFirst);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {Array.from({ length: 12 }, (_, idx) => idx + 1).map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? '1x (À vista / única)' : `${n}x`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="entry-due-preset" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Prazo de Pagamento
                  </label>
                  <select
                    id="entry-due-preset"
                    value={firstDueDays}
                    onChange={(e) => {
                      const nextFirst = Number(e.target.value);
                      applySchedulePreset(installmentCount, nextFirst);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value={0}>Hoje (À vista)</option>
                    <option value={30}>30 dias</option>
                    <option value={60}>60 dias</option>
                    <option value={90}>90 dias</option>
                  </select>
                </div>

                <div className="sm:col-span-2 lg:col-span-4">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                    Cidade da Venda <span className="text-rose-500">*</span>
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {activeCities.map((c) => {
                      const selected = cityId === c.id;
                      const meta = CITY_COLOR_META[c.cor] ?? CITY_COLOR_META.slate;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setCityId(c.id);
                            setCityTouchedManually(true);
                            setFormError(null);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                            selected ? meta.pillActiveClass : meta.pillIdleClass
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              selected ? 'bg-white/90' : meta.dotClass
                            }`}
                          />
                          {c.nome}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label htmlFor="entry-notes-compra" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Observação
                </label>
                <input
                  id="entry-notes-compra"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Nota fiscal #124, frete incluso"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}
              </div>
            </div>
          ) : null}
        </section>

        {/* Datas de Pagamento (logo abaixo de Dados da Venda, em Sanfona) */}
        {mode === 'venda' &&
        (paymentMethod === 'fiado' || installmentCount > 1 || firstDueDays > 0) ? (
          <section className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50/50 shadow-xs dark:border-amber-900/50 dark:bg-amber-950/20">
            <button
              type="button"
              aria-expanded={openSections.schedule}
              onClick={() => toggleSection('schedule')}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-amber-100/40 dark:hover:bg-amber-950/40"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                  Datas de Pagamento
                </span>
                <StatusBadge label={`${installments.length}x`} variant="amber" />
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  openSections.schedule ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openSections.schedule ? (
              <div className="border-t border-amber-200/60 p-5 dark:border-amber-900/40">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Prazos gerados automaticamente (ex.: 30, 60, 90 dias). Ajuste qualquer parcela se precisar.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applySchedulePreset(2, firstDueDays || 30)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
                    >
                      2x (30/60d)
                    </button>
                    <button
                      type="button"
                      onClick={() => applySchedulePreset(3, firstDueDays || 30)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
                    >
                      3x (30/60/90d)
                    </button>
                    <button
                      type="button"
                      onClick={addInstallmentRow}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-emerald-600"
                    >
                      + Parcela
                    </button>
                  </div>
                </div>

                {paymentMethod === 'fiado' ? (
                  <div className="mb-4 max-w-xs">
                    <label htmlFor="entry-initial-paid" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Entrada paga na hora (R$)
                    </label>
                    <input
                      id="entry-initial-paid"
                      type="number"
                      min="0"
                      step="0.01"
                      value={initialPaid}
                      onChange={(e) => setInitialPaid(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                ) : null}

                <div className="space-y-2.5">
                  {installments.map((inst, idx) => (
                    <div
                      key={inst.key}
                      className="flex flex-wrap items-center gap-2.5 rounded-xl border border-amber-200/70 bg-white/80 p-2.5 dark:border-amber-900/40 dark:bg-slate-900/70"
                    >
                      <span className="w-20 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Parcela {idx + 1}
                      </span>

                      <select
                        aria-label={`Prazo da parcela ${idx + 1}`}
                        value={String(inst.presetDays)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setHasCustomInstallments(true);
                          if (raw === 'custom') {
                            setInstallments((prev) =>
                              prev.map((row) =>
                                row.key === inst.key ? { ...row, presetDays: 'custom' } : row
                              )
                            );
                            return;
                          }
                          const days = Number(raw);
                          const nextDate = addDaysToISO(date, days);
                          setInstallments((prev) =>
                            prev.map((row) =>
                              row.key === inst.key
                                ? { ...row, presetDays: days, dataPrevista: nextDate }
                                : row
                            )
                          );
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                      >
                        {PRESET_DAY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                        <option value="custom">Outra data...</option>
                      </select>

                      {inst.presetDays === 'custom' ? (
                        <input
                          type="date"
                          value={inst.dataPrevista}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHasCustomInstallments(true);
                            setInstallments((prev) =>
                              prev.map((row) =>
                                row.key === inst.key ? { ...row, dataPrevista: val } : row
                              )
                            );
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      ) : (
                        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          ({formatDateBR(inst.dataPrevista)})
                        </span>
                      )}

                      <div className="ml-auto flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Valor da parcela ${idx + 1}`}
                          value={inst.valorPrevisto}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setHasCustomInstallments(true);
                            setInstallments((prev) =>
                              prev.map((row) =>
                                row.key === inst.key ? { ...row, valorPrevisto: val } : row
                              )
                            );
                          }}
                          className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-950"
                        />
                        {installments.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setHasCustomInstallments(true);
                              setInstallments((prev) =>
                                prev.filter((row) => row.key !== inst.key)
                              );
                            }}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            Remover
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>

                {paymentMethod === 'fiado' && installmentsGap !== null ? (
                  <p
                    role="status"
                    className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    As parcelas somam {formatCurrency(installmentsGap.soma)}, mas o saldo a receber é{' '}
                    {formatCurrency(installmentsGap.saldo)} (total − entrada). Ajuste os valores antes de salvar.
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {/* 2. Itemização (Sanfona) */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openSections.items}
            onClick={() => toggleSection('items')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                2. Itemização
              </span>
              <StatusBadge
                label={`${lines.length} ${lines.length === 1 ? 'item' : 'itens'}`}
                variant={lines.length > 0 ? 'emerald' : 'slate'}
              />
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                openSections.items ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.items ? (
            <div className="border-t border-slate-100 p-5 dark:border-slate-800">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'venda'
                    ? 'Ao salvar, o estoque dos avulsos e dos ingredientes das cestas será baixado automaticamente.'
                    : 'Ao salvar, o estoque aumenta e o custo médio ponderado é recalculado.'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openQuickProductModal()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    Novo Produto
                  </button>
                  <button
                    type="button"
                    onClick={addLine}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Item
                  </button>
                </div>
              </div>

              <div className="space-y-3">
            {lines.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-950/40">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Nenhum item adicionado ainda.
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Envie uma foto acima ou clique em Adicionar Item para começar.
                </p>
                <button
                  type="button"
                  onClick={addLine}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar Primeiro Item
                </button>
              </div>
            ) : null}
            {lines.map((line) => (
              <div
                key={line.key}
                className={`grid grid-cols-1 gap-3 rounded-xl border p-3 sm:grid-cols-12 sm:items-end ${
                  line.isUnmatched || !line.itemId
                    ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/20'
                    : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50'
                }`}
              >
                <div className="sm:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Produto / Cesta
                    </label>
                    <div className="flex items-center gap-1.5">
                      {line.isUnmatched || !line.itemId ? (
                        <StatusBadge label="Novo na lista" variant="amber" />
                      ) : null}
                      {line.confidence !== undefined ? (
                        <StatusBadge
                          label={`IA ${Math.round(line.confidence * 100)}%`}
                          variant={line.confidence >= 0.85 ? 'emerald' : 'amber'}
                        />
                      ) : null}
                    </div>
                  </div>
                  <select
                    value={line.itemId ? `${line.tipo}:${line.itemId}` : ''}
                    onChange={(e) => updateLineSelection(line.key, e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="">-- Selecione no catálogo ou crie abaixo --</option>
                    {mode === 'venda' && activeBaskets.length > 0 ? (
                      <optgroup label="Cestas Básicas (Kits)">
                        {activeBaskets.map((b) => (
                          <option key={b.id} value={`cesta:${b.id}`}>
                            {b.nome} ({formatCurrency(b.precoVenda)})
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    <optgroup label="Produtos Avulsos">
                      {activeProducts.map((p) => (
                        <option key={p.id} value={`produto:${p.id}`}>
                          {p.nome} ({p.estoqueAtual} {p.unidade}
                          {mode === 'venda' && consignedByProduct.get(p.id)
                            ? ` + ${consignedByProduct.get(p.id)!.total} consig.`
                            : ''}
                          )
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  {(line.isUnmatched || !line.itemId) && line.rawName ? (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                      <span>Lido na foto: &ldquo;{line.rawName}&rdquo;</span>
                      <button
                        type="button"
                        onClick={() => openQuickProductModal(line)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white transition hover:bg-amber-700"
                      >
                        <PackagePlus className="h-3 w-3" />
                        Criar &ldquo;{line.rawName}&rdquo;
                      </button>
                    </div>
                  ) : null}
                  {mode === 'venda' && line.itemId
                    ? (() => {
                        const suppliersForLine = lineSuppliers(line);
                        const origin = line.estoqueOrigem ?? 'auto';
                        const preview = salePreview?.perLine.get(line.key);
                        if (suppliersForLine.length === 0 && origin === 'auto') return null;
                        const value =
                          origin === 'fornecedor' && line.fornecedorId ? `forn:${line.fornecedorId}` : origin;
                        return (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                            <select
                              aria-label="De qual estoque sai"
                              value={value}
                              onChange={(e) => {
                                const v = e.target.value;
                                pendingEntryIdRef.current = null;
                                setLines((prev) =>
                                  prev.map((l) =>
                                    l.key !== line.key
                                      ? l
                                      : v.startsWith('forn:')
                                      ? { ...l, estoqueOrigem: 'fornecedor', fornecedorId: v.slice(5) }
                                      : { ...l, estoqueOrigem: v as StockSource, fornecedorId: undefined }
                                  )
                                );
                              }}
                              className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                            >
                              <option value="auto">Consignado primeiro</option>
                              <option value="proprio">Só estoque próprio</option>
                              {suppliersForLine.map((f) => (
                                <option key={f.id} value={`forn:${f.id}`}>
                                  Consignado de {f.nome}
                                </option>
                              ))}
                            </select>
                            {preview ? (
                              <span className="text-slate-500 dark:text-slate-400">
                                {[
                                  preview.consignado > 0
                                    ? `${preview.consignado} consignado${preview.fornecedores.length ? ` (${preview.fornecedores.join(', ')})` : ''}`
                                    : '',
                                  preview.proprio > 0 ? `${preview.proprio} próprio` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' + ')}
                              </span>
                            ) : null}
                          </div>
                        );
                      })()
                    : null}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Qtd
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={line.quantidade}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setLines((prev) =>
                        prev.map((l) =>
                          l.key === line.key ? { ...l, quantidade: val } : l
                        )
                      );
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    {mode === 'venda' ? 'Preço Un. (R$)' : 'Custo Un. (R$)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.valorUnitario}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setLines((prev) =>
                        prev.map((l) =>
                          l.key === line.key ? { ...l, valorUnitario: val } : l
                        )
                      );
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 sm:col-span-3">
                  <div>
                    <p className="text-[11px] text-slate-500">Subtotal</p>
                    <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(line.quantidade * line.valorUnitario)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remover item"
                    onClick={() =>
                      setLines((prev) => prev.filter((l) => l.key !== line.key))
                    }
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
              </div>
            </div>
          ) : null}
        </section>

        {/* Summary & Submit Bar (Fixo na parte inferior) */}
        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {formError}
          </div>
        ) : null}

        <div className="fixed inset-x-0 bottom-[58px] z-20 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-6px_20px_rgba(15,23,42,0.08)] backdrop-blur-md lg:bottom-0 lg:left-64 lg:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-5">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Final</p>
                <p className="text-lg font-extrabold tabular-nums text-slate-900 sm:text-2xl dark:text-slate-50">
                  {formatCurrency(totalAmount)}
                </p>
              </div>
              {mode === 'venda' ? (
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Lucro Estimado
                  </p>
                  <p
                    className={`text-sm font-bold tabular-nums sm:text-lg ${
                      estimatedProfit >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatCurrency(estimatedProfit)}
                  </p>
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              form="entry-main-form"
              disabled={isSaving || lines.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50 sm:px-6 sm:py-3 sm:text-sm"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {mode === 'venda' ? 'Salvar Venda' : 'Salvar Compra'}
            </button>
          </div>
        </div>
      </form>
      </>
      )}

      {quickDraft ? (
        <ModalOverlay
          onClose={() => {
            setQuickDraft(null);
            setQuickModalLineKey(null);
          }}
        >
          <form
            onSubmit={handleQuickCreateProduct}
            className={`${MODAL_PANEL_SCROLL} w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900`}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">Cadastro Rápido de Produto</h2>
              <button
                type="button"
                onClick={() => {
                  setQuickDraft(null);
                  setQuickModalLineKey(null);
                }}
                aria-label="Fechar"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="font-medium">Nome do Produto</label>
                <input
                  required
                  autoFocus
                  value={quickDraft.nome}
                  onChange={(e) =>
                    setQuickDraft({ ...quickDraft, nome: e.target.value })
                  }
                  placeholder="Ex: Biscoito Cream Cracker 400g"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Categoria</label>
                <input
                  value={quickDraft.categoria}
                  onChange={(e) =>
                    setQuickDraft({ ...quickDraft, categoria: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Unidade</label>
                <input
                  value={quickDraft.unidade}
                  onChange={(e) =>
                    setQuickDraft({ ...quickDraft, unidade: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Custo Base (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={quickDraft.custo}
                  onChange={(e) =>
                    setQuickDraft({ ...quickDraft, custo: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Preço Venda (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={quickDraft.precoVenda}
                  onChange={(e) =>
                    setQuickDraft({
                      ...quickDraft,
                      precoVenda: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuickDraft(null);
                  setQuickModalLineKey(null);
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isCreatingProduct}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {isCreatingProduct ? 'Salvando...' : 'Criar e Usar na Nota'}
              </button>
            </div>
          </form>
        </ModalOverlay>
      ) : null}
    </div>
  );
}
