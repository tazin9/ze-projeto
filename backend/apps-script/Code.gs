/**
 * CestaGestão — Backend Google Apps Script (Web App API + Setup)
 *
 * Planilha padrão: 1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk
 * Pasta Google Drive: 18vMv-weiRubQw0N-ro48eVa5k_jtE8gt
 */

const DRIVE_FOLDER_ID = '18vMv-weiRubQw0N-ro48eVa5k_jtE8gt';
const DEFAULT_SPREADSHEET_ID = '1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk';
const RECEIPTS_SUBFOLDER_NAME = 'Comprovantes';
const GENERATED_PIN_LENGTH = 8;
const MIN_RECOMMENDED_PIN_LENGTH = 6;

// Limite global de tentativas de PIN (o Web App é anônimo e não expõe IP do cliente)
const PIN_GUARD_CACHE_KEY = 'PIN_GUARD_STATE';
const PIN_MAX_FAILURES = 5;
const PIN_LOCK_BASE_MINUTES = 5;
const PIN_LOCK_MAX_MINUTES = 60;
const PIN_GUARD_STATE_TTL_SECONDS = 21600; // 6h (máximo permitido pelo CacheService)
const HEADER_BG_COLOR = '#059669';
const HEADER_TEXT_COLOR = '#FFFFFF';
const GEMINI_MODEL = 'gemini-2.5-flash';

const DEFAULT_CITIES = [
  { id: 'cid_cassia', nome: 'Cássia', cor: 'emerald', ativa: true },
  { id: 'cid_ibiraci', nome: 'Ibiraci', cor: 'blue', ativa: true },
  { id: 'cid_delfinopolis', nome: 'Delfinópolis', cor: 'amber', ativa: true },
  { id: 'cid_pratapolis', nome: 'Pratápolis', cor: 'purple', ativa: true },
];

const SHEET_SCHEMAS = {
  Produtos: {
    headers: [
      'id',
      'nome',
      'categoria',
      'unidade',
      'estoque_atual',
      'estoque_minimo',
      'custo_medio',
      'ultimo_custo',
      'preco_venda',
      'ativo',
      'atualizado_em',
    ],
    numericFields: ['estoque_atual', 'estoque_minimo', 'custo_medio', 'ultimo_custo', 'preco_venda'],
    booleanFields: ['ativo'],
  },
  Cestas: {
    headers: ['id', 'nome', 'descricao', 'preco_venda', 'ativo'],
    numericFields: ['preco_venda'],
    booleanFields: ['ativo'],
  },
  CestaItens: {
    headers: ['cesta_id', 'produto_id', 'quantidade'],
    numericFields: ['quantidade'],
    booleanFields: [],
  },
  Compras: {
    headers: ['id', 'data', 'fornecedor', 'valor_total', 'observacao', 'origem', 'foto_url'],
    numericFields: ['valor_total'],
    booleanFields: [],
  },
  CompraItens: {
    headers: ['id', 'compra_id', 'produto_id', 'produto_nome', 'quantidade', 'custo_unitario', 'subtotal'],
    numericFields: ['quantidade', 'custo_unitario', 'subtotal'],
    booleanFields: [],
  },
  Vendas: {
    headers: [
      'id',
      'data',
      'cliente_nome',
      'cliente_telefone',
      'forma_pagamento',
      'valor_total',
      'valor_pago',
      'custo_total',
      'lucro_total',
      'status_pagamento',
      'observacao',
      'origem',
      'foto_url',
      'cidade',
      'cliente_id',
      'cidade_id',
    ],
    numericFields: ['valor_total', 'valor_pago', 'custo_total', 'lucro_total'],
    booleanFields: [],
  },
  VendaItens: {
    headers: [
      'id',
      'venda_id',
      'tipo',
      'item_id',
      'item_nome',
      'quantidade',
      'preco_unitario',
      'custo_unitario_snapshot',
      'subtotal',
      'lucro_item',
    ],
    numericFields: ['quantidade', 'preco_unitario', 'custo_unitario_snapshot', 'subtotal', 'lucro_item'],
    booleanFields: [],
  },
  FiadoParcelas: {
    headers: [
      'id',
      'venda_id',
      'cliente_nome',
      'cliente_telefone',
      'numero_parcela',
      'data_prevista',
      'valor_previsto',
      'valor_pago',
      'data_pagamento',
      'status',
      'cidade',
      'cliente_id',
      'cidade_id',
    ],
    numericFields: ['numero_parcela', 'valor_previsto', 'valor_pago'],
    booleanFields: [],
  },
  Clientes: {
    headers: ['id', 'nome', 'telefone', 'cidade', 'observacao', 'atualizado_em', 'cidade_id'],
    numericFields: [],
    booleanFields: [],
  },
  Cidades: {
    headers: ['id', 'nome', 'cor', 'ativa'],
    numericFields: [],
    booleanFields: ['ativa'],
  },
  Fornecedores: {
    headers: ['id', 'nome', 'telefone', 'observacao', 'ativo', 'atualizado_em'],
    numericFields: [],
    booleanFields: ['ativo'],
  },
  ConsignadoMovimentos: {
    headers: [
      'id',
      'registro_id',
      'data',
      'tipo',
      'fornecedor_id',
      'fornecedor_nome',
      'produto_id',
      'produto_nome',
      'quantidade',
      'preco_repasse',
      'valor_devido',
      'venda_id',
      'lote_id',
      'observacao',
    ],
    numericFields: ['quantidade', 'preco_repasse', 'valor_devido'],
    booleanFields: [],
  },
  ConsignadoAcertos: {
    headers: [
      'id',
      'fornecedor_id',
      'fornecedor_nome',
      'data_prevista',
      'valor_previsto',
      'valor_pago',
      'data_pagamento',
      'status',
      'forma_pagamento',
      'observacao',
    ],
    numericFields: ['valor_previsto', 'valor_pago'],
    booleanFields: [],
  },
};

/**
 * Retorna a planilha ativa ou abre a planilha padrão por ID.
 * @return {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(DEFAULT_SPREADSHEET_ID);
}

/**
 * Inicializa as 8 abas com cabeçalhos padrão, organiza a planilha na pasta do Drive,
 * cria a subpasta Comprovantes e define um APP_PIN inicial caso não exista.
 */
function setupPlanilha() {
  const ss = getSpreadsheet_();

  Object.keys(SHEET_SCHEMAS).forEach(function (sheetName) {
    const schema = SHEET_SCHEMAS[sheetName];
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }

    const headerRange = sheet.getRange(1, 1, 1, schema.headers.length);
    const currentHeaders = headerRange.getValues()[0];
    const needsHeaders = schema.headers.some(function (h, idx) {
      return String(currentHeaders[idx] || '').trim() !== h;
    });

    if (needsHeaders) {
      headerRange.setValues([schema.headers]);
    }

    headerRange
      .setBackground(HEADER_BG_COLOR)
      .setFontColor(HEADER_TEXT_COLOR)
      .setFontWeight('bold');
    sheet.setFrozenRows(1);
  });

  // Popula a aba Cidades com as 4 praças iniciais se ainda estiver vazia
  const citiesSheet = ss.getSheetByName('Cidades');
  if (citiesSheet && citiesSheet.getLastRow() < 2) {
    appendRowsBatch_(citiesSheet, SHEET_SCHEMAS.Cidades.headers, DEFAULT_CITIES);
  }

  // Garante que a planilha esteja dentro da pasta DRIVE_FOLDER_ID e cria subpasta Comprovantes
  const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const ssFile = DriveApp.getFileById(ss.getId());
  const parents = ssFile.getParents();
  let alreadyInFolder = false;
  while (parents.hasNext()) {
    if (parents.next().getId() === folder.getId()) {
      alreadyInFolder = true;
      break;
    }
  }
  if (!alreadyInFolder) {
    folder.addFile(ssFile);
  }

  getOrCreateSubfolder_(folder, RECEIPTS_SUBFOLDER_NAME);

  // Gera um APP_PIN aleatório apenas se ainda não configurado (nunca usa PIN fixo padrão)
  const props = PropertiesService.getScriptProperties();
  const currentPin = String(props.getProperty('APP_PIN') || '').trim();
  if (!currentPin) {
    const generatedPin = generateRandomPin_(GENERATED_PIN_LENGTH);
    props.setProperty('APP_PIN', generatedPin);
    Logger.log(
      'AVISO DE SEGURANÇA: APP_PIN gerado automaticamente: "' +
        generatedPin +
        '". Anote-o para acessar o app. Para trocar, edite em Configurações do Projeto -> Propriedades do Script.'
    );
  } else if (currentPin.length < MIN_RECOMMENDED_PIN_LENGTH) {
    Logger.log(
      'AVISO DE SEGURANÇA: o APP_PIN atual tem menos de ' +
        MIN_RECOMMENDED_PIN_LENGTH +
        ' caracteres. Recomenda-se trocar por um PIN com ' +
        MIN_RECOMMENDED_PIN_LENGTH +
        '+ dígitos em Configurações do Projeto -> Propriedades do Script.'
    );
  }

  Logger.log('setupPlanilha() concluído com sucesso para a planilha: ' + ss.getUrl());
}

/**
 * Endpoint GET para verificação básica de saúde do Web App.
 */
function doGet(e) {
  const ss = getSpreadsheet_();
  return jsonResponse_({
    ok: true,
    service: 'CestaGestao API',
    spreadsheetId: ss.getId(),
    timestamp: new Date().toISOString(),
  });
}

/**
 * Endpoint POST principal. Recebe JSON enviado com Content-Type text/plain;charset=utf-8
 * para evitar preflight CORS no navegador.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Corpo da requisição vazio.' });
    }

    const payload = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const expectedPin = String(props.getProperty('APP_PIN') || '').trim();
    if (!expectedPin) {
      return jsonResponse_({
        ok: false,
        error:
          'APP_PIN não configurado no Apps Script. Rode setupPlanilha() no editor do Apps Script ' +
          '(ou defina APP_PIN em Configurações do Projeto -> Propriedades do Script).',
      });
    }

    const pinCheck = checkPin_(payload && payload.pin, expectedPin);
    if (!pinCheck.ok) {
      return jsonResponse_(pinCheck);
    }

    const action = String(payload.action || '').trim();
    const ss = getSpreadsheet_();

    switch (action) {
      case 'ping':
        return jsonResponse_({
          ok: true,
          companyName: props.getProperty('COMPANY_NAME') || 'CestaGestão',
          spreadsheetUrl: ss.getUrl(),
          driveFolderUrl: 'https://drive.google.com/drive/folders/' + DRIVE_FOLDER_ID,
        });

      case 'syncAll':
        return jsonResponse_({
          ok: true,
          data: readAllData_(ss),
        });

      case 'saveProduct':
        return jsonResponse_(handleSaveProduct_(ss, payload));

      case 'saveBasket':
        return jsonResponse_(handleSaveBasket_(ss, payload));

      case 'recordPurchase':
        return jsonResponse_(handleRecordPurchase_(ss, payload));

      case 'recordSale':
        return jsonResponse_(handleRecordSale_(ss, payload));

      case 'payInstallment':
        return jsonResponse_(handlePayInstallment_(ss, payload));

      case 'saveClient':
        return jsonResponse_(handleSaveClient_(ss, payload));

      case 'saveCities':
        return jsonResponse_(handleSaveCities_(ss, payload));

      case 'saveSupplier':
        return jsonResponse_(handleSaveSupplier_(ss, payload));

      case 'recordConsignment':
        return jsonResponse_(handleRecordConsignment_(ss, payload));

      case 'scheduleSettlement':
        return jsonResponse_(handleScheduleSettlement_(ss, payload));

      case 'paySettlement':
        return jsonResponse_(handlePaySettlement_(ss, payload));

      case 'cancelSettlement':
        return jsonResponse_(handleCancelSettlement_(ss, payload));

      case 'extractFromImage':
        return jsonResponse_(handleExtractFromImage_(ss, payload, props));

      default:
        return jsonResponse_({ ok: false, error: 'Ação desconhecida: ' + action });
    }
  } catch (err) {
    Logger.log('Erro em doPost: ' + (err && err.stack ? err.stack : String(err)));
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

/* ============================================================================
 * Proteção do PIN (limite global de tentativas + bloqueio temporário)
 * ============================================================================ */

