# C4Arch — Product Requirements Document (PRD)

- **Versão:** 0.4.0 (revisada em 06/11/2026)
- **Status:** MVP em estabilização
- **Licença:** MIT

## 1. Visão

C4Arch é uma ferramenta aberta para arquitetos de soluções criarem e
evoluírem **um modelo C4 único e vivo** — Actor, System, Container e
Component, com suas conexões — em colaboração, com persistência no
PostgreSQL e edição em tempo real.

O produto nasce para equipes pequenas (4 arquitetos no MVP) que hoje mantêm
arquitetura em planilhas, apresentações e diagramas desatualizados.

## 2. Problema

- O desenho da arquitetura se descola do código e das decisões reais.
- Edições concorrentes sobrescrevem trabalho uns dos outros.
- Não há uma fonte única consultável e versionada.
- Exportar para formatos externos (draw.io, Drive, GitLab) é manual.

## 3. Público e personas

| Persona | Papel | Necessidade principal |
|---|---|---|
| Arquiteto Sênior | owner | Organizar o workspace, aprovar modelos e exportar |
| Arquiteto de Soluções | editor | Construir sistemas, contêineres e conexões |
| Arquiteto de Engenharia | editor | Detalhar componentes e integrar com o código |
| Arquiteto de Negócio | viewer | Ler, comentar e validar o modelo |

## 4. Escopo do MVP

### 4.1 Funcionalidades entregues

- Autenticação por e-mail e senha com JWT.
- Organizações e associação de usuários (membership).
- CRUD de modelos C4, com título, descrição, status (`draft`/`final`) e pasta.
- Listagem, busca e filtro de modelos por pasta.
- Editor visual com React Flow 12:
  - arrastar nós;
  - criar conexões entre elementos;
  - renomear elementos com duplo clique;
  - excluir elementos e conexões.
- Sincronização em tempo real via WebSocket + Yjs em memória.
- Persistência de snapshots JSON no volume `storage` do serviço realtime.
- Gestão de pastas, aplicações e serviços auxiliares.
- Abertura do editor draw.io a partir do modelo, inclusive logo após a criação.
- Importação/exportação do XML draw.io associado ao modelo.
- Interoperabilidade com C4-PlantUML: importação de diagramas e templates,
  exportação `.puml` e edição do fonte com pré-visualização do SVG renderizada
  pela API (ver ADR-0025).
- Modelos tipados pelos diagramas do C4 model (`c4_type`, `c4_scope`).
- Apps e serviços reutilizáveis como objetos C4 no draw.io, com propagação de edições.
- Lista de modelos dependentes de um app ou serviço.
- Biblioteca draw.io nomeada `c4arch` com download do XML.
- Listagem de modelos vinculados a uma pasta ao clicar nela.
- Módulo de perfis e grupos de acesso (owner/editor/viewer + grupos customizados).
- Multi-diagrama no mesmo modelo: tipos extras ficam em `models.diagrams`
  (JSONB), sem criar novos modelos, arquivos ou linhas no banco.
- Navegação entre tipos de diagrama no preview (abas) e evolução guiada
  contexto → container → componente → código.
- Persistência da tela atual no F5: lista, pastas, editor/preview e tipo de
  diagrama aberto são restaurados após o refresh.
- Pastas hierárquicas renderizadas em árvore, com movimentação para pasta pai
  ou raiz e filtro por nome (ignora acentos) mantendo ancestrais e descendentes
  visíveis.
- Vínculo legado por `parent_id` mantido para compatibilidade com modelos
  antigos (ver ADR-0017 e ADR-0018).
- Importação de um ou vários modelos a partir de arquivos/pastas locais,
  Google Drive (links públicos de arquivo) e outras URLs, com detecção
  automática do tipo de diagrama pelo nome e relatório individual de
  sucesso/falha.
- DAS (Documento de Arquitetura de Soluções) gerado automaticamente a partir de
  todos os tipos de diagrama do modelo, incluindo inventário e elementos/
  conexões identificados no draw.io. A geração vale para modelos novos e é
  aplicada aos modelos antigos no startup da API.

