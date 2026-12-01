import { test, expect, type Page } from '@playwright/test';

const user = { id: 'user-1', email: 'ana@example.com', name: 'Ana' };
const org = { id: 'org-1', name: 'Arquitetura', slug: 'arquitetura', role: 'owner' };
const createdModel = {
  id: 'model-1',
  org_id: org.id,
  folder_id: null,
  parent_id: null,
  title: 'Loja',
  description: 'Modelo criado a partir de um padrão PlantUML',
  status: 'draft',
  c4_type: 'container',
  c4_scope: null,
  drawio_xml: null,
  elements: [],
  edges: [],
  created_at: '2026-01-02T03:04:05.000Z',
  updated_at: '2026-01-02T03:04:05.000Z',
};

const plantUmlTemplates = [
  {
    id: 'containers',
    name: 'Sistema e containers',
    description: 'Aplicação web, API e banco de dados.',
    c4Type: 'container',
    format: 'plantuml',
    content: '@startuml\ntitle Sistema e containers\n@enduml',
  },
];

/**
 * Mock da API usado pelos testes. Responde o suficiente para o bootstrap da
 * sessão (auth/me + catálogo vazio) e para o POST de login.
 */
async function mockApi(
  target: Page | import('@playwright/test').BrowserContext,
  options: {
    models?: unknown[];
    modelDetail?: unknown;
    importSnapshot?: unknown;
    folders?: unknown[];
  } = {}
): Promise<void> {
  const modelList = options.models ?? [];
  const modelDetail = options.modelDetail ?? createdModel;
  const folderList = [...(options.folders ?? [])];
  await target.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();

    if (method === 'POST' && path === '/api/folders') {
      const body = JSON.parse(request.postData() ?? '{}') as {
        name?: string;
        parentId?: string | null;
      };
      const created = {
        id: `folder-${folderList.length + 1}`,
        org_id: org.id,
        name: body.name ?? 'Nova pasta',
        parent_id: body.parentId ?? null,
        created_at: '2026-01-02T03:04:05.000Z',
        updated_at: '2026-01-02T03:04:05.000Z',
      };
      folderList.push(created);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(created),
      });
    }

    if (method === 'PUT' && path.startsWith('/api/folders/')) {
      const id = path.split('/').pop();
      const body = JSON.parse(request.postData() ?? '{}') as {
        name?: string;
        parentId?: string | null;
      };
      const folder = (folderList as Array<Record<string, unknown>>).find((item) => item.id === id);
      if (!folder) {
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Pasta não encontrada' }),
        });
      }
      if (body.name !== undefined) folder.name = body.name;
      if (body.parentId !== undefined) folder.parent_id = body.parentId;
      folder.updated_at = '2026-01-02T03:04:05.000Z';
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(folder),
      });
    }

    if (method === 'PUT' && path.startsWith('/api/models/')) {
      const id = path.split('/').pop();
      const body = JSON.parse(request.postData() ?? '{}') as { folderId?: string | null };
      const model = (modelList as Array<Record<string, unknown>>).find((item) => item.id === id);
      if (model && body.folderId !== undefined) model.folder_id = body.folderId;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(model ?? {}),
      });
    }

    if (method === 'POST' && path === '/api/auth/login') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ token: 'e2e-token', user }),
      });
    }

    if (method === 'POST' && path === '/api/models/import/plantuml') {
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ...createdModel,
          import: {
            modelId: createdModel.id,
            mode: 'replace',
            elements: 0,
            relationships: 0,
            views: 1,
            skippedRelationships: 0,
          },
        }),
      });
    }

    if (method === 'GET' && path === '/api/models/model-1/export/plantuml') {
      return route.fulfill({
        status: 200,
        contentType: 'text/plain; charset=utf-8',
        body: '@startuml\ntitle Loja\n@enduml',
      });
    }

    if (method === 'POST' && path === '/api/models/model-1/import/plantuml') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          das_content: '',
          import: {
            modelId: 'model-1',
            mode: 'replace',
            elements: 1,
            relationships: 0,
            views: 1,
            skippedRelationships: 0,
          },
          model: options.importSnapshot ?? null,
        }),
      });
    }

    const responses: Record<string, unknown> = {
      '/api/auth/me': { user, org },
      '/api/models': modelList,
      '/api/folders': folderList,
      '/api/apps': [],
      '/api/services': [],
      '/api/models/import/plantuml/templates': { templates: plantUmlTemplates },
      '/api/models/model-1': modelDetail,
    };

    if (method === 'GET' && path in responses) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(responses[path]),
      });
    }

    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: `rota não mockada: ${method} ${path}` }),
    });
  });
}