/**
 * Valida o PIN informado respeitando o bloqueio por tentativas incorretas.
 * Durante o bloqueio o PIN nem é avaliado (nem o PIN correto libera o acesso).
 * @return {{ok: boolean, error?: string, locked?: boolean, retryAfterSeconds?: number, remainingAttempts?: number}}
 */
function checkPin_(rawPin, expectedPin) {
  const cache = CacheService.getScriptCache();
  const lockedResponse = getPinLockResponse_(readPinGuardState_(cache), Date.now());
  if (lockedResponse) {
    return lockedResponse;
  }

  const providedPin = rawPin !== undefined && rawPin !== null ? String(rawPin).trim() : '';
  if (providedPin && safeEqual_(providedPin, expectedPin)) {
    if (cache.get(PIN_GUARD_CACHE_KEY) !== null) {
      cache.remove(PIN_GUARD_CACHE_KEY);
    }
    return { ok: true };
  }

  return registerPinFailure_(cache);
}

/**
 * Incrementa o contador global de falhas sob LockService para não perder incrementos
 * concorrentes. A partir de PIN_MAX_FAILURES falhas, bloqueia por PIN_LOCK_BASE_MINUTES
 * e dobra o tempo a cada nova falha após o bloqueio, até PIN_LOCK_MAX_MINUTES.
 */
function registerPinFailure_(cache) {
  return withScriptLock_(function () {
    const now = Date.now();
    const state = readPinGuardState_(cache);

    // Outra requisição concorrente pode ter acabado de ativar o bloqueio
    const alreadyLocked = getPinLockResponse_(state, now);
    if (alreadyLocked) {
      return alreadyLocked;
    }

    state.failures += 1;
    if (state.failures >= PIN_MAX_FAILURES) {
      const lockMinutes = Math.min(
        PIN_LOCK_MAX_MINUTES,
        PIN_LOCK_BASE_MINUTES * Math.pow(2, state.failures - PIN_MAX_FAILURES)
      );
      state.lockedUntil = now + lockMinutes * 60 * 1000;
    }
    cache.put(PIN_GUARD_CACHE_KEY, JSON.stringify(state), PIN_GUARD_STATE_TTL_SECONDS);

    const lockedNow = getPinLockResponse_(state, now);
    if (lockedNow) {
      return lockedNow;
    }

    const remaining = PIN_MAX_FAILURES - state.failures;
    return {
      ok: false,
      error:
        'PIN inválido. Restam ' +
        remaining +
        ' tentativa(s) antes do bloqueio temporário.',
      remainingAttempts: remaining,
    };
  });
}

function readPinGuardState_(cache) {
  const raw = cache.get(PIN_GUARD_CACHE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      return {
        failures: Math.max(0, Math.floor(toNumber_(parsed.failures, 0))),
        lockedUntil: toNumber_(parsed.lockedUntil, 0),
      };
    } catch (err) {
      // Estado corrompido: recomeça a contagem
    }
  }
  return { failures: 0, lockedUntil: 0 };
}

function getPinLockResponse_(state, now) {
  if (!state || !(state.lockedUntil > now)) {
    return null;
  }
  const retryAfterSeconds = Math.ceil((state.lockedUntil - now) / 1000);
  const retryMinutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return {
    ok: false,
    error:
      'Muitas tentativas de PIN incorretas. Tente novamente em ' + retryMinutes + ' minuto(s).',
    locked: true,
    retryAfterSeconds: retryAfterSeconds,
  };
}

/**
 * Compara duas strings em tempo constante (não encerra na primeira diferença).
 */
