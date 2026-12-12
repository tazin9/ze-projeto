# Esquema do Banco de Dados — Google Sheets

- **Spreadsheet ID:** `1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk`
- **URL:** https://docs.google.com/spreadsheets/d/1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk/edit
- **Estilo do Cabeçalho:** Fundo `#059669`, Texto `#FFFFFF`, **Negrito**, linha 1 congelada (`frozenRows = 1`).

---

## 1. `Produtos`

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `prod_...`) |
| 2 | `nome` | `string` | Nome do produto (ex.: `Arroz Tipo 1 5kg`) |
| 3 | `categoria` | `string` | Categoria (ex.: `Grãos`, `Óleos`, `Higiene`) |
| 4 | `unidade` | `string` | Unidade de medida (`un`, `kg`, `pct`, `fd`, `l`) |
| 5 | `estoque_atual` | `number` | Quantidade atual disponível em estoque |
| 6 | `estoque_minimo` | `number` | Limiar para alerta de reposição |
| 7 | `custo_medio` | `number` | Custo médio ponderado unitário (4 casas decimais) |
| 8 | `ultimo_custo` | `number` | Custo unitário da última compra registrada |
| 9 | `preco_venda` | `number` | Preço unitário padrão para venda avulsa |
| 10 | `ativo` | `boolean` | `true` se ativo no catálogo, `false` se arquivado |
| 11 | `atualizado_em` | `string` | Timestamp ISO 8601 da última alteração |

---

## 2. `Cestas`

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `cesta_...`) |
| 2 | `nome` | `string` | Nome da cesta (ex.: `Cesta Básica Padrão`) |
| 3 | `descricao` | `string` | Descrição resumida da composição |
| 4 | `preco_venda` | `number` | Preço de venda da cesta fechada |
| 5 | `ativo` | `boolean` | `true` se disponível para venda |

---

## 3. `CestaItens`

Receita/composição de cada cesta. Relação `N:N` entre `Cestas` e `Produtos`.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `cesta_id` | `string` | FK → `Cestas.id` |
| 2 | `produto_id` | `string` | FK → `Produtos.id` |
| 3 | `quantidade` | `number` | Quantidade desse produto em 1 unidade da cesta |

---

## 4. `Compras`

Cabeçalho de notas/entradas de mercadoria.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `comp_...`) |
| 2 | `data` | `string` | Data da compra (`YYYY-MM-DD`) |
| 3 | `fornecedor` | `string` | Nome do fornecedor/atacadista |
| 4 | `valor_total` | `number` | Valor total da compra |
| 5 | `observacao` | `string` | Observações gerais |
| 6 | `origem` | `string` | `manual` ou `foto_ia` |
| 7 | `foto_url` | `string` | URL do comprovante no Google Drive (se houver) |

---

## 5. `CompraItens`

Itens detalhados de cada compra.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `compi_...`) |
| 2 | `compra_id` | `string` | FK → `Compras.id` |
| 3 | `produto_id` | `string` | FK → `Produtos.id` |
| 4 | `produto_nome` | `string` | Snapshot do nome do produto |
| 5 | `quantidade` | `number` | Quantidade comprada |
| 6 | `custo_unitario` | `number` | Custo unitário nesta compra |
| 7 | `subtotal` | `number` | `quantidade * custo_unitario` |

---

## 6. `Vendas`