test('sem sessão, mostra a tela de login', async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await page.goto('/');

  await expect(page.getByPlaceholder('Email')).toBeVisible();
  await expect(page.getByPlaceholder('Senha')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
  await expect(
    page.getByText('Modele arquitetura C4 viva em equipe', { exact: false })
  ).toBeVisible();
});

test('login com API mockada entra no workspace e mostra a sessão', async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await mockApi(page);
  await page.goto('/');

  await page.getByPlaceholder('Email').fill('ana@example.com');
  await page.getByPlaceholder('Senha').fill('segredo');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByText('ana@example.com · Owner')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arquivos', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Catálogo', exact: true })).toBeVisible();
});

test('deep link abre o catálogo e a navegação atualiza o hash', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });
  await mockApi(page);

  await page.goto('/#/catalog');
  await expect(page.getByRole('heading', { name: 'Catálogo', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/catalog$/);

  await page.getByRole('button', { name: 'Arquivos', exact: true }).click();
  await expect(page).toHaveURL(/#\/files$/);
});

test('cria modelo novo a partir de um padrão PlantUML', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });
  await mockApi(context);

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Arquivos', exact: true })).toBeVisible();

  await page.getByRole('button', { name: '+ Novo modelo' }).click();

  await page.getByPlaceholder('Título do modelo').fill('Loja');
  await page.getByLabel('Padrão PlantUML do novo modelo').selectOption('containers');

  const popupPromise = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  const editor = await popupPromise;
  await editor.waitForLoadState('domcontentloaded');

  await expect(editor).toHaveURL(/#\/models\/model-1$/);
  await expect(editor.getByRole('button', { name: 'Voltar' })).toBeVisible();
  // O painel PlantUML abre já na primeira visualização do modelo criado.
  await expect(editor.getByRole('heading', { name: 'PlantUML · Loja' })).toBeVisible();
  await expect(editor.getByLabel('Código PlantUML do modelo')).toHaveValue(/@startuml/);
});

test('lista abre o editor de código PlantUML do modelo', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });
  await mockApi(page, { models: [createdModel] });

  await page.goto('/#/files');
  await page.getByRole('button', { name: 'Editar código (PlantUML)' }).click();

  await expect(page.getByRole('heading', { name: 'PlantUML · Loja' })).toBeVisible();
  await expect(page.getByLabel('Código PlantUML do modelo')).toHaveValue(/@startuml/);
});

test('editor mantém apenas os botões essenciais no rodapé', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });
  await mockApi(page);

  await page.goto('/#/models/model-1');
  await expect(page.getByRole('button', { name: 'Voltar' })).toBeVisible();

  for (const name of ['PlantUML', 'Exportar', 'Auto layout', 'Editar modelo', 'Abrir draw.io', 'Versões', 'Inspeções', 'Excluir']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  for (const name of ['Abrir em nova aba', 'Desfazer', 'Refazer', 'Adicionar objetos (PlantUML)', 'Importar draw.io']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  await expect(page.getByRole('button', { name: /^Comentários/ })).toHaveCount(0);
});

