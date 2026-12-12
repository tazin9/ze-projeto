# Arquitetura do Sistema — CestaGestão

## 1. Visão em Camadas

| Camada | Tecnologia | Localização | Responsabilidade |
| :--- | :--- | :--- | :--- |
| **Apresentação / PWA** | React 19, TypeScript, Tailwind CSS v4, Recharts, Vite PWA | `apps/web/` | UI responsiva mobile-first, cache local (`localStorage`), fila/estado otimista, captura/compressão de imagem e gráficos. |
| **API / Orquestração** | Google Apps Script (V8) | `backend/apps-script/Code.gs` | Autenticação por PIN, lock transacional (`LockService`), cálculo de custo médio, baixa de estoque, controle de fiado, proxy seguro para Gemini. |
| **Persistência Tabular** | Google Sheets (10 abas) | Planilha `1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk` | Banco de dados relacional simples, editável e auditável pelo usuário diretamente no Google Planilhas. |
| **Armazenamento de Mídia** | Google Drive | Pasta `18vMv-weiRubQw0N-ro48eVa5k_jtE8gt` (`Comprovantes/YYYY-MM/`) | Guarda fotos originais de notas de compra e comprovantes de venda/fiado com URL vinculada na linha da transação. |
| **Extração Inteligente (OCR/IA)** | Gemini `gemini-2.5-flash` (`generativelanguage.googleapis.com`) | Chamada via `UrlFetchApp` no Apps Script | Lê imagem base64 + catálogo atual de produtos/cestas e retorna JSON estruturado com itens, quantidades, preços, forma de pagamento e parcelas. |
| **Hospedagem Estática** | GitHub Pages + GitHub Actions | `.github/workflows/deploy.yml` | Build contínuo de `apps/web/dist` após testes Vitest passando. |

---

## 2. Protocolo de Comunicação Front-end ↔ Apps Script

### Por que `Content-Type: text/plain;charset=utf-8`?
Web Apps publicados no Google Apps Script redirecionam e respondem a `POST` simples, mas **não suportam preflight CORS (`OPTIONS`)** acionado por `Content-Type: application/json`.
Por isso:
- O front-end **sempre** envia `fetch(webAppUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ pin, action, ... }) })`.
- O Apps Script lê `e.postData.contents` e faz `JSON.parse(...)`.
- Toda resposta retorna HTTP 200 com JSON `{ ok: boolean, ... }`. Erros de negócio ou PIN inválido retornam `{ ok: false, error: string }` (PIN errado inclui `remainingAttempts`; durante bloqueio: `{ ok: false, error, locked: true, retryAfterSeconds }`).

### Autenticação & Segredos
- **`APP_PIN`**: armazenado em `PropertiesService.getScriptProperties()`. Validado no início de `doPost(e)` (comparação em tempo constante via `safeEqual_`). **Sem PIN padrão:** se `APP_PIN` não existir, `doPost` responde erro pedindo para rodar `setupPlanilha()`, que gera um PIN aleatório de 8 dígitos (e só avisa no log se um PIN existente tiver < 6 caracteres).
- **Limite de tentativas (`checkPin_`):** contador global de falhas no `CacheService` (chave `PIN_GUARD_STATE`, TTL 6h, atualizado sob `LockService`). 5 falhas → bloqueio de 5 min; cada falha após isso dobra o bloqueio até 60 min; acerto zera. Durante o bloqueio o PIN nem é avaliado. Global porque o Web App anônimo não expõe IP.
- **`GEMINI_API_KEY`**: armazenada exclusivamente em `PropertiesService.getScriptProperties()` no Apps Script — **nunca** exposta no bundle JavaScript do front-end.

---

## 3. Contrato de Ações da API (`doPost`)

Todas as requisições exigem `{ pin: string, action: string }`.

### `ping`
- **Request:** `{ pin, action: 'ping' }`
- **Response:** `{ ok: true, companyName: string, spreadsheetUrl: string, driveFolderUrl: string }`

### `syncAll`
- **Request:** `{ pin, action: 'syncAll' }`
- **Response:**
  ```json
  {
    "ok": true,
    "data": {
      "products": [],
      "baskets": [],
      "basketItems": [],
      "purchases": [],
      "purchaseItems": [],
      "sales": [],
      "saleItems": [],
      "installments": [],
      "clients": [],
      "cities": []
    }
  }
  ```

### `saveProduct`
- **Request:** `{ pin, action: 'saveProduct', product: { id?, nome, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, ultimo_custo, preco_venda, ativo } }`
- **Comportamento:** Adquire `LockService.getScriptLock()`, faz upsert por `id` na aba `Produtos`, atualiza `atualizado_em`.
- **Response:** `{ ok: true, product, data }` (snapshot completo via `readAllData_`).

