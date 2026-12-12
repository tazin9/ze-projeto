# Pendências do CestaGestão

Lista do que já foi identificado na análise de 10/12/2026 e ficou para depois.
As falhas críticas (PIN, idempotência de venda/compra e validação de parcelas) estão sendo tratadas primeiro.

## Para fazer depois

- [ ] **Salvar produto sobrescreve estoque e custo.** `saveProduct` grava `estoque_atual`, `custo_medio` e `ultimo_custo` vindos do formulário, podendo apagar o efeito de compras e vendas feitas em outro aparelho. Estoque e custo deveriam mudar só por compra, venda ou um ajuste de estoque explícito.
- [ ] **Cancelar ou estornar venda.** Não existe forma de desfazer uma venda lançada por engano (devolver estoque, remover parcelas, ajustar lucro).
- [ ] **Dados de demonstração quando a sincronização falha.** No modo planilha, se o sync falhar o app pode mostrar dados demo como se fossem reais. Deveria mostrar um aviso de erro e não trocar os dados.
- [ ] **Pagamento de parcela repetido.** Reenviar o mesmo pagamento parcial (toque duplo, rede lenta) soma o valor duas vezes (limitado ao valor da parcela).
