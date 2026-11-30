# Consulta da DRE com VP6

A aba DRE mantém a tabela existente e começa em MRP. Quando a configuração salva
está configurada e habilitada, o menu Filtros oferece MRP, orçamento VP6 com
realizado MRP e orçamento/realizado VP6. Mostrar Orçamento continua controlando
somente a visibilidade das colunas.

A abertura da aba e a mudança do plano consultam apenas os GETs de configuração
e de/para. Não executam teste de conexão nem validação do formulário. Pendências
do de/para são informativas; a consulta da DRE continua sujeita à validação final
do backend. Erros não mudam automaticamente a origem selecionada.

Os resultados são identificados por plano, ano e origem. Trocas cancelam os
pedidos anteriores e descartam suas respostas; a tabela e a exportação não usam
dados de uma chave diferente. Os detalhes também têm cache separado por chave,
invalidado quando a resposta principal muda. Somente cenários MRP com detalhes
disponíveis podem buscar lançamentos. A expansão hierárquica é independente.

Verificar integração abre a rota existente `integracoes` no mesmo escopo.
O parâmetro `tab=dre` mantém a aba ao voltar pelo navegador, quando configuração
e de/para são consultados novamente. A exportação utiliza a resposta selecionada,
os meses e as colunas visíveis, preservando zero e ausência de valor; o nome do
arquivo identifica a origem.

## Arquivos desta implementação

- `src/Features/BalanceSheet/BalancoReclassificado/index.tsx`
- `src/Features/BalanceSheet/BalancoReclassificado/dreSource.test.ts`
- `src/Features/BalanceSheet/DreV2/table.tsx`
- `src/Features/BalanceSheet/DreV2/SourceControls.tsx`
- `src/Features/BalanceSheet/DreV2/useDreSource.ts`
- `src/Features/BalanceSheet/DreV2/useDreDetails.ts`
- `src/Features/BalanceSheet/DreV2/source.ts`
- `src/Features/BalanceSheet/DreV2/api.ts`
- `src/Features/BalanceSheet/DreV2/columns.ts`
- `src/Features/BalanceSheet/DreV2/export.ts`
- `src/services/apis/routes/dreV2.service.ts`
- `src/services/apis/routes/vp6.service.ts` (fallback para ProblemDetails.title)
- `src/types/dreV2.ts`
- `docs/vp6-dre-query.md`

As alterações locais preexistentes em `Integrations/index.tsx` e
`Integrations/Vp6DreMappings.tsx` não fazem parte desta implementação.

## Validação e dependências

- Build de homologação, incluindo TypeScript: aprovado (aviso de chunks grandes).
- ESLint dos novos módulos e do serviço DRE: aprovado.
- Testes direcionados de origem e expansão: 8 aprovados.
- Suíte completa: 59 aprovados, 1 falha preexistente no nome da aba
  (espera `BP Reclassificado`; o código já usa `Balanço Reclassificado`).

Sem novas bibliotecas. A imagem de referência não foi incluída no anexo.
A validação visual e de ponta a ponta com autenticação e dados VP6 reais está
pendente, incluindo trocas rápidas e retorno da configuração. O endpoint de
detalhes foi implementado com envelope `{ data: DreV2DetailItem[] }`, coerente
com os itens já consumidos pela tabela; o formato exato deve ser confirmado
no ambiente integrado, pois o pedido não forneceu um exemplo dessa resposta.