### 4.2 Funcionalidades em estabilização / fora do MVP

- Comentários anexados a elementos.
- Histórico de versões e restauração.
- Exportação JSON/YAML (model-as-code).
- Sincronização com Google Drive e GitLab (ADR-0002 permanece rejeitada).
- Permissões granulares aplicadas em todas as rotas e na UI.
- Hierarquia C4 genérica em múltiplos níveis e múltiplas visões independentes
  por modelo (o multi-diagrama cobre os tipos C4 do mesmo sistema; o
  `parent_id` permanece apenas como compatibilidade legada).
- Escala horizontal do serviço realtime.

## 5. Fluxos principais

### 5.1 Entrar e carregar o workspace

1. O usuário informa e-mail e senha.
2. A API devolve um JWT.
3. O frontend consulta `GET /api/auth/me`, descobre a organização e carrega
   modelos, pastas, aplicações e serviços.
4. Ao recarregar a página, a sessão é restaurada a partir do token salvo e
   validada novamente em `/api/auth/me`.
5. A tela atual também é restaurada do `localStorage` (`c4arch_view`): modo,
   modelo em edição, preview aberto e tipo de diagrama selecionado. A leitura
   ocorre antes de qualquer gravação de estado, para o F5 não voltar à lista.

### 5.2 Criar um modelo

1. O usuário clica em **+ Novo modelo**.
2. Informa título, descrição opcional, pasta e se deseja abrir o draw.io.
3. A API valida organização, pasta, título e status.
4. O modelo é criado como `draft` e aberto no editor.
5. Se a opção estiver marcada, o draw.io é aberto em uma nova aba.
6. Ao escolher um **padrão PlantUML**, o modelo nasce com elementos, relações
   e views do template e abre em uma nova aba no canvas já com o painel
   **PlantUML** (código + pré-visualização) aberto.
7. Ao marcar **Vincular a um modelo existente**, o título deixa de ser
   obrigatório: o tipo de diagrama escolhido é anexado ao **mesmo modelo** via
   `POST /api/models/:id/diagrams`, herdando a pasta e sem criar novo modelo.

### 5.3 Editar um modelo

1. Na lista ou no rodapé do editor, o usuário clica em **Editar modelo**.
2. Altera título, descrição, status e pasta.
3. A API aplica atualização parcial e valida a pasta contra a organização.
4. A lista e o editor refletem os novos valores imediatamente.

### 5.4 Colaborar no diagrama

1. O cliente abre o modelo e envia `join` com o `modelId` (UUID).
2. O realtime carrega o snapshot do disco ou, se configurado, hidrata a partir
   da API.
3. Cada operação (`createElement`, `updateElement`, etc.) é aplicada ao
   documento Yjs e transmitida a todos os clientes do modelo.
4. `updateElement` faz **merge parcial**: mover um nó não apaga título, tipo,
   descrição ou metadados.
5. O snapshot é gravado de forma atômica (`.tmp` + `rename`).

### 5.5 Navegar e evoluir entre tipos de diagrama

1. Clicar em um modelo abre o preview draw.io do tipo primário (`c4_type`).
2. Abas exibem o tipo primário e os tipos extras armazenados em
   `models.diagrams`, sem novos modelos.
3. Ao trocar de aba, o XML correspondente é carregado: primário em
   `drawio_xml`; extras em `diagrams[].drawioXml`.
4. Os botões **Evoluir para Container/Componente/Código** chamam
   `POST /api/models/:id/diagrams` e criam o próximo tipo no mesmo modelo.
5. O editor draw.io abre no tipo selecionado via `?type=<c4Type>`.

### 5.6 Organizar pastas

1. As pastas são exibidas como um explorador: árvore por `parent_id` (pai
   seguido dos filhos) com indentação por profundidade.
