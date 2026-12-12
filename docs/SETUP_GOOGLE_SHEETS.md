# Guia de Configuração — Google Sheets, Apps Script e GitHub Pages

Este guia mostra o passo a passo completo para conectar o **CestaGestão** ao Google Sheets, Google Drive e Gemini IA (gratuito) e publicar o front-end no GitHub Pages.

> **Importante:** A planilha oficial do projeto já foi criada e formatada com as **8 abas obrigatórias** (`Produtos`, `Cestas`, `CestaItens`, `Compras`, `CompraItens`, `Vendas`, `VendaItens`, `FiadoParcelas`):
> - **Planilha Google Sheets:** [`1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk`](https://docs.google.com/spreadsheets/d/1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk/edit)
> - **Pasta no Google Drive:** [`18vMv-weiRubQw0N-ro48eVa5k_jtE8gt`](https://drive.google.com/drive/folders/18vMv-weiRubQw0N-ro48eVa5k_jtE8gt)

---

## Passo 1 — Abrir o Apps Script e colar o código

1. Abra a planilha do projeto:  
   https://docs.google.com/spreadsheets/d/1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk/edit
2. No menu superior, clique em **Extensões** → **Apps Script**.
3. No editor do Apps Script:
   - Abra o arquivo `Código.gs` (ou `Code.gs`), apague o conteúdo padrão e cole integralmente o conteúdo de `backend/apps-script/Code.gs`.
   - Clique no ícone de engrenagem **Configurações do Projeto** (menu lateral esquerdo) e marque **"Mostrar arquivo de manifesto 'appsscript.json' no editor"**.
   - Volte para **Editor**, abra `appsscript.json`, apague o conteúdo atual e cole integralmente o conteúdo de `backend/apps-script/appsscript.json`.
4. Clique em **Salvar** (`Ctrl+S`).

---

## Passo 2 — Executar `setupPlanilha()` e autorizar permissões

1. No menu superior do editor do Apps Script, selecione a função **`setupPlanilha`** no seletor de funções.
2. Clique em **Executar**.
3. Na janela de autorização que aparecer:
   - Clique em **Revisar permissões** e escolha sua conta Google.
   - Se aparecer o aviso *"O Google não verificou este app"*, clique em **Avançado** → **Acessar ... (não seguro)** → **Permitir**.
   - Isso concede as permissões de **Planilhas (Sheets)**, **Google Drive** (para organizar a pasta `Comprovantes`) e **Requisições externas** (para chamar a API do Gemini).
4. Confira nos registros de execução (`Execuções`) que `setupPlanilha()` finalizou sem erros. Ela também verificará se a planilha está na pasta do Drive e criará a subpasta `Comprovantes` se ainda não existir.
5. Se ainda não havia `APP_PIN` configurado, `setupPlanilha()` gera um **PIN aleatório de 8 dígitos** e o mostra no registro de execução (linha `AVISO DE SEGURANÇA: APP_PIN gerado automaticamente: "..."`). Anote esse PIN — ele é necessário para conectar o app. Se já existir um `APP_PIN` com menos de 6 caracteres, o registro mostra um aviso recomendando trocá-lo.

---

## Passo 3 — Configurar `APP_PIN` e `GEMINI_API_KEY`

1. No editor do Apps Script, clique em **Configurações do Projeto** (ícone de engrenagem à esquerda).
2. Role até a seção **Propriedades do script** e clique em **Editar propriedades do script**.
3. Adicione/atualize as seguintes propriedades:
   - **`APP_PIN`**: PIN de acesso ao app. Mantenha o PIN de 8 dígitos gerado pelo `setupPlanilha()` ou troque por outro de **6 ou mais dígitos** (evite sequências como `123456`). *Não existe mais PIN padrão: se `APP_PIN` não estiver configurado, o Web App recusa todas as requisições com a mensagem "APP_PIN não configurado no Apps Script".*
   - **Limite de tentativas:** após 5 PINs errados seguidos o acesso fica bloqueado para todos por 5 minutos (dobrando a cada novo erro, até 60 minutos). Ao trocar o `APP_PIN`, atualize o PIN em todos os aparelhos logo em seguida, pois um aparelho com o PIN antigo conta como tentativa errada.
     - **Proteção contra tentativas:** após **5 PINs errados seguidos** (contagem global, de qualquer aparelho), o acesso fica bloqueado por **5 minutos** — nem o PIN correto entra durante o bloqueio. Cada novo erro depois disso dobra o tempo (10, 20, 40 min), até no máximo **60 minutos**. Um acerto zera a contagem. Se você mesmo for bloqueado, basta esperar o tempo indicado na mensagem.
   - **`GEMINI_API_KEY`**: cole sua chave gratuita do Google AI Studio.
     - Para gerar a chave gratuitamente: acesse [Google AI Studio](https://aistudio.google.com/apikey), faça login com sua conta Google, clique em **Create API Key** e copie a chave gerada.
   - *(Opcional)* **`COMPANY_NAME`**: nome exibido na conexão (padrão: `CestaGestão`).
4. Clique em **Salvar propriedades do script**.

---

## Passo 4 — Implantar como Aplicativo da Web (Web App)

1. No canto superior direito do editor do Apps Script, clique em **Implantar** → **Nova implantação**.
2. Clique no ícone de engrenagem ao lado de *Selecionar tipo* e escolha **Aplicativo da Web**.
3. Preencha os campos exatamente assim:
   - **Descrição:** `CestaGestão API v1`
   - **Executar como:** `Eu` (`USER_DEPLOYING`)
   - **Quem pode acessar:** `Qualquer pessoa` (`ANYONE_ANONYMOUS`)
4. Clique em **Implantar**.
5. Copie a **URL do aplicativo da Web** (termina com `/exec`).

> **Consignado (dez/2026):** as abas `Fornecedores`, `ConsignadoMovimentos` e `ConsignadoAcertos` são criadas sozinhas no primeiro uso, ou de uma vez ao rodar `setupPlanilha()` de novo (ela não mexe nas abas que já existem).

> **Dica:** Sempre que você editar `Code.gs` no futuro, lembre-se de ir em **Implantar** → **Gerenciar implantações** → editar (lápis) → **Versão: Nova versão** → **Implantar**, para que as mudanças entrem no ar na mesma URL.

---

## Passo 5 — Conectar no CestaGestão

1. Abra o aplicativo web **CestaGestão** (localmente ou via GitHub Pages).
2. Acesse a aba **Configurações**.
3. Cole a **URL do Web App** copiada no Passo 4.
4. Digite o **`APP_PIN`** configurado no Passo 3.
5. Clique em **Testar Conexão** e depois em **Sincronizar Agora**.
   - Se tudo estiver certo, a mensagem confirmará o nome da empresa e os links diretos da planilha e da pasta do Drive.

---

## Passo 6 — Ativar o GitHub Pages no repositório

O workflow `.github/workflows/deploy.yml` já está pronto para compilar, rodar os testes e publicar o front-end automaticamente a cada `push` na branch `main`.

1. Acesse o repositório: https://github.com/tazin9/ze-projeto
2. Vá em **Settings** → **Pages**.
3. Em **Build and deployment** → **Source**, selecione **GitHub Actions**.
4. Faça um `push` na branch `main` (ou execute manualmente em **Actions** → **Deploy CestaGestão to GitHub Pages** → **Run workflow**).
5. Ao final do job `deploy`, a URL pública do app aparecerá na aba **Actions** e em **Settings → Pages**.
