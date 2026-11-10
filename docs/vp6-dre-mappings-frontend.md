# De/Para da DRE VP6 → MRP (frontend)

Acesso: Administração → Integrações → VP6 → **De/Para da DRE VP6 → MRP**.
O contrato adicional `docs/vp6-dre-mappings.md` não estava disponível no repositório;
esta implementação segue os endpoints e campos fornecidos na solicitação.

## Fluxo

A página existente resolve `accountPlanId` e carrega a configuração. O diálogo
carrega vínculos e destinos persistidos, restaura versão, visão e período quando
retornados pelo servidor. Versão inicial sugerida: 2, editável. Nenhum ano é fixado.
O usuário informa os filtros e aciona **Carregar grupos e subgrupos**. Não há seletor de filial.
As datas são opcionais em par e são omitidas quando vazias.

A árvore pesquisa nome/código e lista somente GRUPO e SUBGRUPO, preservando a cascata retornada pelo servidor. Ambos são selecionáveis quando possuem ID, mesmo com filhos. Selecionar um grupo não seleciona automaticamente seus subgrupos. Contas, indicadores e agregadores são omitidos da árvore. As classificações vêm exclusivamente de `/dre/mappings/destinations`,
com os nomes persistidos e agrupamento por totalizador. Várias origens podem ser
vinculadas ao mesmo destino; reassociar uma origem substitui somente seu destino.
A identidade de cada vínculo é sempre `sourceType:sourceId`.

Os vínculos aparecem agrupados por destino. Filtros e busca afetam somente a
exibição. Remover, trocar destino e limpar tudo modificam o estado local;
limpar exige confirmação. **Cancelar alterações** restaura o último salvo,
inclusive filtros de consulta. **Validar** executa POST sem gravar. **Salvar**
executa PUT com o conjunto completo, incluindo vínculos ocultos e ausentes na
estrutura. Um conjunto vazio remove todos os vínculos. Nenhum valor é importado.

## Revisão e falhas

`revision` e `contextKey` são sempre recebidos do servidor. Após PUT, os vínculos
e a revisão são atualizados pela resposta. HTTP 409 preserva a edição e oferece
recarga confirmada; não existe reenvio automático. HTTP 422 conserva o rascunho
e associa `issues.itemIndex` ao snapshot enviado, independentemente da ordenação.
Falhas externas oferecem nova consulta sem apagar seleção ou vínculos.

Mudanças de filtros invalidam a validação e exigem nova consulta antes de salvar.
`contextChanged` exige carregar grupos e subgrupos e marcar a revisão explícita. Destinos
indisponíveis e origens ausentes permanecem visíveis e removíveis. Origens sem
vínculo são pendências, não impedimentos de gravação parcial.

Permissões reutilizam as roles e a permissão do escopo da integração existente.
Integração desabilitada permite consultar vínculos, bloqueando gravações.
A proteção de navegação/fechamento reutiliza `useUnsavedChanges`; consultas e ações
são abortadas no descarte do plano e ignoram respostas posteriores ao aborto.

## Verificação

`vp6Dre.test.ts` cobre seleção elegível, nomes/códigos duplicados, muitos para um,
reassociação, payload completo, remoção, limpeza, revisão/contexto do servidor,
endpoints, datas opcionais e associação dos erros por índice enviado.
Os testes usam transporte simulado e não gravam em backend remoto.
É necessário validar o fluxo visual em ambiente autenticado com dados VP6 reais,
incluindo conflitos entre usuários e navegação entre escopos.

Vínculos antigos de CONTA são preservados no conjunto salvo e sinalizados para remoção explícita. Os novos vínculos usam sourceType GRUPO ou SUBGRUPO; a aceitação desses tipos depende do backend. Nenhuma alteração de backend foi realizada.