2. A criação é feita no próprio local: **botão direito** em uma pasta abre o
   menu com **Nova subpasta**, **Novo modelo aqui**, **Renomear** e **Excluir**;
   o botão direito na área vazia (ou **+ Nova pasta**) cria no nível raiz. Não
   existe mais a escolha explícita entre "pasta raiz" e "subpasta".
   Há ainda dois caminhos explícitos: selecionar a pasta e usar **+ Nova
   subpasta** na barra de ferramentas, ou o atalho **＋** na própria linha da
   pasta (o **⋯** abre o mesmo menu com o botão esquerdo).
3. Arrastar uma pasta sobre outra a move para aquele nível; soltar na área
   vazia devolve a pasta à raiz (`PUT /api/folders/:id` com `parentId`).
4. Arrastar um modelo sobre uma pasta o vincula àquele nível
   (`PUT /api/models/:id` com `folderId`); soltar na área vazia o desvincula
   (`folderId = null`).
5. Renomear é inline: clique duplo no nome da pasta (ou **Renomear** no menu)
   abre um campo na própria linha; `Enter` confirma e `Esc` cancela.
6. Não é permitido mover uma pasta para dentro dela mesma ou de um descendente
   (prevenção de ciclo, validada no cliente e na API).
7. Nomes são únicos por nível (mesmo pai), permitindo repetir "API" em pastas
   diferentes.
8. O filtro por nome ignora acentos e mantém ancestrais e descendentes
   visíveis para preservar o contexto da hierarquia.

### 5.7 Importar modelos

1. Em **Arquivos**, o usuário clica em **Importar**.
2. Escolhe a fonte: **Arquivos**, **Pasta local**, **Google Drive** ou
   **Outras URLs**.
3. Para arquivos/pastas locais, o navegador lê o conteúdo `.drawio`/`.xml` e
   envia o XML para `POST /api/models/import`; pastas usam `webkitdirectory`.
4. Para Google Drive ou outra URL, o usuário informa um link por linha. A API
   baixa o arquivo no servidor (evitando CORS), normaliza links públicos de
   arquivo do Drive para download direto e bloqueia hosts internos (SSRF).
5. Opcionalmente escolhe a pasta de destino e o tipo de diagrama. No modo
   automático, o tipo é inferido pelo nome do arquivo/título (contexto,
   container, componente, código, landscape, dinâmico, implantação) e o padrão
   é `container`.
6. O frontend chama a rota uma vez por arquivo/URL e mostra o progresso e o
   resultado de cada item (✓/✗), permitindo lotes de até 100 itens.
7. Cada modelo importado nasce `draft`, guarda o XML em `drawio_xml` e já tem o
   DAS gerado.

### 5.8 Gerar o DAS automaticamente

1. O DAS é regenerado em `POST /api/models`, `PUT /api/models/:id`,
   `POST /api/models/:id/diagrams`, na importação draw.io e na primeira leitura
   de um modelo sem conteúdo.
2. A geração percorre o diagrama primário (`c4_type`/`drawio_xml`) e todos os
   tipos extras de `models.diagrams`, extraindo rótulos de shapes e conexões.
   O parser entende `<object>`/`<UserObject>`, células nativas, diagramas
   comprimidos e placeholders (`%c4Name%`, `%c4Description%`,
   `%c4Technology%`, `%c4Type%`).
3. Shapes da biblioteca `c4arch` são enriquecidos com nome, descrição e
   endpoint/tecnologia dos registros de `apps`/`services`.
4. O documento inclui informações do modelo, inventário de diagramas, seções
   por nível C4 (contexto, containers, componentes, código), demais tipos
   (landscape, dinâmico, implantação) e tabelas de elementos/conexões com
   origem, destino, rótulo e tecnologia.
5. A pré-visualização e o PDF usam a mesma renderização Markdown (tabelas,
   listas, citação, títulos) e exibem o desenho draw.io em um iframe.
6. No startup, a API regenera o DAS de todos os modelos existentes, garantindo
   que modelos antigos recebam o formato atual.

### 5.9 Editar o código PlantUML