test('aplicar PlantUML pela lista atualiza o estado colaborativo', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });

  const appliedElement = {
    id: 'el-1',
    model_id: 'model-1',
    type: 'system',
    title: 'Loja API',
    description: null,
    metadata: null,
    position_x: 12,
    position_y: 34,
    order: 0,
  };
  const modelDetail = { ...createdModel, elements: [appliedElement] };
  await mockApi(page, { models: [modelDetail], modelDetail });

  // Sem o push do snapshot, o editor reabriria com o desenho antigo e o
  // projetor poderia sobrescrever no Postgres o conteúdo recém-aplicado.
  const patches: Array<Record<string, unknown>> = [];
  await page.routeWebSocket(/ws:\/\/localhost:4001/, (ws) => {
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as {
        type?: string;
        modelId?: string;
        patch?: { op?: string; data?: unknown };
      };
      if (message.type === 'join') {
        ws.send(
          JSON.stringify({ type: 'state', modelId: message.modelId, model: { elements: [], edges: [] } })
        );
        return;
      }
      if (message.type === 'patch') {
        patches.push(message as Record<string, unknown>);
        ws.send(
          JSON.stringify({
            type: 'update',
            modelId: message.modelId,
            model: message.patch?.data ?? { elements: [], edges: [] },
          })
        );
      }
    });
  });

  await page.goto('/#/files');
  await page.getByRole('button', { name: 'Editar código (PlantUML)' }).click();
  const source = page.getByLabel('Código PlantUML do modelo');
  await expect(source).toHaveValue(/@startuml/);
  await source.fill('@startuml\ntitle Loja\nSystem(api, "Loja API")\n@enduml');
  await page.getByRole('button', { name: 'Aplicar no modelo' }).click();

  await expect(page.getByText(/Modelo atualizado/)).toBeVisible();
  await expect
    .poll(() => patches.some((patch) => (patch.patch as { op?: string } | undefined)?.op === 'replaceModel'))
    .toBe(true);
  const replace = patches.find(
    (patch) => (patch.patch as { op?: string } | undefined)?.op === 'replaceModel'
  );
  expect(JSON.stringify(replace)).toContain('Loja API');
});

test('snapshot PlantUML é propagado mesmo quando a releitura do modelo falha', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });

  const appliedElement = {
    id: 'el-snapshot',
    model_id: 'model-1',
    type: 'system',
    title: 'Snapshot sem GET',
    description: null,
    metadata: null,
    position_x: 12,
    position_y: 34,
    order: 0,
  };
  await mockApi(page, {
    models: [{ ...createdModel, elements: [appliedElement] }],
    modelDetail: { ...createdModel, elements: [appliedElement] },
    importSnapshot: { elements: [appliedElement], edges: [] },
  });

  // Esta releitura é apenas um enriquecimento de metadados. Sua falha não
  // pode impedir o envio do snapshot devolvido pela importação.
  await page.route('**/api/models/model-1', async (route) => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'GET indisponível' }),
    });
  });

  const patches: Array<Record<string, unknown>> = [];
  await page.routeWebSocket(/ws:\/\/localhost:4001/, (ws) => {
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as {
        type?: string;
        modelId?: string;
        patch?: { op?: string; data?: unknown };
      };
      if (message.type === 'join') {
        ws.send(
          JSON.stringify({ type: 'state', modelId: message.modelId, model: { elements: [], edges: [] } })
        );
        return;
      }
      if (message.type === 'patch') {
        patches.push(message as Record<string, unknown>);
        ws.send(
          JSON.stringify({
            type: 'update',
            modelId: message.modelId,
            model: message.patch?.data ?? { elements: [], edges: [] },
          })
        );
      }
    });
  });

  await page.goto('/#/files');
  await page.getByRole('button', { name: 'Editar código (PlantUML)' }).click();
  await page.getByLabel('Código PlantUML do modelo').fill(
    '@startuml\ntitle Snapshot sem GET\nSystem(api, "Snapshot sem GET")\n@enduml'
  );
  await page.getByRole('button', { name: 'Aplicar no modelo' }).click();

  await expect
    .poll(() => patches.some((patch) => (patch.patch as { op?: string } | undefined)?.op === 'replaceModel'))
    .toBe(true);
  const replace = patches.find(
    (patch) => (patch.patch as { op?: string } | undefined)?.op === 'replaceModel'
  );
  expect(JSON.stringify(replace)).toContain('Snapshot sem GET');
});

