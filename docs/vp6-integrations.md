# Integrações VP6

Acesso: Administração → Integrações, nos três níveis de `withScopes("integracoes")`.
O seletor `CompanyNavigationDropdown` navega entre os escopos; `useAccountPlanId`
resolve a identidade usada nas requisições. IDs de grupo, empresa e unidade nunca
substituem o ID do plano. A configuração é compartilhada pelos escopos que resolvem
o mesmo plano, conforme a identidade do contrato.

## Componentes e comportamento

- `Features/Integrations/index.tsx`: página, card e modal VP6. Reutiliza MainTemplate,
  layout de Params, seletor de escopo, PermissionProvider, MUI e notificações Sonner.
- A modal utiliza Dialog do MUI para foco, Escape, retorno de foco, rolagem e ações.
- Cada abertura inicia um formulário a partir do servidor. Cancelar não grava.
- Trocar schema limpa as filiais e o teste. Requisições são abortadas e respostas antigas
  são ignoradas. Não há cache nem persistência paralela no navegador.
- A paginação busca todas as páginas pelo MRP, sem seguir URLs externas.
- O status usa `configured`, `complete` e `enabled`, nunca o resultado do teste.
- Desabilitar mantendo o vínculo funciona sem depender das listas externas,
  inclusive sem filiais selecionadas. O multiselect é opcional; a seleção vazia envia `branchIds: []`. Configurações antigas com `branchId` continuam sendo lidas.
- `useUnsavedChanges` protege fechamento/navegação com confirmação nativa e saída
  da página com beforeunload, mantendo BrowserRouter/HashRouter existentes.

## HTTP

Prefixo: `/api/accountplans/{accountPlanId}/integrations/vp6`.

| Método | Sufixo | Dados |
| --- | --- | --- |
| GET | vazio | configuração persistida |
| GET | `/organizations` | organizações autorizadas |
| GET | `/branches` | `schemaName`, `page`, `page_size=1000` |
| POST | `/test` | `{ schemaName }` |
| PUT | vazio | `{ schemaName, branchIds, enabled }`, sempre incluindo o array branchIds |

O cliente autenticado existente adiciona o token MRP. As respostas HTTP da integração
são tratadas localmente para que um 401 externo não acione o logout global. Os seis
códigos ProblemDetails do contrato têm mensagens próprias; códigos externos não
documentados usam detail/message do servidor. Não há credenciais VP6 no frontend.

## Autorização

A consulta da configuração continua sujeita à autorização do backend. Edição exige
role administrativa existente (Admin, Desenvolvedor ou Gestor) e permissão de edição
no nó selecionado da hierarquia retornada por `getDropdownNavigation`. Permissões
desconhecidas ou ainda não carregadas resultam em somente leitura. A lista explícita
de nomes de edição está em `hasEditPermission`; não são inferidos IDs numéricos de
permissão. O backend permanece responsável por autorizar cada operação.

## Verificação

`npm test` inclui `vp6.test.ts`, usando node:test e transporte simulado isolado:
status, registros antigos, validação da filial, paginação, resposta antiga abortada,
identidade exata do plano/schema, teste sem PUT, payload completo, desabilitação,
permissões de leitura e conflitos sem mutação do formulário.

Os testes não exercitam DOM/navegador. Validar em ambiente autenticado: navegação
pelo card/sidebar, busca nos selects, fechamento por Escape, foco, voltar/avançar,
troca de contexto e layout mobile. Não foram realizadas gravações em backend remoto
nem importação de orçamento, De/Para ou sincronização.