function safeEqual_(a, b) {
  const strA = String(a);
  const strB = String(b);
  const len = Math.max(strA.length, strB.length);
  let diff = strA.length ^ strB.length;
  for (var i = 0; i < len; i++) {
    const codeA = i < strA.length ? strA.charCodeAt(i) : 0;
    const codeB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

/**
 * Gera um PIN numérico aleatório usando os dígitos hexadecimais de Utilities.getUuid()
 * (descarta a-f e os nibbles fixos de versão/variante do UUID v4 para não enviesar a distribuição).
 */
function generateRandomPin_(length) {
  let pin = '';
  while (pin.length < length) {
    const hex = Utilities.getUuid().replace(/-/g, '');
    for (var i = 0; i < hex.length && pin.length < length; i++) {
      if (i === 12 || i === 16) continue;
      const digit = parseInt(hex.charAt(i), 16);
      if (digit < 10) pin += String(digit);
    }
  }
  return pin;
}

/* ============================================================================
 * Handlers de Negócio (protegidos por LockService quando há escrita)
 * ============================================================================ */

function handleSaveProduct_(ss, payload) {
  const input = payload.product || payload.data || payload;
  if (!input || !String(input.nome || '').trim()) {
    return { ok: false, error: 'Nome do produto é obrigatório.' };
  }

  return withScriptLock_(function () {
    const sheet = getRequiredSheet_(ss, 'Produtos');
    const schema = SHEET_SCHEMAS.Produtos;
    const rows = readSheetObjects_(sheet, schema);

    const nowIso = new Date().toISOString();
    const id = String(input.id || '').trim() || generateId_('prod');
    const existingIndex = rows.findIndex(function (r) {
      return r.id === id;
    });
    const existing = existingIndex >= 0 ? rows[existingIndex] : {};

    const productObj = {
      id: id,
      nome: String(input.nome).trim(),
      categoria: String(input.categoria !== undefined ? input.categoria : existing.categoria || 'Geral').trim(),
      unidade: String(input.unidade !== undefined ? input.unidade : existing.unidade || 'un').trim(),
      estoque_atual: toNumber_(input.estoque_atual !== undefined ? input.estoque_atual : existing.estoque_atual, 0),
      estoque_minimo: toNumber_(input.estoque_minimo !== undefined ? input.estoque_minimo : existing.estoque_minimo, 0),
      custo_medio: round4_(toNumber_(input.custo_medio !== undefined ? input.custo_medio : existing.custo_medio, 0)),
      ultimo_custo: round4_(toNumber_(input.ultimo_custo !== undefined ? input.ultimo_custo : existing.ultimo_custo, 0)),
      preco_venda: round2_(toNumber_(input.preco_venda !== undefined ? input.preco_venda : existing.preco_venda, 0)),
      ativo: input.ativo !== undefined ? toBoolean_(input.ativo) : existing.ativo !== undefined ? existing.ativo : true,
      atualizado_em: nowIso,
    };

    const rowValues = objectToRow_(productObj, schema.headers);
    if (existingIndex >= 0) {
      sheet.getRange(existingIndex + 2, 1, 1, schema.headers.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }

    return {
      ok: true,
      product: productObj,
      data: readAllData_(ss),
    };
  });
}

function handleSaveBasket_(ss, payload) {
  const inputBasket = payload.basket || payload;
  const inputItems = Array.isArray(payload.items)
    ? payload.items
    : Array.isArray(inputBasket.items)
    ? inputBasket.items
    : [];

  if (!inputBasket || !String(inputBasket.nome || '').trim()) {
    return { ok: false, error: 'Nome da cesta é obrigatório.' };
  }

  return withScriptLock_(function () {
    const basketSheet = getRequiredSheet_(ss, 'Cestas');
    const basketItemsSheet = getRequiredSheet_(ss, 'CestaItens');
    const basketSchema = SHEET_SCHEMAS.Cestas;
    const itemSchema = SHEET_SCHEMAS.CestaItens;

    const baskets = readSheetObjects_(basketSheet, basketSchema);
    const id = String(inputBasket.id || '').trim() || generateId_('cesta');
    const existingIndex = baskets.findIndex(function (b) {
      return b.id === id;
    });
    const existing = existingIndex >= 0 ? baskets[existingIndex] : {};

    const basketObj = {
      id: id,
      nome: String(inputBasket.nome).trim(),
      descricao: String(
        inputBasket.descricao !== undefined ? inputBasket.descricao : existing.descricao || ''
      ).trim(),
      preco_venda: round2_(
        toNumber_(inputBasket.preco_venda !== undefined ? inputBasket.preco_venda : existing.preco_venda, 0)
      ),
      ativo:
        inputBasket.ativo !== undefined
          ? toBoolean_(inputBasket.ativo)
          : existing.ativo !== undefined
          ? existing.ativo
          : true,
    };

    const rowValues = objectToRow_(basketObj, basketSchema.headers);
    if (existingIndex >= 0) {
      basketSheet.getRange(existingIndex + 2, 1, 1, basketSchema.headers.length).setValues([rowValues]);
    } else {
      basketSheet.appendRow(rowValues);
    }

    // Substitui os itens da cesta em CestaItens
    const allItems = readSheetObjects_(basketItemsSheet, itemSchema);
    const remainingItems = allItems.filter(function (it) {
      return it.cesta_id !== id;
    });

    const newItems = inputItems
      .filter(function (it) {
        return String(it.produto_id || '').trim() && toNumber_(it.quantidade, 0) > 0;
      })
      .map(function (it) {
        return {
          cesta_id: id,
          produto_id: String(it.produto_id).trim(),
          quantidade: toNumber_(it.quantidade, 0),
        };
      });

    const combined = remainingItems.concat(newItems);
    rewriteSheetRows_(basketItemsSheet, itemSchema.headers, combined);

    return {
      ok: true,
      basket: basketObj,
      data: readAllData_(ss),
    };
  });
}

function handleRecordPurchase_(ss, payload) {
  const purchase = payload.purchase || payload;
  const items = Array.isArray(payload.items) ? payload.items : Array.isArray(purchase.items) ? purchase.items : [];

  if (items.length === 0) {
    return { ok: false, error: 'A compra precisa ter ao menos um item.' };
  }

  return withScriptLock_(function () {
    const productsSheet = getRequiredSheet_(ss, 'Produtos');
    const purchasesSheet = getRequiredSheet_(ss, 'Compras');
    const purchaseItemsSheet = getRequiredSheet_(ss, 'CompraItens');

    // Idempotência: reenvio da mesma compra (mesmo id) não grava nada de novo
    const requestedPurchaseId = String(purchase.id || '').trim();
    if (requestedPurchaseId && sheetHasId_(purchasesSheet, requestedPurchaseId)) {
      return {
        ok: true,
        purchaseId: requestedPurchaseId,
        duplicate: true,
        data: readAllData_(ss),
      };
    }

    const products = readSheetObjects_(productsSheet, SHEET_SCHEMAS.Produtos);
    const productById = indexById_(products, 'id');

    const nowIso = new Date().toISOString();
    const purchaseId = String(purchase.id || '').trim() || generateId_('comp');
    const purchaseDate = normalizeDateString_(purchase.data || nowIso.slice(0, 10));

    let fotoUrl = String(purchase.foto_url || '').trim();
    if (payload.photoBase64) {
      fotoUrl = saveReceiptPhoto_(payload.photoBase64, payload.photoMimeType || 'image/jpeg', 'compra');
    }

    let computedTotal = 0;
    const purchaseItemRows = [];

    items.forEach(function (item) {
      const productId = String(item.produto_id || '').trim();
      const product = productById[productId];
      if (!product) {
        throw new Error('Produto não encontrado na compra: ' + productId);
      }

      const qty = toNumber_(item.quantidade, 0);
      if (qty <= 0) {
        throw new Error('Quantidade inválida para o produto: ' + product.nome);
      }

      const unitCost = toNumber_(item.custo_unitario, 0);
      const subtotal = item.subtotal !== undefined && item.subtotal !== null ? toNumber_(item.subtotal, qty * unitCost) : qty * unitCost;
      computedTotal += subtotal;

      // Custo médio ponderado (se estoque anterior <= 0, assume o custo desta compra)
      const oldQty = toNumber_(product.estoque_atual, 0);
      const oldAvg = toNumber_(product.custo_medio, 0);
      const newAvg =
        oldQty > 0 ? (oldQty * oldAvg + qty * unitCost) / (oldQty + qty) : unitCost;

      product.estoque_atual = round4_(oldQty + qty);
      product.custo_medio = round4_(newAvg);
      product.ultimo_custo = round4_(unitCost);
      product.atualizado_em = nowIso;

      purchaseItemRows.push({
        id: generateId_('compi'),
        compra_id: purchaseId,
        produto_id: productId,
        produto_nome: String(item.produto_nome || product.nome),
        quantidade: round4_(qty),
        custo_unitario: round4_(unitCost),
        subtotal: round2_(subtotal),
      });
    });

    const finalTotal =
      purchase.valor_total !== undefined && purchase.valor_total !== null && Number(purchase.valor_total) > 0
        ? round2_(toNumber_(purchase.valor_total, computedTotal))
        : round2_(computedTotal);

    const purchaseObj = {
      id: purchaseId,
      data: purchaseDate,
      fornecedor: String(purchase.fornecedor || 'Fornecedor não informado').trim(),
      valor_total: finalTotal,
      observacao: String(purchase.observacao || '').trim(),
      origem: String(purchase.origem || (payload.photoBase64 ? 'foto_ia' : 'manual')).trim(),
      foto_url: fotoUrl,
    };

    purchasesSheet.appendRow(objectToRow_(purchaseObj, SHEET_SCHEMAS.Compras.headers));
    appendRowsBatch_(purchaseItemsSheet, SHEET_SCHEMAS.CompraItens.headers, purchaseItemRows);
    rewriteSheetRows_(productsSheet, SHEET_SCHEMAS.Produtos.headers, products);

    return {
      ok: true,
      purchaseId: purchaseId,
      fotoUrl: fotoUrl,
      data: readAllData_(ss),
    };
  });
}

function handleRecordSale_(ss, payload) {
  const sale = payload.sale || payload;
  const items = Array.isArray(payload.items) ? payload.items : Array.isArray(sale.items) ? sale.items : [];
  const installmentsInput = Array.isArray(payload.installments)
    ? payload.installments
    : Array.isArray(sale.installments)
    ? sale.installments
    : [];

  if (items.length === 0) {
    return { ok: false, error: 'A venda precisa ter ao menos um item.' };
  }

  return withScriptLock_(function () {
    const productsSheet = getRequiredSheet_(ss, 'Produtos');
    const basketsSheet = getRequiredSheet_(ss, 'Cestas');
    const basketItemsSheet = getRequiredSheet_(ss, 'CestaItens');
    const salesSheet = getRequiredSheet_(ss, 'Vendas');
    const saleItemsSheet = getRequiredSheet_(ss, 'VendaItens');
    const installmentsSheet = getRequiredSheet_(ss, 'FiadoParcelas');

    // Idempotência: reenvio da mesma venda (mesmo id) não grava nem baixa estoque de novo
    const requestedSaleId = String(sale.id || '').trim();
    if (requestedSaleId && sheetHasId_(salesSheet, requestedSaleId)) {
      return {
        ok: true,
        saleId: requestedSaleId,
        duplicate: true,
        data: readAllData_(ss),
      };
    }

    const products = readSheetObjects_(productsSheet, SHEET_SCHEMAS.Produtos);
    const baskets = readSheetObjects_(basketsSheet, SHEET_SCHEMAS.Cestas);
    const basketItems = readSheetObjects_(basketItemsSheet, SHEET_SCHEMAS.CestaItens);

    const productById = indexById_(products, 'id');
    const basketById = indexById_(baskets, 'id');
    const basketRecipeMap = {};
    basketItems.forEach(function (bi) {
      if (!basketRecipeMap[bi.cesta_id]) {
        basketRecipeMap[bi.cesta_id] = [];
      }
      basketRecipeMap[bi.cesta_id].push(bi);
    });

    // Consignado: lotes (retiradas) com saldo; a venda baixa deles antes do estoque próprio.
    const consignmentLots = buildConsignmentLots_(readOptionalSheetObjects_(ss, 'ConsignadoMovimentos'));
    const consignmentMoveRows = [];

    const nowIso = new Date().toISOString();
    const saleId = String(sale.id || '').trim() || generateId_('venda');
    const saleDate = normalizeDateString_(sale.data || nowIso.slice(0, 10));

    let computedTotal = 0;
    let computedCostTotal = 0;
    const saleItemRows = [];

    // Tira `needQty` do produto: consignado primeiro (conforme a origem escolhida), o resto do
    // próprio. Retorna o custo total dessa parte (repasse + custo médio).
    function drawProductStock_(prod, needQty, origem, fornecedorId) {
      let ownQty = needQty;
      let cost = 0;
      if (origem !== 'proprio') {
        const res = allocateConsignment_(
          consignmentLots,
          prod.id,
          needQty,
          origem === 'fornecedor' ? fornecedorId : ''
        );
        ownQty = res.remaining;
        res.allocations.forEach(function (a) {
          cost += a.quantidade * toNumber_(a.lot.preco_repasse, 0);
          consignmentMoveRows.push({
            id: generateId_('cmov'),
            registro_id: saleId,
            data: saleDate,
            tipo: 'venda',
            fornecedor_id: a.lot.fornecedor_id,
            fornecedor_nome: a.lot.fornecedor_nome,
            produto_id: prod.id,
            produto_nome: prod.nome,
            quantidade: -round4_(a.quantidade),
            preco_repasse: round2_(toNumber_(a.lot.preco_repasse, 0)),
            valor_devido: round2_(a.quantidade * toNumber_(a.lot.preco_repasse, 0)),
            venda_id: saleId,
            lote_id: a.lot.lote_id,
            observacao: '',
          });
        });
      }
      cost += ownQty * toNumber_(prod.custo_medio, 0);
      if (ownQty > 0) {
        prod.estoque_atual = round4_(toNumber_(prod.estoque_atual, 0) - ownQty);
        prod.atualizado_em = nowIso;
      }
      return cost;
    }

    items.forEach(function (item) {
      const tipo = String(item.tipo || 'produto').trim().toLowerCase();
      const itemId = String(item.item_id || item.produto_id || item.cesta_id || '').trim();
      const qty = toNumber_(item.quantidade, 0);

      if (qty <= 0) {
        throw new Error('Quantidade inválida na venda para item: ' + itemId);
      }

      let itemName = String(item.item_nome || '').trim();
      let costSnapshot = 0;
      let lineCost = 0;
      const origemEstoque = normalizeStockSource_(item.origem_estoque);
      const itemFornecedorId = String(item.fornecedor_id || '').trim();
      if (origemEstoque === 'fornecedor' && !itemFornecedorId) {
        throw new Error('Escolha o fornecedor do consignado para o item: ' + itemId);
      }

      if (tipo === 'cesta') {
        const basket = basketById[itemId];
        if (!basket) {
          throw new Error('Cesta não encontrada: ' + itemId);
        }
        itemName = itemName || basket.nome;
        const recipe = basketRecipeMap[itemId] || [];

        recipe.forEach(function (comp) {
          const prod = productById[comp.produto_id];
          if (!prod) {
            throw new Error('Produto componente da cesta não encontrado: ' + comp.produto_id);
          }
          const deductQty = toNumber_(comp.quantidade, 0) * qty;
          lineCost += drawProductStock_(prod, deductQty, origemEstoque, itemFornecedorId);
        });
      } else {
        const prod = productById[itemId];
        if (!prod) {
          throw new Error('Produto não encontrado na venda: ' + itemId);
        }
        itemName = itemName || prod.nome;
        lineCost = drawProductStock_(prod, qty, origemEstoque, itemFornecedorId);
      }
      costSnapshot = lineCost / qty;

      const unitPrice = toNumber_(item.preco_unitario, 0);
      const subtotal =
        item.subtotal !== undefined && item.subtotal !== null
          ? round2_(toNumber_(item.subtotal, qty * unitPrice))
          : round2_(qty * unitPrice);
      const itemCostTotal = round2_(lineCost);
      const profitItem = round2_(subtotal - itemCostTotal);

      computedTotal += subtotal;
      computedCostTotal += itemCostTotal;

      saleItemRows.push({
        id: generateId_('vendi'),
        venda_id: saleId,
        tipo: tipo,
        item_id: itemId,
        item_nome: itemName,
        quantidade: round4_(qty),
        preco_unitario: round2_(unitPrice),
        custo_unitario_snapshot: round4_(costSnapshot),
        subtotal: subtotal,
        lucro_item: profitItem,
      });
    });

    const valorTotal =
      sale.valor_total !== undefined && sale.valor_total !== null && Number(sale.valor_total) > 0
        ? round2_(toNumber_(sale.valor_total, computedTotal))
        : round2_(computedTotal);
    const custoTotal = round2_(computedCostTotal);
    const lucroTotal = round2_(valorTotal - custoTotal);
    const formaPagamento = String(sale.forma_pagamento || 'dinheiro').trim().toLowerCase();

    let valorPago =
      sale.valor_pago !== undefined && sale.valor_pago !== null
        ? round2_(toNumber_(sale.valor_pago, 0))
        : formaPagamento === 'fiado'
        ? 0
        : valorTotal;

    if (valorPago < 0) {
      return { ok: false, error: 'O valor pago (entrada) não pode ser negativo.' };
    }
    // Pagou a mais (ex.: troco): a venda fica quitada, sem saldo para parcelar.
    if (valorPago > valorTotal) {
      valorPago = valorTotal;
    }

    // Parcelas precisam fechar exatamente com o saldo (total − entrada). Validado ANTES de
    // qualquer escrita (foto no Drive, cliente, estoque, vendas).
    const installmentsError = validateSaleInstallments_(installmentsInput, valorTotal, valorPago);
    if (installmentsError) {
      return { ok: false, error: installmentsError };
    }

    let fotoUrl = String(sale.foto_url || '').trim();
    if (payload.photoBase64) {
      fotoUrl = saveReceiptPhoto_(payload.photoBase64, payload.photoMimeType || 'image/jpeg', 'venda');
    }

    const statusPagamento = resolvePaymentStatus_(valorTotal, valorPago);
    const clienteNome = String(sale.cliente_nome || 'Cliente avulso').trim();
    const clienteTelefone = String(sale.cliente_telefone || '').trim();
    let cidade = String(sale.cidade || '').trim();
    let cidadeId = String(sale.cidade_id || '').trim();

    const citiesSheet = getOptionalSheet_(ss, 'Cidades');
    const citiesList =
      citiesSheet && citiesSheet.getLastRow() >= 2
        ? readSheetObjects_(citiesSheet, SHEET_SCHEMAS.Cidades)
        : DEFAULT_CITIES;

    if (!cidadeId && cidade) {
      const matchedCity = citiesList.find(function (c) {
        return String(c.nome || '').trim().toLowerCase() === cidade.toLowerCase();
      });
      if (matchedCity) cidadeId = matchedCity.id;
    } else if (cidadeId && !cidade) {
      const matchedCityById = citiesList.find(function (c) {
        return c.id === cidadeId;
      });
      if (matchedCityById) cidade = matchedCityById.nome;
    }

    // Resolve ou auto-cadastra cliente com ID único na aba Clientes
    let resolvedClientId = String(sale.cliente_id || '').trim();
    const normalizedClientKey = clienteNome.toLowerCase();
    if (
      normalizedClientKey &&
      normalizedClientKey !== 'consumidor final' &&
      normalizedClientKey !== 'cliente avulso'
    ) {
      const clientsSheet = getOrCreateSheetWithSchema_(ss, 'Clientes', SHEET_SCHEMAS.Clientes);
      const existingClients = readSheetObjects_(clientsSheet, SHEET_SCHEMAS.Clientes);
      let clientIdx = resolvedClientId
        ? existingClients.findIndex(function (c) {
            return c.id === resolvedClientId;
          })
        : -1;
      if (clientIdx < 0) {
        clientIdx = existingClients.findIndex(function (c) {
          const sameName = String(c.nome || '').trim().toLowerCase() === normalizedClientKey;
          const cCityId = String(c.cidade_id || '').trim();
          const cCityName = String(c.cidade || '').trim().toLowerCase();
          return (
            sameName &&
            ((cidadeId && cCityId === cidadeId) ||
              (cidade && cCityName === cidade.toLowerCase()) ||
              (!cCityId && !cCityName))
          );
        });
      }

      if (clientIdx < 0) {
        resolvedClientId = resolvedClientId || generateId_('cli');
        const newClient = {
          id: resolvedClientId,
          nome: clienteNome,
          telefone: clienteTelefone,
          cidade: cidade,
          observacao: '',
          atualizado_em: nowIso,
          cidade_id: cidadeId,
        };
        clientsSheet.appendRow(objectToRow_(newClient, SHEET_SCHEMAS.Clientes.headers));
      } else {
        const targetClient = existingClients[clientIdx];
        resolvedClientId = targetClient.id || resolvedClientId || generateId_('cli');
        targetClient.id = resolvedClientId;
        let changedClient = false;
        if (!String(targetClient.cidade_id || '').trim() && cidadeId) {
          targetClient.cidade_id = cidadeId;
          changedClient = true;
        }
        if (!String(targetClient.cidade || '').trim() && cidade) {
          targetClient.cidade = cidade;
          changedClient = true;
        }
        if (!String(targetClient.telefone || '').trim() && clienteTelefone) {
          targetClient.telefone = clienteTelefone;
          changedClient = true;
        }
        if (changedClient) {
          targetClient.atualizado_em = nowIso;
          clientsSheet
            .getRange(clientIdx + 2, 1, 1, SHEET_SCHEMAS.Clientes.headers.length)
            .setValues([objectToRow_(targetClient, SHEET_SCHEMAS.Clientes.headers)]);
        }
      }
    }

    ensureSheetHeaders_(salesSheet, SHEET_SCHEMAS.Vendas.headers);
    ensureSheetHeaders_(installmentsSheet, SHEET_SCHEMAS.FiadoParcelas.headers);

    const saleObj = {
      id: saleId,
      data: saleDate,
      cliente_nome: clienteNome,
      cliente_telefone: clienteTelefone,
      forma_pagamento: formaPagamento,
      valor_total: valorTotal,
      valor_pago: valorPago,
      custo_total: custoTotal,
      lucro_total: lucroTotal,
      status_pagamento: statusPagamento,
      observacao: String(sale.observacao || '').trim(),
      origem: String(sale.origem || (payload.photoBase64 ? 'foto_ia' : 'manual')).trim(),
      foto_url: fotoUrl,
      cidade: cidade,
      cliente_id: resolvedClientId,
      cidade_id: cidadeId,
    };

    const installmentRows = [];
    if (formaPagamento === 'fiado' || installmentsInput.length > 0) {
      const remainingToFinance = round2_(Math.max(0, valorTotal - valorPago));
      if (installmentsInput.length > 0) {
        installmentsInput.forEach(function (inst, index) {
          const valPrev = installmentExpectedValue_(inst);
          // Parcelas novas nascem sem pagamento: a entrada fica em Vendas.valor_pago
          // (validateSaleInstallments_ recusa valor_pago > 0 vindo do cliente).
          const valPaid = 0;
          installmentRows.push({
            id: String(inst.id || '').trim() || generateId_('parc'),
            venda_id: saleId,
            cliente_nome: clienteNome,
            cliente_telefone: clienteTelefone,
            numero_parcela: toNumber_(inst.numero_parcela, index + 1),
            data_prevista: normalizeDateString_(inst.data_prevista || inst.date || saleDate),
            valor_previsto: valPrev,
            valor_pago: valPaid,
            data_pagamento: '',
            status: resolveInstallmentStatus_(valPrev, valPaid),
            cidade: cidade,
            cliente_id: resolvedClientId,
            cidade_id: cidadeId,
          });
        });
      } else if (remainingToFinance > 0) {
        installmentRows.push({
          id: generateId_('parc'),
          venda_id: saleId,
          cliente_nome: clienteNome,
          cliente_telefone: clienteTelefone,
          numero_parcela: 1,
          data_prevista: addDaysIso_(saleDate, 30),
          valor_previsto: remainingToFinance,
          valor_pago: 0,
          data_pagamento: '',
          status: 'pendente',
          cidade: cidade,
          cliente_id: resolvedClientId,
          cidade_id: cidadeId,
        });
      }
    }

    salesSheet.appendRow(objectToRow_(saleObj, SHEET_SCHEMAS.Vendas.headers));
    appendRowsBatch_(saleItemsSheet, SHEET_SCHEMAS.VendaItens.headers, saleItemRows);
    if (installmentRows.length > 0) {
      appendRowsBatch_(installmentsSheet, SHEET_SCHEMAS.FiadoParcelas.headers, installmentRows);
    }
    rewriteSheetRows_(productsSheet, SHEET_SCHEMAS.Produtos.headers, products);
    if (consignmentMoveRows.length > 0) {
      const movesSheet = getOrCreateSheetWithSchema_(
        ss,
        'ConsignadoMovimentos',
        SHEET_SCHEMAS.ConsignadoMovimentos
      );
      appendRowsBatch_(movesSheet, SHEET_SCHEMAS.ConsignadoMovimentos.headers, consignmentMoveRows);
    }

    return {
      ok: true,
      saleId: saleId,
      fotoUrl: fotoUrl,
      data: readAllData_(ss),
    };
  });
}

function handlePayInstallment_(ss, payload) {
  const installmentId = String(payload.installmentId || payload.installment_id || payload.id || '').trim();
  if (!installmentId) {
    return { ok: false, error: 'installmentId é obrigatório.' };
  }

  return withScriptLock_(function () {
    const installmentsSheet = getRequiredSheet_(ss, 'FiadoParcelas');
    const salesSheet = getRequiredSheet_(ss, 'Vendas');

    const installments = readSheetObjects_(installmentsSheet, SHEET_SCHEMAS.FiadoParcelas);
    const idx = installments.findIndex(function (inst) {
      return inst.id === installmentId;
    });
    if (idx < 0) {
      return { ok: false, error: 'Parcela não encontrada: ' + installmentId };
    }

    const target = installments[idx];
    const valorPrevisto = toNumber_(target.valor_previsto, 0);
    const currentPaid = toNumber_(target.valor_pago, 0);

    let newPaid;
    if (payload.amount !== undefined && payload.amount !== null) {
      newPaid = round2_(currentPaid + toNumber_(payload.amount, 0));
    } else if (payload.valorPago !== undefined && payload.valorPago !== null) {
      newPaid = round2_(toNumber_(payload.valorPago, valorPrevisto));
    } else if (payload.valor_pago !== undefined && payload.valor_pago !== null) {
      newPaid = round2_(toNumber_(payload.valor_pago, valorPrevisto));
    } else {
      newPaid = round2_(valorPrevisto);
    }

    if (newPaid < 0) newPaid = 0;
    if (valorPrevisto > 0 && newPaid > valorPrevisto) newPaid = round2_(valorPrevisto);

    const paymentDate = normalizeDateString_(
      payload.dataPagamento || payload.data_pagamento || new Date().toISOString().slice(0, 10)
    );

    target.valor_pago = newPaid;
    target.data_pagamento = newPaid > 0 ? paymentDate : '';
    target.status = resolveInstallmentStatus_(valorPrevisto, newPaid);

    installmentsSheet
      .getRange(idx + 2, 1, 1, SHEET_SCHEMAS.FiadoParcelas.headers.length)
      .setValues([objectToRow_(target, SHEET_SCHEMAS.FiadoParcelas.headers)]);

    // Atualiza valor_pago da venda pai pela DIFERENÇA paga nesta parcela (preserva a entrada e
    // não infla o pago quando as parcelas antigas não fecham com o saldo da venda).
    const installmentDelta = round2_(newPaid - currentPaid);
    const sales = readSheetObjects_(salesSheet, SHEET_SCHEMAS.Vendas);
    const saleIdx = sales.findIndex(function (s) {
      return s.id === target.venda_id;
    });

    if (saleIdx >= 0) {
      const parentSale = sales[saleIdx];
      const saleTotal = toNumber_(parentSale.valor_total, 0);
      const salePaidBefore = toNumber_(parentSale.valor_pago, 0);
      const updatedSalePaid = Math.min(
        saleTotal,
        Math.max(0, round2_(salePaidBefore + installmentDelta))
      );

      parentSale.valor_pago = updatedSalePaid;
      parentSale.status_pagamento = resolvePaymentStatus_(saleTotal, updatedSalePaid);

      salesSheet
        .getRange(saleIdx + 2, 1, 1, SHEET_SCHEMAS.Vendas.headers.length)
        .setValues([objectToRow_(parentSale, SHEET_SCHEMAS.Vendas.headers)]);
    }

    return {
      ok: true,
      data: readAllData_(ss),
    };
  });
}

function handleSaveClient_(ss, payload) {
  const input = payload.client || payload;
  const nome = String(input && input.nome ? input.nome : '').trim();
  if (!nome) {
    return { ok: false, error: 'Nome do cliente é obrigatório.' };
  }

  const syncHistoryMode = String(payload.syncHistoryMode || 'none').trim();
  const previousName = String(payload.previousName || '').trim();

  return withScriptLock_(function () {
    const clientsSheet = getOrCreateSheetWithSchema_(ss, 'Clientes', SHEET_SCHEMAS.Clientes);
    const schema = SHEET_SCHEMAS.Clientes;
    const rows = readSheetObjects_(clientsSheet, schema);

    const nowIso = new Date().toISOString();
    const inputId = String(input.id || '').trim();
    const matchName = (previousName || nome).toLowerCase();

    let existingIndex = -1;
    if (inputId) {
      existingIndex = rows.findIndex(function (r) {
        return r.id === inputId;
      });
    }
    if (existingIndex < 0) {
      existingIndex = rows.findIndex(function (r) {
        return String(r.nome || '').trim().toLowerCase() === matchName;
      });
    }

    const existing = existingIndex >= 0 ? rows[existingIndex] : {};
    const resolvedId = inputId || existing.id || generateId_('cli');
    const resolvedCidade = String(
      input.cidade !== undefined ? input.cidade : existing.cidade || ''
    ).trim();
    let resolvedCidadeId = String(
      input.cidade_id !== undefined ? input.cidade_id : existing.cidade_id || ''
    ).trim();
    if (!resolvedCidadeId && resolvedCidade) {
      const citiesSheet = getOptionalSheet_(ss, 'Cidades');
      const citiesList =
        citiesSheet && citiesSheet.getLastRow() >= 2
          ? readSheetObjects_(citiesSheet, SHEET_SCHEMAS.Cidades)
          : DEFAULT_CITIES;
      const foundCity = citiesList.find(function (c) {
        return String(c.nome || '').trim().toLowerCase() === resolvedCidade.toLowerCase();
      });
      if (foundCity) resolvedCidadeId = foundCity.id;
    }
    const resolvedTelefone = String(
      input.telefone !== undefined ? input.telefone : existing.telefone || ''
    ).trim();

    const duplicate = rows.find(function (r) {
      if (r.id === resolvedId) return false;
      const sameName = String(r.nome || '').trim().toLowerCase() === nome.toLowerCase();
      if (!sameName) return false;
      const rCityId = String(r.cidade_id || '').trim();
      const rCityName = String(r.cidade || '').trim().toLowerCase();
      if (resolvedCidadeId && rCityId) return resolvedCidadeId === rCityId;
      return resolvedCidade.toLowerCase() === rCityName;
    });
    if (duplicate) {
      return {
        ok: false,
        error: 'Já existe um cliente cadastrado com esse nome nesta cidade.',
      };
    }

    const clientObj = {
      id: resolvedId,
      nome: nome,
      telefone: resolvedTelefone,
      cidade: resolvedCidade,
      observacao: String(
        input.observacao !== undefined ? input.observacao : existing.observacao || ''
      ).trim(),
      atualizado_em: nowIso,
      cidade_id: resolvedCidadeId,
    };

    const rowValues = objectToRow_(clientObj, schema.headers);
    if (existingIndex >= 0) {
      clientsSheet.getRange(existingIndex + 2, 1, 1, schema.headers.length).setValues([rowValues]);
    } else {
      clientsSheet.appendRow(rowValues);
    }

    if (syncHistoryMode === 'missing_only' || syncHistoryMode === 'all') {
      const targetNames = {};
      targetNames[nome.toLowerCase()] = true;
      if (previousName) targetNames[previousName.toLowerCase()] = true;

      function matchesClientRecord_(rec) {
        const recClientId = String(rec.cliente_id || '').trim();
        if (recClientId) return recClientId === resolvedId;
        const key = String(rec.cliente_nome || '').trim().toLowerCase();
        return Boolean(targetNames[key]);
      }

      const salesSheet = getRequiredSheet_(ss, 'Vendas');
      ensureSheetHeaders_(salesSheet, SHEET_SCHEMAS.Vendas.headers);
      const sales = readSheetObjects_(salesSheet, SHEET_SCHEMAS.Vendas);
      let salesChanged = false;

      sales.forEach(function (sale) {
        if (!matchesClientRecord_(sale)) return;
        const currentCity = String(sale.cidade || '').trim();
        const currentCityId = String(sale.cidade_id || '').trim();
        if (syncHistoryMode === 'all') {
          if (
            currentCity !== resolvedCidade ||
            currentCityId !== resolvedCidadeId ||
            sale.cliente_id !== resolvedId ||
            sale.cliente_nome !== nome ||
            (resolvedTelefone && sale.cliente_telefone !== resolvedTelefone)
          ) {
            sale.cliente_id = resolvedId;
            sale.cidade_id = resolvedCidadeId;
            sale.cidade = resolvedCidade;
            sale.cliente_nome = nome;
            if (resolvedTelefone) sale.cliente_telefone = resolvedTelefone;
            salesChanged = true;
          }
        } else if (syncHistoryMode === 'missing_only' && !currentCity && !currentCityId && resolvedCidade) {
          sale.cliente_id = sale.cliente_id || resolvedId;
          sale.cidade_id = resolvedCidadeId;
          sale.cidade = resolvedCidade;
          salesChanged = true;
        }
      });

      if (salesChanged) {
        rewriteSheetRows_(salesSheet, SHEET_SCHEMAS.Vendas.headers, sales);
      }

      const instSheet = getRequiredSheet_(ss, 'FiadoParcelas');
      ensureSheetHeaders_(instSheet, SHEET_SCHEMAS.FiadoParcelas.headers);
      const installments = readSheetObjects_(instSheet, SHEET_SCHEMAS.FiadoParcelas);
      let instChanged = false;

      installments.forEach(function (inst) {
        if (!matchesClientRecord_(inst)) return;
        const currentCity = String(inst.cidade || '').trim();
        const currentCityId = String(inst.cidade_id || '').trim();
        if (syncHistoryMode === 'all') {
          if (
            currentCity !== resolvedCidade ||
            currentCityId !== resolvedCidadeId ||
            inst.cliente_id !== resolvedId ||
            inst.cliente_nome !== nome ||
            (resolvedTelefone && inst.cliente_telefone !== resolvedTelefone)
          ) {
            inst.cliente_id = resolvedId;
            inst.cidade_id = resolvedCidadeId;
            inst.cidade = resolvedCidade;
            inst.cliente_nome = nome;
            if (resolvedTelefone) inst.cliente_telefone = resolvedTelefone;
            instChanged = true;
          }
        } else if (syncHistoryMode === 'missing_only' && !currentCity && !currentCityId && resolvedCidade) {
          inst.cliente_id = inst.cliente_id || resolvedId;
          inst.cidade_id = resolvedCidadeId;
          inst.cidade = resolvedCidade;
          instChanged = true;
        }
      });

      if (instChanged) {
        rewriteSheetRows_(instSheet, SHEET_SCHEMAS.FiadoParcelas.headers, installments);
      }
    }

    return {
      ok: true,
      client: clientObj,
      data: readAllData_(ss),
    };
  });
}

/* ============================================================================
 * Consignado (fornecedores, retiradas, devoluções e acertos)
 * Regras espelhadas em apps/web/src/lib/consignment.ts.
 * ============================================================================ */

function normalizeStockSource_(val) {
  const raw = String(val || '').trim().toLowerCase();
  return raw === 'proprio' || raw === 'fornecedor' ? raw : 'auto';
}

/** Lotes = retiradas, com o saldo que ainda está com o cliente, do mais antigo para o mais novo. */
function buildConsignmentLots_(moves) {
  const lots = [];
  const byId = {};
  moves.forEach(function (m, idx) {
    if (String(m.tipo) !== 'retirada') return;
    const loteId = String(m.lote_id || m.id);
    const lot = {
      lote_id: loteId,
      fornecedor_id: String(m.fornecedor_id || ''),
      fornecedor_nome: String(m.fornecedor_nome || ''),
      produto_id: String(m.produto_id || ''),
      produto_nome: String(m.produto_nome || ''),
      data: String(m.data || ''),
      preco_repasse: toNumber_(m.preco_repasse, 0),
      saldo: toNumber_(m.quantidade, 0),
      ordem: idx,
    };
    byId[loteId] = lot;
    lots.push(lot);
  });
  moves.forEach(function (m) {
    if (String(m.tipo) === 'retirada') return;
    const lot = byId[String(m.lote_id || '')];
    if (lot) lot.saldo = round4_(lot.saldo + toNumber_(m.quantidade, 0));
  });
  lots.sort(function (a, b) {
    if (a.data === b.data) return a.ordem - b.ordem;
    return a.data < b.data ? -1 : 1;
  });
  return lots;
}

/** Baixa `qty` do produto dos lotes com saldo (altera lot.saldo). */
function allocateConsignment_(lots, produtoId, qty, fornecedorId) {
  let remaining = qty;
  const allocations = [];
  for (var i = 0; i < lots.length; i++) {
    if (remaining <= 1e-9) break;
    const lot = lots[i];
    if (lot.produto_id !== produtoId || lot.saldo <= 1e-9) continue;
    if (fornecedorId && lot.fornecedor_id !== fornecedorId) continue;
    const take = Math.min(lot.saldo, remaining);
    lot.saldo = round4_(lot.saldo - take);
    remaining = round4_(remaining - take);
    allocations.push({ lot: lot, quantidade: round4_(take) });
  }
  return { allocations: allocations, remaining: Math.max(0, remaining) };
}

/** Quanto foi gerado de dívida (vendas) e pago (acertos) a um fornecedor. */
function computeSupplierBalance_(moves, settlements, fornecedorId) {
  let devido = 0;
  let pago = 0;
  let agendado = 0;
  moves.forEach(function (m) {
    if (String(m.fornecedor_id) === fornecedorId) devido += toNumber_(m.valor_devido, 0);
  });
  settlements.forEach(function (s) {
    if (String(s.fornecedor_id) !== fornecedorId || String(s.status) === 'cancelado') return;
    const paid = toNumber_(s.valor_pago, 0);
    pago += paid;
    agendado += Math.max(0, toNumber_(s.valor_previsto, 0) - paid);
  });
  return { devido: round2_(devido), pago: round2_(pago), deve: round2_(devido - pago), agendado: round2_(agendado) };
}

function resolveSettlementStatus_(previsto, pago, current) {
  if (current === 'cancelado') return 'cancelado';
  if (pago > 0 && pago >= previsto - 0.01) return 'pago';
  if (pago > 0) return 'parcial';
  return 'agendado';
}

function formatMoneyBR_(n) {
  return round2_(n).toFixed(2).replace('.', ',');
}

function findSupplier_(ss, fornecedorId) {
  const sheet = getOrCreateSheetWithSchema_(ss, 'Fornecedores', SHEET_SCHEMAS.Fornecedores);
  const suppliers = readSheetObjects_(sheet, SHEET_SCHEMAS.Fornecedores);
  const found = suppliers.find(function (s) {
    return s.id === fornecedorId;
  });
  if (!found) throw new Error('Fornecedor não encontrado: ' + fornecedorId);
  return found;
}

function handleSaveSupplier_(ss, payload) {
  const input = payload.supplier || {};
  const nome = String(input.nome || '').trim();
  if (!nome) return { ok: false, error: 'Nome do fornecedor é obrigatório.' };

  return withScriptLock_(function () {
    const sheet = getOrCreateSheetWithSchema_(ss, 'Fornecedores', SHEET_SCHEMAS.Fornecedores);
    const rows = readSheetObjects_(sheet, SHEET_SCHEMAS.Fornecedores);
    const id = String(input.id || '').trim() || generateId_('forn');
    const duplicate = rows.find(function (r) {
      return r.id !== id && String(r.nome || '').trim().toLowerCase() === nome.toLowerCase();
    });
    if (duplicate) return { ok: false, error: 'Já existe um fornecedor chamado "' + nome + '".' };

    const obj = {
      id: id,
      nome: nome,
      telefone: String(input.telefone || '').trim(),
      observacao: String(input.observacao || '').trim(),
      ativo: input.ativo === undefined ? true : toBoolean_(input.ativo),
      atualizado_em: new Date().toISOString(),
    };
    const idx = rows.findIndex(function (r) {
      return r.id === id;
    });
    if (idx >= 0) {
      sheet
        .getRange(idx + 2, 1, 1, SHEET_SCHEMAS.Fornecedores.headers.length)
        .setValues([objectToRow_(obj, SHEET_SCHEMAS.Fornecedores.headers)]);
    } else {
      appendRowsBatch_(sheet, SHEET_SCHEMAS.Fornecedores.headers, [obj]);
    }
    return { ok: true, supplierId: id, data: readAllData_(ss) };
  });
}

/** Retirada (pegou do fornecedor) ou devolução (devolveu a sobra). Idempotente pelo id do lançamento. */
function handleRecordConsignment_(ss, payload) {
  const entry = payload.entry || {};
  const items = Array.isArray(payload.items) ? payload.items : [];
  const tipo = String(entry.tipo || '').trim();
  const registroId = String(entry.id || '').trim();
  const fornecedorId = String(entry.fornecedor_id || '').trim();

  if (tipo !== 'retirada' && tipo !== 'devolucao') {
    return { ok: false, error: 'Tipo de lançamento do consignado inválido: ' + tipo };
  }
  if (!registroId) return { ok: false, error: 'Lançamento sem id.' };
  if (!fornecedorId) return { ok: false, error: 'Escolha o fornecedor.' };
  if (items.length === 0) return { ok: false, error: 'Adicione ao menos um item.' };

  return withScriptLock_(function () {
    const movesSheet = getOrCreateSheetWithSchema_(ss, 'ConsignadoMovimentos', SHEET_SCHEMAS.ConsignadoMovimentos);
    const moves = readSheetObjects_(movesSheet, SHEET_SCHEMAS.ConsignadoMovimentos);
    const already = moves.some(function (m) {
      return m.registro_id === registroId;
    });
    if (already) return { ok: true, duplicate: true, data: readAllData_(ss) };

    const supplier = findSupplier_(ss, fornecedorId);
    const products = readSheetObjects_(getRequiredSheet_(ss, 'Produtos'), SHEET_SCHEMAS.Produtos);
    const productById = indexById_(products, 'id');
    const data = normalizeDateString_(entry.data || new Date().toISOString().slice(0, 10));
    const observacao = String(entry.observacao || '').trim();
    const lots = buildConsignmentLots_(moves);
    const newRows = [];

    items.forEach(function (item) {
      const produtoId = String(item.produto_id || '').trim();
      const prod = productById[produtoId];
      if (!prod) throw new Error('Produto não encontrado: ' + produtoId);
      const qty = toNumber_(item.quantidade, 0);
      if (qty <= 0) throw new Error('Quantidade inválida para ' + prod.nome + '.');

      if (tipo === 'retirada') {
        const preco = toNumber_(item.preco_repasse, 0);
        if (preco <= 0) throw new Error('Informe o preço de repasse de ' + prod.nome + '.');
        const id = generateId_('cmov');
        newRows.push({
          id: id,
          registro_id: registroId,
          data: data,
          tipo: 'retirada',
          fornecedor_id: supplier.id,
          fornecedor_nome: supplier.nome,
          produto_id: prod.id,
          produto_nome: prod.nome,
          quantidade: round4_(qty),
          preco_repasse: round2_(preco),
          valor_devido: 0,
          venda_id: '',
          lote_id: id,
          observacao: observacao,
        });
        return;
      }

      const res = allocateConsignment_(lots, prod.id, qty, supplier.id);
      if (res.remaining > 1e-9) {
        throw new Error(
          'Não dá para devolver ' + qty + ' de ' + prod.nome + ': só ' + round4_(qty - res.remaining) +
            ' está consignado com ' + supplier.nome + '.'
        );
      }
      res.allocations.forEach(function (a) {
        newRows.push({
          id: generateId_('cmov'),
          registro_id: registroId,
          data: data,
          tipo: 'devolucao',
          fornecedor_id: supplier.id,
          fornecedor_nome: supplier.nome,
          produto_id: prod.id,
          produto_nome: prod.nome,
          quantidade: -a.quantidade,
          preco_repasse: round2_(a.lot.preco_repasse),
          valor_devido: 0,
          venda_id: '',
          lote_id: a.lot.lote_id,
          observacao: observacao,
        });
      });
    });

    appendRowsBatch_(movesSheet, SHEET_SCHEMAS.ConsignadoMovimentos.headers, newRows);
    return { ok: true, data: readAllData_(ss) };
  });
}

/** Agenda um acerto: o cliente escolhe a data e o valor que vai pagar ao fornecedor. */
function handleScheduleSettlement_(ss, payload) {
  const input = payload.settlement || {};
  const id = String(input.id || '').trim();
  const fornecedorId = String(input.fornecedor_id || '').trim();
  const valor = round2_(toNumber_(input.valor_previsto, 0));
  if (!id) return { ok: false, error: 'Acerto sem id.' };
  if (!fornecedorId) return { ok: false, error: 'Escolha o fornecedor.' };
  if (!(valor > 0)) return { ok: false, error: 'O valor do acerto precisa ser maior que zero.' };

  return withScriptLock_(function () {
    const sheet = getOrCreateSheetWithSchema_(ss, 'ConsignadoAcertos', SHEET_SCHEMAS.ConsignadoAcertos);
    if (sheetHasId_(sheet, id)) return { ok: true, duplicate: true, data: readAllData_(ss) };

    const supplier = findSupplier_(ss, fornecedorId);
    const balance = computeSupplierBalance_(
      readOptionalSheetObjects_(ss, 'ConsignadoMovimentos'),
      readSheetObjects_(sheet, SHEET_SCHEMAS.ConsignadoAcertos),
      fornecedorId
    );
    const livre = round2_(balance.deve - balance.agendado);
    if (valor > livre + 0.01) {
      return {
        ok: false,
        error:
          livre > 0.01
            ? 'Só falta agendar ' + formatMoneyBR_(livre) + ' para este fornecedor.'
            : 'Não há valor devido sem data para agendar com este fornecedor.',
      };
    }

    appendRowsBatch_(sheet, SHEET_SCHEMAS.ConsignadoAcertos.headers, [
      {
        id: id,
        fornecedor_id: supplier.id,
        fornecedor_nome: supplier.nome,
        data_prevista: normalizeDateString_(input.data_prevista || new Date().toISOString().slice(0, 10)),
        valor_previsto: valor,
        valor_pago: 0,
        data_pagamento: '',
        status: 'agendado',
        forma_pagamento: '',
        observacao: String(input.observacao || '').trim(),
      },
    ]);
    return { ok: true, data: readAllData_(ss) };
  });
}

/**
 * Pagamento ao fornecedor. Se o id for de um acerto agendado, grava o total pago nele
 * (valor absoluto, então reenviar não soma duas vezes); senão cria um acerto já pago.
 */
function handlePaySettlement_(ss, payload) {
  const input = payload.settlement || {};
  const id = String(input.id || '').trim();
  const fornecedorId = String(input.fornecedor_id || '').trim();
  const valorPago = round2_(toNumber_(input.valor_pago, 0));
  if (!id) return { ok: false, error: 'Pagamento sem id.' };
  if (!(valorPago > 0)) return { ok: false, error: 'O valor pago precisa ser maior que zero.' };

  return withScriptLock_(function () {
    const sheet = getOrCreateSheetWithSchema_(ss, 'ConsignadoAcertos', SHEET_SCHEMAS.ConsignadoAcertos);
    const settlements = readSheetObjects_(sheet, SHEET_SCHEMAS.ConsignadoAcertos);
    const idx = settlements.findIndex(function (s) {
      return s.id === id;
    });
    const existing = idx >= 0 ? settlements[idx] : null;
    if (existing && existing.status === 'cancelado') {
      return { ok: false, error: 'Este acerto foi cancelado.' };
    }
    const targetSupplierId = existing ? String(existing.fornecedor_id) : fornecedorId;
    if (!targetSupplierId) return { ok: false, error: 'Escolha o fornecedor.' };

    const pagoAntes = existing ? toNumber_(existing.valor_pago, 0) : 0;
    if (existing && Math.abs(pagoAntes - valorPago) < 0.005) {
      return { ok: true, duplicate: true, data: readAllData_(ss) };
    }
    const balance = computeSupplierBalance_(
      readOptionalSheetObjects_(ss, 'ConsignadoMovimentos'),
      settlements,
      targetSupplierId
    );
    if (round2_(valorPago - pagoAntes) > balance.deve + 0.01) {
      return {
        ok: false,
        error: 'O pagamento passa do que é devido ao fornecedor (deve ' + formatMoneyBR_(balance.deve) + ').',
      };
    }

    const dataPagamento = normalizeDateString_(input.data_pagamento || new Date().toISOString().slice(0, 10));
    const formaPagamento = String(input.forma_pagamento || '').trim();
    const observacao = String(input.observacao || '').trim();

    if (existing) {
      const previsto = Math.max(toNumber_(existing.valor_previsto, 0), valorPago);
      existing.valor_previsto = round2_(previsto);
      existing.valor_pago = valorPago;
      existing.data_pagamento = dataPagamento;
      existing.status = resolveSettlementStatus_(previsto, valorPago, existing.status);
      if (formaPagamento) existing.forma_pagamento = formaPagamento;
      if (observacao) existing.observacao = observacao;
      sheet
        .getRange(idx + 2, 1, 1, SHEET_SCHEMAS.ConsignadoAcertos.headers.length)
        .setValues([objectToRow_(existing, SHEET_SCHEMAS.ConsignadoAcertos.headers)]);
    } else {
      const supplier = findSupplier_(ss, targetSupplierId);
      appendRowsBatch_(sheet, SHEET_SCHEMAS.ConsignadoAcertos.headers, [
        {
          id: id,
          fornecedor_id: supplier.id,
          fornecedor_nome: supplier.nome,
          data_prevista: dataPagamento,
          valor_previsto: valorPago,
          valor_pago: valorPago,
          data_pagamento: dataPagamento,
          status: 'pago',
          forma_pagamento: formaPagamento,
          observacao: observacao,
        },
      ]);
    }
    return { ok: true, data: readAllData_(ss) };
  });
}

/** Cancela um acerto agendado que ainda não teve pagamento. */
function handleCancelSettlement_(ss, payload) {
  const id = String((payload.settlement && payload.settlement.id) || payload.id || '').trim();
  if (!id) return { ok: false, error: 'Acerto sem id.' };
  return withScriptLock_(function () {
    const sheet = getOrCreateSheetWithSchema_(ss, 'ConsignadoAcertos', SHEET_SCHEMAS.ConsignadoAcertos);
    const settlements = readSheetObjects_(sheet, SHEET_SCHEMAS.ConsignadoAcertos);
    const idx = settlements.findIndex(function (s) {
      return s.id === id;
    });
    if (idx < 0) return { ok: false, error: 'Acerto não encontrado.' };
    const s = settlements[idx];
    if (s.status === 'cancelado') return { ok: true, duplicate: true, data: readAllData_(ss) };
    if (toNumber_(s.valor_pago, 0) > 0) {
      return { ok: false, error: 'Este acerto já tem pagamento e não pode ser cancelado.' };
    }
    s.status = 'cancelado';
    sheet
      .getRange(idx + 2, 1, 1, SHEET_SCHEMAS.ConsignadoAcertos.headers.length)
      .setValues([objectToRow_(s, SHEET_SCHEMAS.ConsignadoAcertos.headers)]);
    return { ok: true, data: readAllData_(ss) };
  });
}

function handleSaveCities_(ss, payload) {
  const inputCities = Array.isArray(payload.cities) ? payload.cities : [];
  if (inputCities.length === 0) {
    return { ok: false, error: 'Informe ao menos uma cidade.' };
  }

  return withScriptLock_(function () {
    const citiesSheet = getOrCreateSheetWithSchema_(ss, 'Cidades', SHEET_SCHEMAS.Cidades);
    const seen = {};
    const sanitized = [];

    inputCities.forEach(function (c) {
      const nome = String(c && c.nome ? c.nome : '').trim();
      if (!nome) return;
      const key = nome.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      sanitized.push({
        id: String(c.id || '').trim() || generateId_('cid'),
        nome: nome,
        cor: String(c.cor || 'slate').trim() || 'slate',
        ativa: c.ativa !== undefined ? toBoolean_(c.ativa) : true,
      });
    });

    if (sanitized.length === 0) {
      return { ok: false, error: 'Nenhuma cidade válida informada.' };
    }

    rewriteSheetRows_(citiesSheet, SHEET_SCHEMAS.Cidades.headers, sanitized);

    return {
      ok: true,
      data: readAllData_(ss),
    };
  });
}

function handleExtractFromImage_(ss, payload, props) {
  const apiKey = String(props.getProperty('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY não configurada nas Propriedades do Script no Apps Script.',
    };
  }

  const rawBase64 = String(payload.imageBase64 || payload.photoBase64 || '').trim();
  if (!rawBase64) {
    return { ok: false, error: 'Imagem em base64 não informada.' };
  }

  let mimeType = String(payload.mimeType || payload.photoMimeType || 'image/jpeg').trim();
  let cleanBase64 = rawBase64;
  const dataUrlMatch = rawBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1];
    cleanBase64 = dataUrlMatch[2];
  }

  const products = readSheetObjects_(getRequiredSheet_(ss, 'Produtos'), SHEET_SCHEMAS.Produtos);
  const baskets = readSheetObjects_(getRequiredSheet_(ss, 'Cestas'), SHEET_SCHEMAS.Cestas);
  const citiesSheet = getOptionalSheet_(ss, 'Cidades');
  const cities =
    citiesSheet && citiesSheet.getLastRow() >= 2
      ? readSheetObjects_(citiesSheet, SHEET_SCHEMAS.Cidades).filter(function (c) {
          return c.ativa;
        })
      : DEFAULT_CITIES;
  const clientsSheet = getOptionalSheet_(ss, 'Clientes');
  const clients = clientsSheet ? readSheetObjects_(clientsSheet, SHEET_SCHEMAS.Clientes) : [];

  const catalogSummary = {
    produtos: products.map(function (p) {
      return {
        id: p.id,
        nome: p.nome,
        unidade: p.unidade,
        preco_venda: p.preco_venda,
        custo_medio: p.custo_medio,
      };
    }),
    cestas: baskets.map(function (b) {
      return {
        id: b.id,
        nome: b.nome,
        preco_venda: b.preco_venda,
      };
    }),
    cidades: cities.map(function (c) {
      return c.nome;
    }),
    clientes: clients.slice(0, 60).map(function (cl) {
      return { nome: cl.nome, cidade: cl.cidade };
    }),
  };

  const hintMode = payload.modeHint ? 'Dica de contexto do usuário: ' + String(payload.modeHint) + '\n' : '';
  const promptText =
    'Você é um assistente especialista em leitura de notas fiscais, recibos, cupons e anotações manuscritas de compras e vendas de cestas básicas no Brasil.\n' +
    hintMode +
    'Analise a imagem enviada e extraia os dados estruturados em JSON estrito.\n' +
    'Catálogo atual da empresa (use para fazer o match mais provável em matchedType/matchedId e identificar cidade/cliente quando visíveis):\n' +
    JSON.stringify(catalogSummary) +
    '\n\nRetorne APENAS um objeto JSON com exatamente esta estrutura:\n' +
    '{\n' +
    '  "mode": "compra" | "venda",\n' +
    '  "date": "YYYY-MM-DD",\n' +
    '  "partyName": "Nome do fornecedor (se compra) ou cliente (se venda)",\n' +
    '  "partyPhone": "Telefone se visível ou string vazia",\n' +
    '  "city": "Nome exato de uma cidade da lista em cidades (se venda e identificável na nota/cliente) ou string vazia",\n' +
    '  "paymentMethod": "dinheiro" | "pix" | "cartao" | "fiado",\n' +
    '  "totalAmount": 0,\n' +
    '  "paidAmount": 0,\n' +
    '  "dueDates": [{ "date": "YYYY-MM-DD", "amount": 0 }],\n' +
    '  "notes": "Observações relevantes",\n' +
    '  "items": [\n' +
    '    {\n' +
    '      "matchedType": "produto" | "cesta" | "novo",\n' +
    '      "matchedId": "id do catálogo ou null",\n' +
    '      "rawName": "nome exatamente como aparece na imagem",\n' +
    '      "quantity": 1,\n' +
    '      "unitPrice": 0,\n' +
    '      "confidence": 0.95\n' +
    '    }\n' +
    '  ]\n' +
    '}\n' +
    'Se não houver parcelas/vencimentos explícitos, retorne "dueDates": []. Valores monetários devem ser números decimais (ex: 125.50).';

  const endpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    GEMINI_MODEL +
    ':generateContent?key=' +
    encodeURIComponent(apiKey);

  const requestBody = {
    contents: [
      {
        parts: [
          { text: promptText },
          {
            inline_data: {
              mime_type: mimeType,
              data: cleanBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  };

  const response = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(requestBody),
    muteHttpExceptions: true,
  });

  const statusCode = response.getResponseCode();
  const responseText = response.getContentText();
  if (statusCode < 200 || statusCode >= 300) {
    return {
      ok: false,
      error: 'Erro na API Gemini (' + statusCode + '): ' + responseText,
    };
  }

  const geminiJson = JSON.parse(responseText);
  const candidateText =
    geminiJson &&
    geminiJson.candidates &&
    geminiJson.candidates[0] &&
    geminiJson.candidates[0].content &&
    geminiJson.candidates[0].content.parts &&
    geminiJson.candidates[0].content.parts[0] &&
    geminiJson.candidates[0].content.parts[0].text;

  if (!candidateText) {
    return { ok: false, error: 'Gemini não retornou conteúdo extraível.' };
  }

  const parsed = JSON.parse(candidateText);
  return {
    ok: true,
    extracted: {
      mode: parsed.mode === 'compra' ? 'compra' : 'venda',
      date: normalizeDateString_(parsed.date || new Date().toISOString().slice(0, 10)),
      partyName: String(parsed.partyName || '').trim(),
      partyPhone: String(parsed.partyPhone || '').trim(),
      city: String(parsed.city || '').trim(),
      paymentMethod: String(parsed.paymentMethod || 'dinheiro').toLowerCase(),
      totalAmount: round2_(toNumber_(parsed.totalAmount, 0)),
      paidAmount: round2_(toNumber_(parsed.paidAmount, 0)),
      dueDates: Array.isArray(parsed.dueDates)
        ? parsed.dueDates.map(function (d) {
            return {
              date: normalizeDateString_(d.date || ''),
              amount: round2_(toNumber_(d.amount, 0)),
            };
          })
        : [],
      notes: String(parsed.notes || '').trim(),
      items: Array.isArray(parsed.items)
        ? parsed.items.map(function (it) {
            return {
              matchedType: String(it.matchedType || 'novo'),
              matchedId: it.matchedId ? String(it.matchedId) : null,
              rawName: String(it.rawName || '').trim(),
              quantity: toNumber_(it.quantity, 1),
              unitPrice: round2_(toNumber_(it.unitPrice, 0)),
              confidence: toNumber_(it.confidence, 0),
            };
          })
        : [],
    },
  };
}

/* ============================================================================
 * Armazenamento de Comprovantes no Google Drive
 * ============================================================================ */

/**
 * Salva uma foto em base64 na pasta Comprovantes/YYYY-MM dentro de DRIVE_FOLDER_ID.
 * @param {string} base64
 * @param {string} mimeType
 * @param {string} prefix
 * @return {string} URL do arquivo no Google Drive
 */
function saveReceiptPhoto_(base64, mimeType, prefix) {
  let resolvedMime = String(mimeType || 'image/jpeg').trim();
  let cleanBase64 = String(base64 || '').trim();

  const dataUrlMatch = cleanBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    resolvedMime = dataUrlMatch[1];
    cleanBase64 = dataUrlMatch[2];
  }

  const rootFolder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const receiptsFolder = getOrCreateSubfolder_(rootFolder, RECEIPTS_SUBFOLDER_NAME);

  const monthKey = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM');
  const monthFolder = getOrCreateSubfolder_(receiptsFolder, monthKey);

  const ext = resolvedMime.indexOf('png') >= 0 ? 'png' : resolvedMime.indexOf('webp') >= 0 ? 'webp' : 'jpg';
  const timestamp = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd-HHmmss');
  const fileName = (prefix || 'comprovante') + '-' + timestamp + '-' + generateId_('img').slice(-4) + '.' + ext;

  const bytes = Utilities.base64Decode(cleanBase64);
  const blob = Utilities.newBlob(bytes, resolvedMime, fileName);
  const file = monthFolder.createFile(blob);

  return file.getUrl();
}

function getOrCreateSubfolder_(parentFolder, name) {
  const iter = parentFolder.getFoldersByName(name);
  if (iter.hasNext()) {
    return iter.next();
  }
  return parentFolder.createFolder(name);
}

/* ============================================================================
 * Leitura e Escrita de Planilha
 * ============================================================================ */

function readAllData_(ss) {
  const citiesSheet = getOptionalSheet_(ss, 'Cidades');
  const clientsSheet = getOptionalSheet_(ss, 'Clientes');
  const cities =
    citiesSheet && citiesSheet.getLastRow() >= 2
      ? readSheetObjects_(citiesSheet, SHEET_SCHEMAS.Cidades)
      : DEFAULT_CITIES.map(function (c) {
          return { id: c.id, nome: c.nome, cor: c.cor, ativa: c.ativa };
        });

  return {
    products: readSheetObjects_(getRequiredSheet_(ss, 'Produtos'), SHEET_SCHEMAS.Produtos),
    baskets: readSheetObjects_(getRequiredSheet_(ss, 'Cestas'), SHEET_SCHEMAS.Cestas),
    basketItems: readSheetObjects_(getRequiredSheet_(ss, 'CestaItens'), SHEET_SCHEMAS.CestaItens),
    purchases: readSheetObjects_(getRequiredSheet_(ss, 'Compras'), SHEET_SCHEMAS.Compras),
    purchaseItems: readSheetObjects_(getRequiredSheet_(ss, 'CompraItens'), SHEET_SCHEMAS.CompraItens),
    sales: readSheetObjects_(getRequiredSheet_(ss, 'Vendas'), SHEET_SCHEMAS.Vendas),
    saleItems: readSheetObjects_(getRequiredSheet_(ss, 'VendaItens'), SHEET_SCHEMAS.VendaItens),
    installments: readSheetObjects_(getRequiredSheet_(ss, 'FiadoParcelas'), SHEET_SCHEMAS.FiadoParcelas),
    clients: clientsSheet ? readSheetObjects_(clientsSheet, SHEET_SCHEMAS.Clientes) : [],
    cities: cities,
    suppliers: readOptionalSheetObjects_(ss, 'Fornecedores'),
    consignmentMoves: readOptionalSheetObjects_(ss, 'ConsignadoMovimentos'),
    settlements: readOptionalSheetObjects_(ss, 'ConsignadoAcertos'),
  };
}

/** Lê uma aba que pode ainda não existir (planilhas criadas antes do consignado). */
function readOptionalSheetObjects_(ss, name) {
  const sheet = getOptionalSheet_(ss, name);
  return sheet ? readSheetObjects_(sheet, SHEET_SCHEMAS[name]) : [];
}

function getOptionalSheet_(ss, name) {
  return ss.getSheetByName(name) || null;
}

function ensureSheetHeaders_(sheet, headers) {
  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  const currentHeaders = headerRange.getValues()[0];
  const needsHeaders = headers.some(function (h, idx) {
    return String(currentHeaders[idx] || '').trim() !== h;
  });
  if (needsHeaders) {
    headerRange.setValues([headers]);
    headerRange
      .setBackground(HEADER_BG_COLOR)
      .setFontColor(HEADER_TEXT_COLOR)
      .setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}

function getOrCreateSheetWithSchema_(ss, name, schema) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  ensureSheetHeaders_(sheet, schema.headers);
  return sheet;
}

function getRequiredSheet_(ss, name) {
  const sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error('Aba obrigatória não encontrada: ' + name + '. Execute setupPlanilha() primeiro.');
  }
  return sheet;
}

function readSheetObjects_(sheet, schema) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }

  const numCols = schema.headers.length;
  const maxCols = Math.min(numCols, Math.max(1, sheet.getLastColumn()));
  const values = sheet.getRange(2, 1, lastRow - 1, maxCols).getValues();
  const numericSet = {};
  schema.numericFields.forEach(function (f) {
    numericSet[f] = true;
  });
  const booleanSet = {};
  schema.booleanFields.forEach(function (f) {
    booleanSet[f] = true;
  });

  const result = [];
  for (var i = 0; i < values.length; i++) {
    const row = values[i];
    const hasAnyValue = row.some(function (cell) {
      return cell !== '' && cell !== null && cell !== undefined;
    });
    if (!hasAnyValue) continue;

    const obj = {};
    for (var c = 0; c < numCols; c++) {
      const key = schema.headers[c];
      const rawVal = c < row.length ? row[c] : '';

      if (numericSet[key]) {
        obj[key] = toNumber_(rawVal, 0);
      } else if (booleanSet[key]) {
        obj[key] = toBoolean_(rawVal);
      } else if (rawVal instanceof Date) {
        obj[key] =
          key === 'atualizado_em'
            ? rawVal.toISOString()
            : Utilities.formatDate(rawVal, 'America/Sao_Paulo', 'yyyy-MM-dd');
      } else {
        obj[key] = rawVal === null || rawVal === undefined ? '' : String(rawVal);
      }
    }
    result.push(obj);
  }
  return result;
}