test('explorador cria pastas e subpastas pelo botão direito', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });
  await mockApi(page, {
    folders: [
      {
        id: 'folder-1',
        org_id: org.id,
        name: 'Arquitetura',
        parent_id: null,
        created_at: '2026-01-02T03:04:05.000Z',
        updated_at: '2026-01-02T03:04:05.000Z',
      },
    ],
  });

  await page.goto('/#/files');

  // A hierarquia é exibida como um explorador: sem rótulos de "pasta raiz".
  await expect(page.getByText('Arquitetura')).toBeVisible();
  await expect(page.getByText('Pasta raiz')).toHaveCount(0);

  // Botão direito na pasta oferece a criação de subpasta no próprio nível.
  await page.getByText('Arquitetura').click({ button: 'right' });
  await expect(page.getByText('Pasta: Arquitetura')).toBeVisible();
  await page.getByRole('menuitem', { name: /Nova subpasta/ }).click();
  await expect(page.getByText('Subpasta de “Arquitetura”:')).toBeVisible();
  await page.getByPlaceholder('Nome da subpasta').fill('Detalhes');
  await page.getByPlaceholder('Nome da subpasta').press('Enter');
  await expect(page.getByText('Detalhes', { exact: true })).toBeVisible();

  // Caminho explícito: selecionar a pasta e usar "+ Nova subpasta".
  await page.getByText('Arquitetura').click();
  await page.getByRole('button', { name: '+ Nova subpasta' }).click();
  await page.getByPlaceholder('Nome da subpasta').fill('Serviços');
  await page.getByPlaceholder('Nome da subpasta').press('Enter');
  await expect(page.getByText('Serviços', { exact: true })).toBeVisible();

  // Atalho "+" na própria linha da pasta.
  await page.getByRole('button', { name: 'Nova subpasta em Arquitetura' }).click();
  await page.getByPlaceholder('Nome da subpasta').fill('Dados');
  await page.getByPlaceholder('Nome da subpasta').press('Enter');
  await expect(page.getByText('Dados', { exact: true })).toBeVisible();

  // Botão direito na área vazia cria uma pasta na raiz.
  await page.getByRole('heading', { name: 'Explorador' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Nova pasta/ }).click();
  await page.getByPlaceholder('Nome da pasta').fill('Nova');
  await page.getByPlaceholder('Nome da pasta').press('Enter');
  await expect(page.getByText('Nova', { exact: true })).toBeVisible();
});

test('explorador renomeia pasta inline e move modelos por arrastar', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('c4arch_token', 'e2e-token');
  });
  const folder = {
    id: 'folder-1',
    org_id: org.id,
    name: 'Sistemas',
    parent_id: null,
    created_at: '2026-01-02T03:04:05.000Z',
    updated_at: '2026-01-02T03:04:05.000Z',
  };
  await mockApi(page, {
    folders: [folder],
    models: [
      { ...createdModel, id: 'model-1', title: 'Dentro', folder_id: 'folder-1' },
      { ...createdModel, id: 'model-2', title: 'Solto', folder_id: null },
    ],
  });

  await page.goto('/#/files');
  await expect(page.getByText('Sistemas', { exact: true })).toBeVisible();

  // Renomear inline: clique duplo no nome abre o campo na própria linha.
  await page.getByText('Sistemas', { exact: true }).dblclick();
  const renameInput = page.getByRole('textbox', { name: 'Renomear Sistemas' });
  await expect(renameInput).toBeVisible();
  await renameInput.fill('Plataforma');
  await renameInput.press('Enter');
  await expect(page.getByText('Plataforma', { exact: true })).toBeVisible();
  await expect(page.getByText('Sistemas', { exact: true })).toHaveCount(0);

  // Arrastar um modelo sem pasta para dentro da pasta grava o folderId.
  const putRequest = page.waitForRequest(
    (request) => request.method() === 'PUT' && request.url().includes('/api/models/model-2')
  );
  await page.getByText('Solto').dragTo(page.getByText('Plataforma', { exact: true }));
  const put = await putRequest;
  expect(put.postDataJSON()).toMatchObject({ folderId: 'folder-1' });
  await expect(page.getByText('Modelos sem pasta')).toHaveCount(0);
});
