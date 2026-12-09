---
name: cesta-gestao-workflow
description: Fluxo padrão para evoluir o CestaGestão com segurança entre front-end TypeScript (apps/web), backend Apps Script (backend/apps-script/Code.gs), planilha Google Sheets e deploy no GitHub Pages.
---

# CestaGestão Workflow Skill

Use este fluxo sempre que for adicionar funcionalidades, alterar o esquema da planilha ou preparar um deploy no projeto **CestaGestão**.

---

## 1. Antes de Começar (Contexto Obrigatório)

Leia os arquivos de contexto para evitar divergência de contrato:
- `AGENTS.md`
- `.agents/context/ARCHITECTURE.md`
- `.agents/context/DATABASE_SCHEMA.md`
- `.agents/context/MEMORY.md`

---

## 2. Fluxo para Adicionar ou Alterar Schema (Colunas/Abas)

Sempre mantenha os **4 pontos sincronizados**:
1. **Documentação de Schema:** Atualize `.agents/context/DATABASE_SCHEMA.md`.
2. **Backend Apps Script (`backend/apps-script/Code.gs`):**
   - Atualize `SHEET_SCHEMAS.<Aba>.headers`, `numericFields` e `booleanFields`.
   - Atualize os handlers (`handleSaveProduct_`, `handleRecordPurchase_`, `handleRecordSale_`, etc.) que leem/escrevem essas colunas.
3. **Planilha Real (`1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk`):**
   - Se a coluna foi adicionada ao final ou em nova aba, atualize a planilha real via skill `gsheets` (se disponível) ou oriente rodar `setupPlanilha()` no Apps Script.
4. **Front-end TypeScript (`apps/web/`):**
   - Atualize as interfaces/tipos de domínio e adaptadores de API em `apps/web/src/`.

---

## 3. Fluxo para Alterar Endpoints no Apps Script (`Code.gs`)

1. Toda ação de escrita **deve** executar dentro de `withScriptLock_(...)`.
2. Toda ação **deve** validar `pin` antes de acessar a planilha.
3. Mantenha compatibilidade com `Content-Type: text/plain;charset=utf-8` (sem preflight CORS).
4. Sempre retorne `{ ok: true, ..., data: readAllData_(ss) }` nas mutações para manter o estado do front-end sincronizado em uma única viagem.
5. Lembre o usuário de **Implantar → Gerenciar implantações → Nova versão** no editor do Apps Script para publicar mudanças em `Code.gs`.

---

## 4. Verificação & Deploy

1. Valide a sintaxe de `backend/apps-script/Code.gs` e `appsscript.json`.
2. Execute a suíte de testes e o build de produção do front-end:
   ```powershell
   cd apps/web
   npm test
   npm run build
   ```
3. Confirme que `.github/workflows/deploy.yml` reflete os comandos de build/test e que o push para `main` dispara o deploy automático no GitHub Pages (`https://github.com/tazin9/ze-projeto`).