1. O painel de código abre por três caminhos: **PlantUML** no rodapé do editor,
   **Editar código (PlantUML)** na linha da lista de arquivos (abre o painel
   daquele modelo sem sair da lista) ou automaticamente em modelos criados ou
   importados a partir de um template PlantUML (`?plantuml=1`).
2. O painel exibe o fonte exportado do modelo canônico em um editor com barra de
   rolagem sempre visível (mesmo quando o sistema esconde scrollbars), além da
   contagem de linhas no cabeçalho.
3. A pré-visualização é renderizada pela API no servidor PlantUML: o SVG é
   exibido como imagem e atualizado conforme o código muda.
4. Erros de sintaxe aparecem como o próprio desenho de erro do PlantUML dentro
   do painel, sem mensagem genérica de falha.
5. **Aplicar** converte o código editado de volta em elementos, relações e views
   do modelo canônico e propaga o snapshot ao documento colaborativo, de modo
   que o canvas e a visualização mostrem a alteração imediatamente — inclusive
   ao reabrir o modelo depois.

## 6. Requisitos funcionais (numeração estável)

| ID | Requisito | Estado |
|---|---|---|
| RF-01 | Login e sessão persistente | Entregue |
| RF-02 | Organização e membership | Entregue (básico) |
| RF-03 | CRUD de modelo com título, descrição, status e pasta | Entregue |
| RF-04 | Busca de modelos e filtro de pastas por nome (sem acentos, com contexto hierárquico) | Entregue |
| RF-05 | Editor C4 com nós e conexões | Entregue |
| RF-06 | Edição concorrente sem perda de campos | Entregue |
| RF-07 | Acesso ao draw.io ao criar/editar modelo | Entregue |
| RF-08 | Importação/exportação draw.io | Entregue (XML) |
| RF-09 | Pastas, apps e serviços | Entregue (CRUD básico) |
| RF-10 | Comentários | Planejado |
| RF-11 | Versionamento e restauração | Planejado |
| RF-12 | Exportação JSON/YAML | Planejado |
| RF-13 | Drive/GitLab | Fora do MVP |
| RF-14 | Permissões owner/editor/viewer aplicadas ponta a ponta | Parcial |
| RF-15 | Modelos tipados por diagrama C4 (c4_type/c4_scope) | Entregue |
| RF-16 | Apps e serviços reutilizáveis com propagação e dependências | Entregue |
| RF-17 | Biblioteca draw.io `c4arch` com download | Entregue |
| RF-18 | Perfis e grupos de acesso customizados | Entregue |
| RF-19 | Vincular novo tipo de diagrama ao mesmo modelo (`models.diagrams` JSONB), sem duplicar tipo nem criar novo modelo | Entregue |
| RF-20 | Navegar entre tipos de diagrama no preview e evoluir contexto → container → componente → código | Entregue |
| RF-21 | Persistir e restaurar a tela atual no F5 (modo, modelo/preview e tipo de diagrama) | Entregue |
| RF-22 | Explorador de pastas em árvore: criação por botão direito, arrastar pastas e modelos entre níveis, renomear inline, nomes únicos por nível e prevenção de ciclos | Entregue |
| RF-23 | Importar um ou vários modelos de arquivo/pasta local, Google Drive (link público de arquivo) ou outra URL, com detecção de tipo e relatório por item | Entregue |
| RF-24 | Gerar e regenerar o DAS automaticamente a partir de todos os tipos de diagrama do modelo, incluindo modelos antigos no startup | Entregue |
| RF-25 | Importar/exportar C4-PlantUML, criar modelos a partir de templates e pré-visualizar o SVG renderizado no painel de código, que abre automaticamente em modelos criados/importados via PlantUML e pelo botão **Editar código (PlantUML)** da lista | Entregue |

## 7. Requisitos não funcionais

- **Consistência:** uma operação de arrastar não pode remover campos do
  elemento. O merge deve ser parcial e determinístico.