### `saveBasket`
- **Request:** `{ pin, action: 'saveBasket', basket: { id?, nome, descricao, preco_venda, ativo }, items: [{ produto_id, quantidade }] }`
- **Comportamento:** Adquire `LockService`, faz upsert da cesta em `Cestas` e substitui integralmente as linhas daquela `cesta_id` em `CestaItens`.
- **Response:** `{ ok: true, basket, data }`.

### `recordPurchase`
- **Request:**
  ```json
  {
    "pin": "...",
    "action": "recordPurchase",
    "purchase": { "data": "YYYY-MM-DD", "fornecedor": "...", "valor_total": 100, "observacao": "", "origem": "manual|foto_ia" },
    "items": [{ "produto_id": "...", "produto_nome": "...", "quantidade": 10, "custo_unitario": 10, "subtotal": 100 }],
    "photoBase64": "(opcional)",
    "photoMimeType": "image/jpeg"
  }
  ```
- **Comportamento:**
  1. Salva foto em `Comprovantes/YYYY-MM/` (se enviada) e gera `foto_url`.
  2. Grava linha em `Compras` e linhas em `CompraItens`.
  3. Recalcula `custo_medio` ponderado, `ultimo_custo`, `estoque_atual` e `atualizado_em` em `Produtos`.
- **Response:** `{ ok: true, purchaseId, fotoUrl, data }`.

### `recordSale`
- **Request:**
  ```json
  {
    "pin": "...",
    "action": "recordSale",
    "sale": {
      "data": "YYYY-MM-DD",
      "cliente_id": "cli_...",
      "cliente_nome": "...",
      "cliente_telefone": "...",
      "cidade_id": "cid_cassia",
      "cidade": "Cássia",
      "forma_pagamento": "dinheiro|pix|cartao|fiado",
      "valor_total": 150,
      "valor_pago": 50,
      "observacao": "",
      "origem": "manual|foto_ia"
    },
    "items": [{ "tipo": "produto|cesta", "item_id": "...", "item_nome": "...", "quantidade": 1, "preco_unitario": 150, "subtotal": 150 }],
    "installments": [{ "numero_parcela": 1, "data_prevista": "YYYY-MM-DD", "valor_previsto": 100 }],
    "photoBase64": "(opcional)",
    "photoMimeType": "image/jpeg"
  }
  ```
- **Comportamento:**
  1. Salva foto em `Comprovantes/YYYY-MM/` (se enviada).
  2. Para cada item, congela `custo_unitario_snapshot` (custo médio do produto ou soma da receita da cesta) e calcula `lucro_item`.
  3. Deduz estoque em `Produtos` (direto ou multiplicado pela receita da cesta).
  4. Grava `Vendas` (com `cidade`), `VendaItens` e (se `fiado` ou houver parcelas) `FiadoParcelas` (com `cidade`).
  5. Faz auto-cadastro ou complementa `cidade`/`telefone` do cliente na aba `Clientes`.
- **Response:** `{ ok: true, saleId, fotoUrl, data }`.

### `saveClient`
- **Request:** `{ pin, action: 'saveClient', client: { id?, nome, telefone, cidade_id?, cidade, observacao }, syncHistoryMode?: 'none'|'missing_only'|'all', previousName? }`
- **Comportamento:** Adquire `LockService`, valida unicidade (`nome` + `cidade_id`), faz upsert por `id`/nome+cidade na aba `Clientes` e, conforme `syncHistoryMode`, propaga `cliente_id`, `cidade_id` e `cidade` para `Vendas` e `FiadoParcelas`.
- **Response:** `{ ok: true, client, data }`.

### `saveCities`
- **Request:** `{ pin, action: 'saveCities', cities: [{ id?, nome, cor, ativa }] }`
- **Comportamento:** Adquire `LockService`, sanitiza/deduplica cidades e reescreve a aba `Cidades`.
- **Response:** `{ ok: true, data }`.

### `payInstallment`
- **Request:** `{ pin, action: 'payInstallment', installmentId, amount?, valorPago?, dataPagamento? }`
- **Comportamento:** Atualiza `valor_pago`, `data_pagamento` e `status` (`pago` / `parcial` / `pendente`) na aba `FiadoParcelas`. Recalcula `valor_pago` e `status_pagamento` da venda pai em `Vendas` preservando eventual valor de entrada pago no ato da venda.
- **Response:** `{ ok: true, data }`.

### `extractFromImage`
- **Request:** `{ pin, action: 'extractFromImage', imageBase64, mimeType?, modeHint? }`
- **Comportamento:** Envia imagem + resumo do catálogo (`Produtos`, `Cestas`, `Cidades` e `Clientes`) para `gemini-2.5-flash` com `responseMimeType: "application/json"` e `temperature: 0.1`.
- **Response:** `{ ok: true, extracted: { mode, date, partyName, partyPhone, city, paymentMethod, totalAmount, paidAmount, dueDates, notes, items } }`.
