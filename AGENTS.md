# AGENTS.md — CestaGestão

Guia operacional para agentes de IA e desenvolvedores que atuam neste repositório.

---

## 1. Visão Geral do Projeto

O **CestaGestão** é um sistema minimalista de gestão para comércio de **cestas básicas e produtos avulsos**, cobrindo estoque, compras (com cálculo de custo médio ponderado), montagem de cestas, vendas (à vista e fiado com parcelas), lucro por produto/cesta e leitura automática de comprovantes/anotações via **Gemini 2.5 Flash**.

### Arquitetura em 3 Ambientes

1. **Local / Front-end & Código-fonte:**
   - Workspace: `c:\Users\otavi\Documents\.per$onal\Projetos Web\ze-projeto`
   - Front-end PWA React/Vite/Tailwind em `apps/web/`
   - Backend Google Apps Script em `backend/apps-script/`
2. **GitHub & CI/CD:**
   - Repositório: `https://github.com/tazin9/ze-projeto.git`
   - Deploy automático para GitHub Pages via `.github/workflows/deploy.yml` (push na branch `main`).
3. **Google Cloud Workspace (Banco de Dados + Storage + IA):**
   - Pasta Google Drive: `18vMv-weiRubQw0N-ro48eVa5k_jtE8gt` (`https://drive.google.com/drive/folders/18vMv-weiRubQw0N-ro48eVa5k_jtE8gt`)
   - Planilha Google Sheets (já criada e formatada): `1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk` (`https://docs.google.com/spreadsheets/d/1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk/edit`)
   - Subpasta de anexos criada automaticamente no Drive: `Comprovantes/YYYY-MM/`

---

## 2. Hierarquia de Diretórios

```text
ze-projeto/
├── AGENTS.md                         # Regras globais e contexto do repositório
├── README.md                         # Documentação geral em português
├── .gitignore                        # Arquivos ignorados pelo Git
├── .github/
│   └── workflows/
│       └── deploy.yml                # CI/CD: testes, build e deploy no GitHub Pages
├── .agents/
│   ├── context/
│   │   ├── ARCHITECTURE.md           # Arquitetura, contrato de API e fluxos de dados
│   │   ├── DATABASE_SCHEMA.md        # Esquema exato das abas do Google Sheets (inclui consignado)
│   │   └── MEMORY.md                 # Decisões arquiteturais e armadilhas conhecidas
│   └── skills/
│       └── cesta-gestao-workflow/
│           └── SKILL.md              # Fluxo reutilizável para evoluções, schema e deploy
├── apps/
│   └── web/                          # Aplicação PWA React + TypeScript + Vite + Tailwind v4
├── backend/
│   └── apps-script/
│       ├── Code.gs                   # Web App API + setupPlanilha() + Gemini + Drive
│       └── appsscript.json           # Manifesto V8, fuso America/Sao_Paulo, acesso anônimo
└── docs/
    └── SETUP_GOOGLE_SHEETS.md        # Passo a passo de implantação em português
```

---

## 3. Padrões de Código e Convenções

- **Front-end (`apps/web/`):** TypeScript estrito (`tsc --noEmit`), React 19, Tailwind CSS v4, Vitest para testes unitários, `base: './'` no Vite para compatibilidade com GitHub Pages em subdiretório.
- **Backend (`backend/apps-script/Code.gs`):** Runtime V8 do Google Apps Script, funções internas com sufixo `_`, escrita concorrente sempre protegida por `LockService.getScriptLock()`, leitura/escrita em lote (`getRange().getValues()` / `setValues()`) evitando chamadas célula a célula.
- **Idioma:** Documentação voltada ao usuário final e nomes de colunas/abas em **Português (PT-BR)**; chaves de contrato JSON da API em `camelCase` (`syncAll`, `saveProduct`, `recordPurchase`, etc.) combinando com os nomes snake_case das colunas das planilhas.

---

## 4. Regras Críticas de Negócio e Integração

1. **Custo Médio Ponderado na Compra (`recordPurchase`):**
   - Quando o estoque anterior é positivo (`oldQty > 0`):
     `custo_medio = (oldQty * oldAvg + buyQty * buyCost) / (oldQty + buyQty)`
   - Quando o estoque anterior é `<= 0`, `custo_medio = buyCost` (evita distorção com estoque zerado/negativo).
   - Sempre atualiza `ultimo_custo`, `estoque_atual` e `atualizado_em`.
2. **Baixa de Estoque & Snapshot de Custo na Venda (`recordSale`):**
   - Cada item vendido grava `custo_unitario_snapshot` congelado no momento da venda, garantindo que alterações futuras de custo médio não alterem o lucro histórico (`lucro_item` e `lucro_total`).
   - Se `tipo === 'produto'`, deduz `quantidade` diretamente do produto.
   - Se `tipo === 'cesta'`, calcula o custo somando `(itemReceita.quantidade * produto.custo_medio)` e deduz `quantidade * itemReceita.quantidade` de cada produto componente em `Produtos`.
3. **Regra de CORS para Google Apps Script (`text/plain`):**
   - O Google Apps Script Web App não responde a requisições preflight `OPTIONS` com cabeçalhos CORS customizados.
   - Portanto, o front-end **SEMPRE** envia requisições `POST` com `Content-Type: text/plain;charset=utf-8` (e corpo JSON serializado em string), enquanto `Code.gs` realiza `JSON.parse(e.postData.contents)`. **Nunca alterar para `application/json` no cliente.**
4. **Segurança e Credenciais:**
   - Nunca commitar `APP_PIN` de produção ou `GEMINI_API_KEY`. Ambos residem exclusivamente em `PropertiesService.getScriptProperties()` no Apps Script.
   - Todas as ações `POST` exigem validação de `pin` antes de ler ou modificar dados.
5. **Sincronia de Schema:**
   - Qualquer alteração em colunas das 8 abas exige atualização coordenada entre `backend/apps-script/Code.gs` (`SHEET_SCHEMAS`), tipos TypeScript em `apps/web/`, `.agents/context/DATABASE_SCHEMA.md` e na planilha real (`1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk`).

---

## 5. Comandos de Verificação

Execute sempre após alterações no front-end ou antes de publicar:

```powershell
cd apps/web; npm test; npm run build
```

Para desenvolvimento local:

```powershell
cd apps/web; npm run dev
```