- **Durabilidade:** snapshots devem ser gravados de forma atômica e salvos
  também quando o último cliente desconecta.
- **Segurança:** `modelId` é validado como UUID antes de compor caminhos de
  arquivo; o HTML do draw.io escapa título e atributos.
- **Qualidade:** o build do frontend executa typecheck real (`tsc --noEmit`)
  antes do `vite build`.
- **Portabilidade:** Node.js 20 LTS, PostgreSQL 16, Docker Compose.
- **Desempenho:** modelo com os quatro níveis e conexões deve permanecer
  fluido para 4 editores simultâneos.
- **Operabilidade:** variáveis sensíveis vêm do ambiente; containers não-root.

## 8. Arquitetura

```text
Navegador (React + React Flow)
   |  REST /api                        WebSocket /ws
   v                                      v
API (Express + JWT)                  Realtime (ws + Yjs)
   |                                      |
   +---------- PostgreSQL ----------------+--- snapshots JSON (storage)
   |
Worker (versões/sincronização futura)
```

### Fonte de verdade

- **PostgreSQL:** modelos, elementos, conexões, pastas, apps, serviços,
  usuários, organizações e permissões.
- **Realtime/Yjs:** estado ativo de edição em memória por modelo.
- **Snapshots JSON:** cache/recuperação de edição do realtime.

> **Risco conhecido:** ainda há duas fontes concorrentes (Postgres e Yjs). A
> consolidação definitiva — realtime persistindo no Postgres ou usando o
> Postgres como origem — está registrada como próximo passo de arquitetura.

## 9. Contratos

### 9.1 API REST

- Respostas do Postgres (`snake_case`) são normalizadas para `camelCase` no
  frontend por `apps/web/src/services/api.ts`.
- `POST /api/models` aceita `orgId`, `title`, `description`, `status`,
  `folderId`, `c4Type`, `c4Scope` e `parentId` (legado). O fluxo recomendado
  para um novo tipo de diagrama é `POST /api/models/:id/diagrams`.
- `POST /api/models/:id/diagrams` recebe `{ "c4Type": "<tipo>" }`, grava o tipo
  em `models.diagrams` (JSONB) no **mesmo modelo** e devolve o modelo
  atualizado. Retorna `409` se o tipo já existir (primário ou extra) e `403`
  para viewer.
- `GET /api/models` e `GET /api/models/:id` devolvem `diagrams` normalizado
  como `[{ c4Type, drawioXml }]`.
- `PUT /api/models/:id` aceita atualização parcial de `title`, `description`,
  `status` e `folderId`.
- As rotas draw.io (`GET/POST /api/models/:id/drawio`, export/import) aceitam
  `?type=<c4Type>` para operar no diagrama primário ou extra.
- `PUT /api/folders/:id` aceita `name` e/ou `parentId`; `parentId: null` move a
  pasta para a raiz. A API rejeita `parentId` igual ao próprio `id`; o
  frontend também impede selecionar descendentes (ciclos).
- `POST /api/models/import` recebe exatamente uma fonte: `xml` (conteúdo do
  arquivo/pasta local) ou `url` (Google Drive ou outra fonte). Aceita também
  `orgId` (obrigatório), `folderId`, `title`, `description`, `c4Type`, `name` e
  `source`. Responde `201` com o modelo criado, `400` para URL/fonte inválida
  (inclui pasta do Drive e host interno), `404` para pasta inexistente, `413`
  para XML acima de 100 kB e `403` para viewer.
- `GET /api/models/:id/das` devolve `{ id, content }`; se o modelo ainda não
  tiver DAS, o conteúdo é gerado na hora.
- O DAS (`models.das_content`) é derivado dos diagramas e elementos do modelo,
  não é uma fonte editável independente: qualquer criação, edição, novo tipo de
  diagrama, importação draw.io ou restart da API o regenera.

### 9.2 WebSocket

```json
{ "type": "join", "modelId": "<uuid>" }
{ "type": "patch", "modelId": "<uuid>", "patch": { "op": "updateElement", "data": { "id": "<id>", "positionX": 120, "positionY": 80 } } }
```