/**
 * Verifica se a coluna `id` (1ª coluna) da aba já contém o id informado.
 * Lê só a coluna de ids para manter a checagem barata.
 */
function sheetHasId_(sheet, id) {
  const target = String(id || '').trim();
  if (!target) return false;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0] === null || values[i][0] === undefined ? '' : values[i][0]).trim() === target) {
      return true;
    }
  }
  return false;
}

function objectToRow_(obj, headers) {
  return headers.map(function (h) {
    const val = obj[h];
    return val === undefined || val === null ? '' : val;
  });
}

function appendRowsBatch_(sheet, headers, objects) {
  if (!objects || objects.length === 0) return;
  const rows = objects.map(function (obj) {
    return objectToRow_(obj, headers);
  });
  const startRow = Math.max(2, sheet.getLastRow() + 1);
  sheet.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
}

function rewriteSheetRows_(sheet, headers, objects) {
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (objects && objects.length > 0) {
    const rows = objects.map(function (obj) {
      return objectToRow_(obj, headers);
    });
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

/* ============================================================================
 * Utilitários
 * ============================================================================ */

function withScriptLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function indexById_(list, key) {
  const map = {};
  list.forEach(function (item) {
    map[item[key]] = item;
  });
  return map;
}

function generateId_(prefix) {
  return (prefix || 'id') + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function toNumber_(val, fallback) {
  if (typeof val === 'number') {
    return isNaN(val) ? fallback : val;
  }
  if (val === null || val === undefined || val === '') {
    return fallback;
  }
  const normalized = String(val).trim().replace(',', '.');
  const parsed = Number(normalized);
  return isNaN(parsed) ? fallback : parsed;
}

function toBoolean_(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val === null || val === undefined ? 'true' : val).trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'nao' || s === 'não' || s === 'no') return false;
  return true;
}

function round2_(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round4_(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

function normalizeDateString_(val) {
  if (!val) return Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'America/Sao_Paulo', 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  // Converte DD/MM/YYYY -> YYYY-MM-DD se necessário
  const brMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    return brMatch[3] + '-' + brMatch[2] + '-' + brMatch[1];
  }
  return str.slice(0, 10);
}

function addDaysIso_(isoDate, days) {
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + days);
  return Utilities.formatDate(dt, 'America/Sao_Paulo', 'yyyy-MM-dd');
}

function installmentExpectedValue_(inst) {
  return round2_(toNumber_(inst.valor_previsto !== undefined ? inst.valor_previsto : inst.amount, 0));
}

function formatMoneyBR_(n) {
  return 'R$ ' + round2_(n).toFixed(2).replace('.', ',');
}

/**
 * Valida as parcelas informadas numa venda contra o saldo (total − entrada).
 * Retorna a mensagem de erro (PT-BR) ou '' quando está tudo certo.
 * Sem parcelas informadas não há o que validar (o fiado gera 1 parcela de 30 dias).
 */
function validateSaleInstallments_(installmentsInput, valorTotal, valorPago) {
  if (!installmentsInput || installmentsInput.length === 0) return '';

  const saldo = round2_(Math.max(0, valorTotal - valorPago));
  if (saldo <= 0.009) {
    return 'Esta venda já está totalmente paga (sem saldo a receber), então não pode ter parcelas.';
  }

  let soma = 0;
  for (let i = 0; i < installmentsInput.length; i++) {
    const inst = installmentsInput[i] || {};
    const valPrev = installmentExpectedValue_(inst);
    if (!(valPrev > 0)) {
      return 'A parcela ' + (i + 1) + ' precisa ter valor maior que zero.';
    }
    if (toNumber_(inst.valor_pago, 0) > 0) {
      return (
        'A parcela ' + (i + 1) + ' já veio com valor pago. Lance o valor recebido na hora como entrada da venda.'
      );
    }
    soma += valPrev;
  }
  soma = round2_(soma);

  if (Math.abs(soma - saldo) > 0.01 + 1e-9) {
    return (
      'A soma das parcelas (' + formatMoneyBR_(soma) + ') não fecha com o saldo a receber (' +
      formatMoneyBR_(saldo) + ' = total ' + formatMoneyBR_(valorTotal) + ' − entrada ' +
      formatMoneyBR_(valorPago) + '). Ajuste os valores das parcelas.'
    );
  }
  return '';
}

function resolvePaymentStatus_(total, paid) {
  if (paid >= total - 0.01) return 'pago';
  if (paid > 0.009) return 'parcial';
  return 'pendente';
}

function resolveInstallmentStatus_(expected, paid) {
  if (paid >= expected - 0.01) return 'pago';
  if (paid > 0.009) return 'parcial';
  return 'pendente';
}
