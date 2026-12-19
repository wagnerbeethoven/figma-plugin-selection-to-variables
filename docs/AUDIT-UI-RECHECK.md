# Nova auditoria técnica — 10/10/2026

Escopo: interface atual após harden, colorize, optimize e polish. Nenhuma correção de implementação foi aplicada nesta auditoria.

## Integridade

**Aprovada quanto à coerência do produto.** Configurar, revisar, criar e documentar tokens continua sendo um fluxo consistente. As melhorias preservaram o modelo de revisão e os três idiomas. O detector Impeccable retornou `[]`; isso não equivale a aprovação visual ou acessibilidade certificada.

## Avaliação

| Dimensão | Nota | Situação |
|---|---:|---|
| Acessibilidade | 3/4 | Foco do guia recuperado; foco visível ampliado e movimento reduzido corrigido |
| Desempenho | 2/4 | Estilos e prévias paginados; cartões de tokens ainda podem ser criados em massa |
| Temas | 3/4 | Tema acompanha Figma; badges usam pares com contraste calculado acima de 6,3:1 |
| Adaptação da janela | 3/4 provisório | Quebra de nomes e cabeçalho melhoradas; zoom e janelas reais não verificados |
| Integridade | 3/4 | Busca e recuperação corrigidas; criação ainda permite um plano vazio |
| **Total** | **14/20** | **Bom; corrigir os pontos restantes** |

Comparação com a primeira auditoria: **12 → 14/20**. Avaliação indicativa, não uma certificação. Achados atuais: **0 P0, 1 P1, 2 P2, 0 P3**.

## Evidências e limites

- Inspeção dos arquivos atuais e nova execução do detector.
- Handlers reais executados com o DOM simulado do projeto: seleção com 5.000 tokens primitivos criou **5.000 campos de nome**; uma resposta válida de prévia com zero entradas deixou o botão Criar ativo.
- A última execução completa nesta conversa teve **77 testes aprovados**, TypeScript e build sem erros. Essa suíte não foi repetida nesta auditoria sem mudança de implementação.
- Sem navegador renderizado, captura atual, leitor de tela, zoom ou medição de INP/FPS no Figma. A nota de adaptação permanece provisória.
- A diferença de arredondamento entre exportação e planejamento foi investigada e **não foi reportada como defeito**: os espaçamentos do scan já são arredondados antes de chegar à interface.

## Achados

### P1 — Tokens primitivos ainda podem montar milhares de cartões

**Local:** `src/ui.ts`, `renderPathGroup` e sua função `populate`, aproximadamente linhas 1080–1140. Categoria: desempenho.

A expansão sob demanda ajuda caminhos semânticos com subgrupos, mas tokens diretos como `primitive/spacing/0` a `primitive/spacing/4999` pertencem ao mesmo grupo inicialmente aberto. `populate` cria todos os cartões dessa folha, sem paginação. O teste confirmou 5.000 campos de nome, apesar da proteção de 50 cartões aplicada às listas de estilos.

**Impacto:** seleções grandes ainda produzem muito trabalho de DOM na revisão e a cada atualização da busca. O número de cartões foi medido; um travamento específico no Figma não foi reproduzido.

**Recomendação:** limitar cartões por folha usando paginação ou virtualização, preservando seleção de grupo, nomes editados, contagem e foco. Não alterar o conjunto incluído quando mudar a página. Comando: `$impeccable optimize`.

### P2 — Botões de criação ativos para plano vazio

**Local:** `src/ui.ts`, `syncCreateActions`, aproximadamente linha 1537. Categoria: integridade e estado vazio.

A condição verifica saídas selecionadas e validade da prévia, mas não se existe algum item incluído nessas saídas. Uma prévia válida com `entries: []` libera Criar e Criar/aplicar. O backend de variáveis detecta plano vazio e retorna um aviso antes de criar a coleção, portanto não foi identificado dano ao arquivo.

**Impacto:** uma ação apresentada como disponível termina sem fazer nada; o usuário precisa descobrir que não há itens marcados.

**Recomendação:** calcular a quantidade incluída nas saídas escolhidas, desativar a ação se todas estiverem vazias e exibir orientação para voltar à revisão. Manter saídas com itens válidos disponíveis mesmo quando outras estiverem vazias. Comando: `$impeccable harden`.

### P2 — Mensagens de validação e alguns nomes acessíveis continuam em inglês

**Local:** `src/variable-plan.ts:24–43`, `src/ui.html` nos controles `localeSelect` e tablist. Categoria: internacionalização e acessibilidade.