Mensagens do servidor:

```json
{ "type": "state",  "modelId": "<uuid>", "model": { "elements": [], "edges": [] } }
{ "type": "update", "modelId": "<uuid>", "model": { "elements": [], "edges": [] } }
```

## 10. Critérios de aceite das correções (v0.2)

- [x] Mover um elemento preserva `title`, `type`, `description` e `metadata`.
- [x] IDs de elementos carregados de snapshots em array permanecem estáveis.
- [x] Conexões antigas com `from_id`/`to_id` são normalizadas e mantêm ID.
- [x] `modelId` inválido é rejeitado antes de qualquer escrita em disco.
- [x] Snapshot é gravado em arquivo temporário e renomeado.
- [x] `tsc -p tsconfig.app.json --noEmit` passa sem erros.
- [x] `npm run build` do frontend executa o typecheck antes do Vite.
- [x] Tipos de domínio têm uma única fonte (`services/types.ts`).
- [x] Criação de modelo grava descrição e valida pasta/status.
- [x] Edição de modelo permite título, descrição, status e pasta.
- [x] É possível abrir o draw.io ao criar um modelo e pelo editor.
- [x] Vincular um tipo de diagrama existente não exige título e não cria novo
      modelo/arquivo (gravação em `models.diagrams`).
- [x] O preview navega entre os tipos de diagrama do modelo e permite evoluir
      contexto → container → componente → código.
- [x] O F5 restaura a tela atual, incluindo preview/modelo e tipo de diagrama,
      sem voltar à lista.
- [x] Mover uma subpasta para a raiz grava `parent_id = NULL` e a UI reflete a
      nova posição da árvore.
- [x] Criar pasta/subpasta pelo botão direito, pela barra (+ Nova subpasta) ou
      pelo atalho ＋ da linha, sem escolher explicitamente entre raiz e
      subpasta; arrastar move a pasta de nível.
- [x] Arrastar um modelo sobre uma pasta grava `folderId` e soltar no vazio o
      desvincula; renomear pasta é inline (duplo clique / menu).
- [x] O filtro de pastas funciona ao digitar, ignora acentos e mantém
      ancestrais/descendentes visíveis.
- [x] Seletores de pasta (criação e edição de modelos) exibem a hierarquia
      com indentação por profundidade, sem duplicação de nomes.
- [x] Painel de pastas com visualização expansível (expandir/recolher) e ícones
      objetivos para pasta, modelo e ações.
- [x] A API rejeita `parentId` igual à própria pasta ou a um descendente,
      prevenindo ciclos na hierarquia de pastas.
- [x] É possível importar vários arquivos/pastas locais de uma vez, com um
      resultado por item e sem interromper o lote em caso de falha.
- [x] Links públicos de arquivo do Google Drive e outras URLs são baixados pelo
      servidor; links de pasta do Drive e hosts internos são rejeitados com
      mensagem clara.
- [x] O tipo de diagrama é inferido pelo nome do arquivo/título quando o modo
      automático está selecionado.
- [x] Modelos importados já exibem DAS preenchido com os shapes e conexões do
      XML importado.
- [x] O DAS inclui inventário e seções de todos os tipos de diagrama do modelo,
      inclusive após adicionar um novo tipo.
- [x] Modelos antigos recebem o DAS atualizado no startup da API.
- [x] Editor do DAS em layout de formulario multi-step com navegacao por secoes,
      descritivos por campo e salvamento ao final.- [x] Código morto e dependências não utilizadas foram removidos.

## 11. Roadmap

1. **Estabilização:** consolidar fonte de verdade, autorização em todas as
   rotas, tratamento de erros assíncronos, testes de integração.
2. **Colaboração completa:** comentários, presença, histórico de versões.
3. **Interoperabilidade:** exportação JSON/YAML e adaptador Drive/GitLab.
4. **Escala:** realtime com persistência robusta e suporte a múltiplas
   instâncias.
