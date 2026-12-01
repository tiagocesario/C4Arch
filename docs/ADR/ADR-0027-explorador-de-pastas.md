# ADR-0027 — Explorador de pastas com hierarquia livre

- **Status:** Adotada
- **Data:** 01/12/2026 — time C4Arch
- **Relaciona-se com:** ADR-0018 (árvore de pastas na lista), ADR-0012 (CRUD do
  modelo com validação de pasta)

## Contexto

A tela de pastas tratava a hierarquia como um formulário: para criar uma pasta o
usuário preenchia o nome e escolhia no `select` se ela seria "Pasta raiz" ou
subpasta de outra. Cada pasta ainda exibia o rótulo "Subpasta de: …" e um
segundo `select` para movê-la. Isso obrigava o usuário a raciocinar sobre
`parent_id` em vez de simplesmente navegar pela árvore, e destoava do modelo
mental de um explorador de arquivos.

Além disso, o banco tinha `UNIQUE (org_id, name)`: dois ramos diferentes não
podiam ter uma pasta "API", o que impedia organizar por área/produto como no
Windows Explorer.

## Decisão

### 1. Hierarquia implícita no local do clique

A criação acontece onde o usuário está:

- **botão direito em uma pasta** abre o menu com **Nova subpasta**, **Novo
  modelo aqui**, **Renomear** e **Excluir**;
- **botão direito na área vazia** (ou **+ Nova pasta**) cria no nível raiz;
- **selecionar a pasta + “+ Nova subpasta”** na barra de ferramentas cria
  dentro dela sem depender do botão direito;
- o atalho **＋** em cada linha cria uma subpasta naquele nível, e o **⋯** abre
  o menu de ações com o botão esquerdo;
- o nome é digitado inline, no próprio nível, como no Explorer, e a pasta
  recém-criada fica destacada por alguns segundos.

O `parentId` é derivado do local clicado — não há mais escolha explícita entre
"raiz" e "subpasta", nem o rótulo "Subpasta de".

### 2. Arrastar e soltar para reorganizar

Pastas são `draggable`. Soltar sobre outra pasta envia
`PUT /api/folders/:id` com o novo `parentId`; soltar na área vazia grava
`parent_id = NULL`. O cliente bloqueia ciclos antes de chamar a API e a API
revalida a mesma regra.

Modelos também são `draggable`: soltar um modelo sobre uma pasta envia
`PUT /api/models/:id` com `folderId`; soltar na área vazia o desvincula
(`folderId = null`). O destaque do alvo fica **azul** para pastas e **verde**
para modelos.

### 3. Renomear inline

O nome da pasta vira um campo editável na própria linha, aberto por clique
duplo no nome ou pelo item **Renomear** do menu. `Enter` confirma, `Esc`
cancela e o `blur` confirma — sem `window.prompt`.

### 4. Nome único por nível

A migração `005-folder-hierarchy` remove a constraint
`folders_org_name_key UNIQUE (org_id, name)` e cria o índice
`idx_folders_org_parent_name` em
`(org_id, COALESCE(parent_id, '00000000-…'::uuid), name)`. Duplicidades
passam a ser rejeitadas apenas entre irmãos, e a API responde **409** com uma
mensagem clara.

### 5. Visualização plana em árvore

A lista continua sendo uma sequência em ordem de árvore (pai seguido dos
filhos), com indentação por profundidade e expansão por clique. Assim o
comportamento é o mesmo do Explorer, sem depender de um componente de árvore
externo.

## Consequências

- + Criar, renomear, mover e excluir pastas segue o modelo mental do sistema
  operacional, sem formulários de "raiz vs. subpasta".
- + Ramos diferentes podem reutilizar nomes ("API" em "Frontend" e em
  "Backend").
- + O arrastar-e-soltar substitui o `select` de movimentação, reduzindo cliques,
  e agora também move modelos entre pastas (ou os desvincula).
- − A migração 005 é tolerante a erros: bancos legados com nomes duplicados no
  mesmo nível mantêm a constraint antiga até serem saneados.
- − Pastas continuam sendo excluídas em cascata (subpastas) e os modelos
  vinculados voltam para "Sem pasta" (`ON DELETE SET NULL`).

## Artefatos

- `apps/web/src/App.tsx` — menu de contexto, criação e renomeação inline,
  drag-and-drop de pastas e modelos, e árvore indentada.
- `apps/api/src/controllers/folders.controller.ts` — 409 para nome duplicado.
- `apps/api/src/db/migrate.ts` — migração `005-folder-hierarchy`.
- `apps/web/e2e/app.spec.ts` — testes de criação por botão direito, renomeação
  inline e movimentação de modelos por arrastar.