Cabeçalho de vendas realizadas (à vista ou fiado).

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `venda_...`) |
| 2 | `data` | `string` | Data da venda (`YYYY-MM-DD`) |
| 3 | `cliente_nome` | `string` | Nome do cliente |
| 4 | `cliente_telefone` | `string` | Telefone / WhatsApp do cliente |
| 5 | `forma_pagamento` | `string` | `dinheiro`, `pix`, `cartao` ou `fiado` |
| 6 | `valor_total` | `number` | Valor total cobrado na venda |
| 7 | `valor_pago` | `number` | Total já recebido até o momento |
| 8 | `custo_total` | `number` | Soma dos custos snapshot dos itens |
| 9 | `lucro_total` | `number` | `valor_total - custo_total` |
| 10 | `status_pagamento` | `string` | `pago`, `parcial` ou `pendente` |
| 11 | `observacao` | `string` | Observações gerais |
| 12 | `origem` | `string` | `manual` ou `foto_ia` |
| 13 | `foto_url` | `string` | URL do comprovante no Google Drive (se houver) |
| 14 | `cidade` | `string` | Cidade/frente da venda (ex.: `Cássia`, `Ibiraci`, `Delfinópolis`, `Pratápolis`) |
| 15 | `cliente_id` | `string` | FK → `Clientes.id` (garante unicidade para clientes homônimos) |
| 16 | `cidade_id` | `string` | FK → `Cidades.id` |

---

## 7. `VendaItens`

Itens vendidos (produtos avulsos ou cestas fechadas) com snapshot de custo para preservação do lucro histórico.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `vendi_...`) |
| 2 | `venda_id` | `string` | FK → `Vendas.id` |
| 3 | `tipo` | `string` | `produto` ou `cesta` |
| 4 | `item_id` | `string` | FK → `Produtos.id` ou `Cestas.id` |
| 5 | `item_nome` | `string` | Snapshot do nome do produto/cesta |
| 6 | `quantidade` | `number` | Quantidade vendida |
| 7 | `preco_unitario` | `number` | Preço unitário praticado na venda |
| 8 | `custo_unitario_snapshot` | `number` | Custo médio unitário congelado no momento da venda |
| 9 | `subtotal` | `number` | `quantidade * preco_unitario` |
| 10 | `lucro_item` | `number` | `subtotal - (quantidade * custo_unitario_snapshot)` |

---

## 8. `FiadoParcelas`

Parcelas e vencimentos de vendas no fiado.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `parc_...`) |
| 2 | `venda_id` | `string` | FK → `Vendas.id` |
| 3 | `cliente_nome` | `string` | Nome do cliente (desnormalizado para filtros rápidos) |
| 4 | `cliente_telefone` | `string` | Telefone do cliente |
| 5 | `numero_parcela` | `number` | Número sequencial (`1`, `2`, `3`, ...) |
| 6 | `data_prevista` | `string` | Data de vencimento (`YYYY-MM-DD`) |
| 7 | `valor_previsto` | `number` | Valor previsto da parcela |
| 8 | `valor_pago` | `number` | Valor já pago nesta parcela |
| 9 | `data_pagamento` | `string` | Data da última quitação (`YYYY-MM-DD` ou vazio) |
| 10 | `status` | `string` | `pendente`, `parcial` ou `pago` |
| 11 | `cidade` | `string` | Cidade/frente da venda associada |
| 12 | `cliente_id` | `string` | FK → `Clientes.id` |
| 13 | `cidade_id` | `string` | FK → `Cidades.id` |

---

## 9. `Clientes`

Cadastro de clientes com tag de cidade para organização, autocomplete e filtro por frente.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `cli_...`) |
| 2 | `nome` | `string` | Nome do cliente |
| 3 | `telefone` | `string` | Telefone / WhatsApp do cliente |
| 4 | `cidade` | `string` | Tag de cidade associada ao cliente |
| 5 | `observacao` | `string` | Observações de entrega ou referência |
| 6 | `atualizado_em` | `string` | Timestamp ISO 8601 da última alteração |
| 7 | `cidade_id` | `string` | FK → `Cidades.id` |

---

## 10. `Cidades`

Lista sincronizada das frentes de atendimento (pré-populada com Cássia, Ibiraci, Delfinópolis e Pratápolis).

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `cid_cassia`) |
| 2 | `nome` | `string` | Nome da cidade/frente |
| 3 | `cor` | `string` | Cor da tag (`emerald`, `blue`, `amber`, `purple`, `rose`, `teal`, `indigo`, `slate`) |
| 4 | `ativa` | `boolean` | `true` se visível no seletor global de frentes |

