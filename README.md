# CestaGestão

Sistema minimalista e offline-friendly para gestão de **cestas básicas e produtos avulsos**, construído com **React + Vite + Tailwind CSS + PWA** no front-end e **Google Sheets + Google Drive + Google Apps Script + Gemini 2.5 Flash** no back-end — sem custo de servidor ou banco de dados.

---

## Links do Projeto

- **App Publicado (GitHub Pages):** https://tazin9.github.io/ze-projeto/
- **Repositório GitHub:** https://github.com/tazin9/ze-projeto
- **Planilha Google Sheets (Banco de Dados):** [Abrir Planilha (`1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk`)](https://docs.google.com/spreadsheets/d/1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk/edit)
- **Pasta Google Drive (Planilha e Comprovantes):** [Abrir Pasta (`18vMv-weiRubQw0N-ro48eVa5k_jtE8gt`)](https://drive.google.com/drive/folders/18vMv-weiRubQw0N-ro48eVa5k_jtE8gt)

---

## Arquitetura

```text
Navegador / Celular (PWA React em GitHub Pages)
   │
   │  POST (Content-Type: text/plain;charset=utf-8, JSON + PIN)
   ▼
Google Apps Script Web App (backend/apps-script/Code.gs)
   ├──► Google Sheets (8 abas estruturadas)
   ├──► Google Drive  (Comprovantes/YYYY-MM/)
   └──► Gemini 2.5 Flash API (extração de notas/recibos por foto)
```

- **Front-end (`apps/web/`):** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons, Vite PWA.
- **Back-end (`backend/apps-script/`):** `Code.gs` + `appsscript.json` executando em runtime V8 (`America/Sao_Paulo`).
- **CI/CD (`.github/workflows/deploy.yml`):** Executa `npm ci`, `npm test` e `npm run build` em `apps/web` e publica automaticamente no **GitHub Pages** a cada push na branch `main`.

---

## Como Rodar Localmente

Pré-requisitos: Node.js 20+ e npm.

```powershell
cd apps/web
npm install
npm run dev
```

Para rodar os testes e validar o build de produção:

```powershell
cd apps/web
npm test
npm run build
```

---

## Configuração do Google Sheets & Deploy

Siga o passo a passo detalhado em português em [`docs/SETUP_GOOGLE_SHEETS.md`](docs/SETUP_GOOGLE_SHEETS.md) para:

1. Colar `backend/apps-script/Code.gs` e `backend/apps-script/appsscript.json` no Apps Script da planilha.
2. Rodar `setupPlanilha()` uma vez para validar abas, pasta do Drive e permissões.
3. Configurar `APP_PIN` e `GEMINI_API_KEY` nas Propriedades do Script.
4. Implantar como Web App e conectar a URL na tela **Configurações** do app.
5. Ativar o **GitHub Pages** (`Settings → Pages → Source: GitHub Actions`).