Erros como `Duplicate variable name`, `Invalid ... value` e `Variable name cannot be empty` são apresentados diretamente pela UI. Os nomes acessíveis `Language` e `Token types` também permanecem fixos em inglês, enquanto o resto da interface acompanha português/espanhol.

**Impacto:** recuperação de erros e leitura assistiva ficam inconsistentes no idioma escolhido, especialmente para quem não entende inglês.

**Recomendação:** erros estruturados com código e nome do token, traduzidos na interface; traduzir aria-labels pelo mesmo mecanismo existente. Preservar o detalhe técnico necessário para identificar o item. Comando: `$impeccable harden`.

## Correções anteriores verificadas no código

- Busca aplica o filtro aos tokens e estilos, preservando o modelo de inclusão.
- Seções do guia mantêm foco por identificador e estado expandido da prévia.
- Prévia tem recuperação após 15 segundos, repetição e descarte de resposta atrasada.
- Leitura de prévia não ocupa a fila das operações de escrita.
- Guia valida somente as seções selecionadas e mantém controles disponíveis diante de erro.
- Badges têm pares opacos por tema; variante escura usa `html.figma-dark`.
- Estilos exibem 50 cartões por página; prévias abertas exibem 100 linhas por página e fechadas não montam linhas.
- Busca agrupa atualizações por 180 ms.
- Spinner respeita movimento reduzido; botão de geração mostra estado de carregamento.

## Padrão restante

A proteção de desempenho foi aplicada a estilos e prévias, mas não foi estendida às folhas da árvore de tokens. A camada de tradução cobre o fluxo normal melhor que os erros de validação. Esses dois casos exigem completar padrões existentes, sem criar outra arquitetura.

## Próximas ações

1. **P1 — `$impeccable optimize`:** paginação nas folhas de tokens.
2. **P2 — `$impeccable harden`:** estado sem itens selecionados e mensagens traduzidas.
3. **Verificação — `$impeccable adapt`:** janela padrão/maximizada, texto ampliado e nomes longos no Figma.
4. **Acabamento — `$impeccable polish`.**

Os comandos podem ser executados individualmente ou juntos. Reexecutar `$impeccable audit` após as correções permite comparar as notas, mantendo explícitos os limites da verificação visual.

## Atualização — optimize nas folhas de tokens

O achado P1 de cartões em massa foi corrigido usando a paginação existente nas folhas da árvore de tokens. Na mesma seleção com 5.000 tokens primitivos, são construídos **50 cartões por página**, em vez de 5.000. A ação de selecionar/desmarcar o grupo continua atuando sobre todos os itens do grupo filtrado, incluindo páginas não renderizadas.

Validação: **78 testes aprovados**, incluindo nomes editados, inclusão e foco após trocar de página e desmarcação dos 5.000 itens pelo controle do grupo. TypeScript, build e detector passaram. Medição feita em DOM simulado; não atribui nova nota nem comprova desempenho visual no Figma. Os dois achados P2 permanecem pendentes.

## Atualização — harden dos estados vazios e validação

Os dois achados P2 foram corrigidos. A criação considera somente saídas com itens incluídos e permanece desativada para uma prévia válida vazia. Há orientação para voltar à revisão. Uma saída de variáveis vazia não bloqueia estilos válidos nem envia uma operação vazia de criação de variáveis.

Erros do planejamento agora têm código e parâmetros estruturados. Nomes duplicados/vazios, valores inválidos, escala inválida, conflitos de tipo/primitivo e ciclos de aliases têm mensagens em inglês, português e espanhol. A prévia transmite o detalhe estruturado para tradução no idioma atual da interface. Os nomes acessíveis do seletor de idioma e das abas também são traduzidos.

Testes cobrem criação vazia, combinação de saídas vazias/válidas, serialização dos erros pelo backend, preservação do nome do token e traduções nos três idiomas. A implementação não recebe nova nota de auditoria nesta atualização; a verificação visual no Figma continua pendente.

## Auditoria atual após o último polish — 10/10/2026

### Integridade e resultado

O fluxo continua coerente com o produto. Os três achados da segunda auditoria foram corrigidos no código: paginação das folhas de tokens, criação vazia e tradução dos erros/nomes acessíveis. O estado vazio agora também oferece retorno direto à revisão; recuperação da prévia mantém mensagem e ação agrupadas.