---

## 11. `Fornecedores`

Cadastro de fornecedores com ID único (usado pelo consignado). As compras continuam guardando o nome em texto livre.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `forn_...`) |
| 2 | `nome` | `string` | Nome do fornecedor (único, sem diferenciar maiúsculas) |
| 3 | `telefone` | `string` | Telefone / WhatsApp |
| 4 | `observacao` | `string` | Observações |
| 5 | `ativo` | `boolean` | `false` para arquivar sem apagar |
| 6 | `atualizado_em` | `string` | Timestamp ISO 8601 da última alteração |

---

## 12. `ConsignadoMovimentos`

Livro de movimentos do estoque consignado. Saldos ("está comigo") e dívidas ("deve") são sempre somas desta aba. Cada `retirada` é um lote com preço de repasse fixo; vendas e devoluções baixam do lote mais antigo primeiro.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único (ex.: `cmov_...`) |
| 2 | `registro_id` | `string` | Id do lançamento que gerou a linha (retirada/devolução ou `Vendas.id`); usado na idempotência |
| 3 | `data` | `string` | Data do movimento (`YYYY-MM-DD`) |
| 4 | `tipo` | `string` | `retirada`, `venda`, `devolucao`, `ajuste` ou `estorno` |
| 5 | `fornecedor_id` | `string` | FK → `Fornecedores.id` |
| 6 | `fornecedor_nome` | `string` | Snapshot do nome |
| 7 | `produto_id` | `string` | FK → `Produtos.id` |
| 8 | `produto_nome` | `string` | Snapshot do nome |
| 9 | `quantidade` | `number` | Positivo entra (retirada), negativo sai (venda, devolução) |
| 10 | `preco_repasse` | `number` | Preço fixo combinado por unidade |
| 11 | `valor_devido` | `number` | Só em `venda`: `|quantidade| * preco_repasse` |
| 12 | `venda_id` | `string` | FK → `Vendas.id` quando `tipo = venda` |
| 13 | `lote_id` | `string` | Retirada de origem (na retirada é o próprio `id`) |
| 14 | `observacao` | `string` | Observações |

---

## 13. `ConsignadoAcertos`

Pagamentos ao fornecedor do consignado, agendados (data escolhida pelo usuário) ou já feitos.

| Ordem | Coluna | Tipo JSON | Descrição |
| :---: | :--- | :--- | :--- |
| 1 | `id` | `string` | Identificador único gerado no cliente (`acerto_...` / `pgto_...`) |
| 2 | `fornecedor_id` | `string` | FK → `Fornecedores.id` |
| 3 | `fornecedor_nome` | `string` | Snapshot do nome |
| 4 | `data_prevista` | `string` | Data escolhida para pagar |
| 5 | `valor_previsto` | `number` | Valor que pretende pagar |
| 6 | `valor_pago` | `number` | Total pago neste acerto (gravado como valor absoluto) |
| 7 | `data_pagamento` | `string` | Data do último pagamento |
| 8 | `status` | `string` | `agendado`, `parcial`, `pago` ou `cancelado` |
| 9 | `forma_pagamento` | `string` | `pix`, `dinheiro`, `transferencia`, `outro` |
| 10 | `observacao` | `string` | Observações |

**Regras do consignado (Code.gs e `apps/web/src/lib/consignment.ts`):**
- `Produtos.estoque_atual` e `custo_medio` referem-se só ao estoque **próprio**. O consignado não entra no custo médio.
- Na venda, cada item sai por padrão do consignado (lote mais antigo) e o que faltar do próprio. O item pode pedir `origem_estoque = 'proprio'` ou `'fornecedor'` (+ `fornecedor_id`).
- O custo da linha (`custo_unitario_snapshot`) mistura preço de repasse (parte consignada) e custo médio (parte própria). O lucro é reconhecido na venda; pagar o acerto não é despesa.
- Agendar acerto não pode passar do que é devido e ainda não tem data; pagar não pode passar do devido.
