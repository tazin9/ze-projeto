# Memória de Decisões & Armadilhas — CestaGestão

Registro persistente das decisões de arquitetura, IDs reais do ambiente e detalhes críticos que não devem ser regredidos.

---

## IDs e Recursos Fixos do Projeto

- **Workspace local:** `c:\Users\otavi\Documents\.per$onal\Projetos Web\ze-projeto`
- **Repositório GitHub:** `https://github.com/tazin9/ze-projeto.git`
- **Google Drive Folder ID:** `18vMv-weiRubQw0N-ro48eVa5k_jtE8gt`
- **Google Drive Subpasta Comprovantes ID:** `1Jh2TES-p1fxlACkfCN4IjQQHgETrCT3h`
- **Google Spreadsheet ID:** `1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk` *(planilha criada, movida para a pasta do projeto e pré-formatada com as 8 abas e cabeçalhos verdes `#059669`)*

---

## Decisões Arquiteturais Registradas

1. **Zero Infraestrutura Paga (Serverless Gratuito):**
   - GitHub Pages para hospedagem estática (`apps/web/dist` com `base: './'`).
   - Google Sheets + Google Apps Script como backend REST-like gratuito.
   - Google Drive para armazenamento de comprovantes (`Comprovantes/YYYY-MM/`).
   - Gemini `gemini-2.5-flash` (Free Tier do Google AI Studio) chamado exclusivamente pelo Apps Script para manter a `GEMINI_API_KEY` protegida fora do navegador.

2. **Bypass de Preflight CORS no Apps Script:**
   - Requisições `POST` do browser usam `Content-Type: text/plain;charset=utf-8` (requisição simples sem `OPTIONS`).
   - **Nunca** alterar para `application/json` no front-end, pois o Apps Script bloqueia/falha no preflight CORS.

3. **Autenticação Simples por PIN Compartilhado (`APP_PIN`):**
   - O Web App é implantado com `access: "ANYONE_ANONYMOUS"` para funcionar direto de qualquer celular/PWA sem OAuth complexo para o usuário final, protegido pelo `APP_PIN` validado no payload de cada `doPost`.
   - Não há mais PIN padrão `'1234'` nem fallback: sem `APP_PIN`, `doPost` recusa tudo com erro de configuração. `setupPlanilha()` gera um PIN aleatório de 8 dígitos (via `Utilities.getUuid()`) se `APP_PIN` não existir e loga aviso se o PIN existente tiver < 6 caracteres.
   - Força bruta: limite **global** de tentativas (`checkPin_` / `registerPinFailure_`) com estado no `CacheService` (`PIN_GUARD_STATE`, TTL 6h): 5 erros → 5 min de bloqueio, dobrando por erro até 60 min; acerto zera. É global (não por IP), então um atacante pode bloquear temporariamente o uso legítimo — trade-off aceito. O cache pode ser despejado antes do TTL (melhor esforço).
   - Testes do `Code.gs` rodam no Vitest via `apps/web/src/test/appsScriptHarness.ts` (Code.gs num `vm` com mocks em memória de Sheets/Properties/Cache/Lock/Drive e relógio controlável).

4. **Snapshot de Custo nas Vendas (`custo_unitario_snapshot`):**
   - O lucro de vendas antigas nunca deve mudar retroativamente quando novas compras alteram o `custo_medio` do produto. Por isso, `VendaItens` persiste `custo_unitario_snapshot` no momento da venda.

5. **Preservação de Entrada Inicial no Fiado (`payInstallment`):**
   - Ao pagar uma parcela em `FiadoParcelas`, o backend atualiza `Vendas.valor_pago` pela DIFERENÇA: `novo = clamp(venda.valor_pago + (parcela.valor_pago_novo − parcela.valor_pago_anterior), 0, valor_total)`. A entrada dada no ato da venda é preservada e vendas antigas cujas parcelas não fecham com o saldo não têm o pago inflado (a antiga lógica `upfrontPaid = total − soma(previsto)` foi removida).
   - `recordSale` recusa (sem gravar nada, nem foto) parcelas com valor <= 0, parcelas com `valor_pago` > 0 (a entrada vai em `Vendas.valor_pago`), parcelas quando não há saldo (à vista ou entrada >= total) e parcelas cuja soma difere de `round2(total − entrada)` em mais de R$ 0,01. Entrada negativa é recusada; entrada maior que o total é limitada ao total. Front (EntryPage) e modo demo usam a mesma regra (`validateInstallmentPlan` / `applyInstallmentDeltaToSalePaid` em `lib/calculations.ts`).

6. **Concorrência no Google Sheets:**
   - Toda operação de escrita (`saveProduct`, `saveBasket`, `recordPurchase`, `recordSale`, `payInstallment`) usa `LockService.getScriptLock()` (`waitLock(30000)`) e escreve em lote para evitar condições de corrida e timeouts.

7. **Coerção Segura na Leitura da Planilha (`syncAll`):**
   - Google Sheets pode retornar strings vazias, números formatados com vírgula ou objetos `Date`. `readSheetObjects_` normaliza explicitamente campos numéricos, booleanos (`ativo`) e datas (`YYYY-MM-DD` no fuso `America/Sao_Paulo`, ou ISO em `atualizado_em`).