| Dimensão | Nota | Evidência atual |
|---|---:|---|
| Acessibilidade | 3/4 | Foco preservado, carregamento anunciado, rótulos traduzidos; falta verificação assistiva real |
| Desempenho | 3/4 | Folhas, estilos e prévias paginados; busca agrupada; faltam métricas no Figma |
| Temas | 3/4 | Pares de contraste calculados e variante pelo tema do Figma; falta inspeção renderizada |
| Adaptação da janela | 3/4 provisório | Regras de quebra/rolagem presentes; falta conferir zoom e dimensões suportadas |
| Integridade | 3/4 | Estado agregado do checkbox de grupo pode ficar desatualizado |
| **Total** | **15/20** | **Bom** |

Evolução indicativa: **12 → 14 → 15/20**. Não é certificação WCAG. Nesta rodada: **0 P0, 0 P1, 1 P2 e 0 P3** confirmados no escopo inspecionado.

### P2 — Checkbox do grupo não acompanha mudanças individuais

**Local:** `src/ui.ts:1120`, `src/ui.ts:1192`. Categoria: integridade e estado acessível.

O checkbox do grupo recebe `checked` e `indeterminate` ao montar a árvore. O checkbox individual modifica `item.include` e atualiza a prévia, mas não recalcula os controles agregados do grupo e dos ancestrais.

Execução dos handlers com dois tokens inicialmente incluídos: depois de excluir um, o grupo permaneceu com **checked=true e indeterminate=false**. O esperado é **checked=false e indeterminate=true**. Uma nova renderização recalcula corretamente, mas até esse momento o controle indica um estado incorreto.

**Impacto:** usuários, incluindo quem usa leitura assistiva, podem interpretar que todos os itens do grupo estão incluídos. O modelo de dados recebe a exclusão corretamente; não foi identificado que a criação ignore a escolha individual.

**Recomendação:** atualizar o estado agregado dos grupos afetados após cada mudança individual, incluindo ancestrais e itens de outras páginas, sem reconstruir a árvore inteira nem perder foco/página. Comando: `$impeccable harden`; finalizar com `$impeccable polish`.

### Verificação e pontos positivos

- Detector Impeccable executado novamente: `[]`.
- Teste pontual confirmou a inconsistência do grupo usando os handlers reais com DOM simulado.
- A suíte mais recente desta conversa passou com **84 testes**, TypeScript e build. Não foi repetida nesta auditoria sem alterações de implementação.
- Paginação conserva o modelo completo, incluindo itens que não estão na página visível.
- Estado vazio tem orientação e ação de retorno; prévia sem resposta oferece recuperação.
- Mensagens estruturadas preservam a identificação do token e permitem tradução nos três idiomas.
- Informação continua acompanhada de texto, sem depender apenas de cor.
- Sem capturas atuais, leitor de tela, teclado real, zoom ou métricas de interação no Figma. Essas verificações continuam pendentes e impedem afirmar que todo o fluxo passou em acessibilidade/visual.

Próximas ações: `$impeccable harden` para o estado agregado; `$impeccable adapt` para verificar a janela real e texto ampliado; `$impeccable polish` como acabamento final. Podem ser executadas separadamente ou juntas. Repetir `$impeccable audit` depois permite comparar as evidências e a nota.

## Atualização — harden do checkbox de grupo

O achado P2 de seleção agregada foi corrigido. Alterações individuais atualizam imediatamente `checked` e `indeterminate` dos grupos montados, incluindo ancestrais, usando o modelo completo de cada grupo. Ações de grupo atualizam os checkboxes visíveis sem reconstruir a árvore, mantendo a página e o foco; itens em outras páginas recebem a mesma inclusão.

Validação: **87 testes aprovados**, com cobertura de seleção parcial/vazia/completa, grupos aninhados, preservação de foco/página e inclusão em páginas não renderizadas. A nota de auditoria não foi recalculada. A verificação visual e assistiva no Figma permanece pendente.

## Atualização — adapt da janela compacta e zoom

Adicionadas regras para larguras efetivas de até 520 px, incluindo o espaço reduzido por zoom: formulários em uma coluna, navegação em duas colunas, rodapé com quebra e nome do token em uma linha própria acima de valor/ocorrências/checkbox. Controles permanecem disponíveis. Nomes de grupos podem quebrar linha; o conteúdo principal permite encolhimento no layout flex; o diálogo Sobre tem altura máxima e rolagem.

Build aprovado. A adaptação foi baseada no código, não em medições renderizadas: o navegador rejeitou a abertura de `file:` por política de segurança, e nenhuma janela do Figma estava acessível nas ferramentas. Não foi tentado contornar esse bloqueio. O teste no Figma em 560×720 e 920×900, temas claro/escuro, zoom de 200%, teclado e leitor de tela continua pendente. Estas regras não significam aprovação visual nem criam uma versão móvel do plugin.
