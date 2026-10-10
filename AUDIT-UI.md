# Auditoria técnica da interface — 10/10/2026

Escopo: configuração, revisão, criação, guia de estilos e código que gera a documentação no canvas. Comando: Impeccable audit. Nenhuma correção de implementação foi aplicada nesta auditoria.

## Integridade da implementação

O sistema tem uma identidade coerente com a tarefa: revisar tokens extraídos de uma seleção, criar variáveis/estilos e documentar foundations. **Aprovado quanto à coerência; com falhas funcionais a corrigir.** O detector Impeccable retornou `[]` para `src/ui.html` e `src/ui.ts`. Isso não detectou os problemas de busca, foco e validação descritos abaixo.

## Resultado

| Dimensão | Nota | Evidência principal |
|---|---:|---|
| Acessibilidade | 2/4 | Controle focado removido ao selecionar seções; contraste insuficiente de badges sobre branco |
| Desempenho | 2/4 | Prévia de criação e listas de estilos criam todos os elementos de uma vez |
| Temas | 2/4 | Cores de badges fixas; destaque segue o tema do sistema operacional |
| Adaptação da janela | 3/4 provisório | Rolagem e layouts flexíveis presentes; faltam testes renderizados nas janelas suportadas e com texto ampliado |
| Integridade | 3/4 | Fluxo consistente, mas busca e escopo da validação não correspondem ao comportamento esperado |
| **Total** | **12/20** | **Aceitável; há trabalho significativo a fazer** |

Notas são uma avaliação técnica indicativa, não uma certificação WCAG. Foram encontrados **0 P0, 3 P1, 4 P2 e 0 P3**. Não foi confirmado nesta auditoria o travamento anteriormente relatado no Figma.

## Evidência e limites

- Inspeção do código atual e detector Impeccable.
- Execução dos handlers reais de `src/ui.ts` com o DOM simulado já usado pelo projeto: uma busca sem correspondência deixou **1 cartão de token** visível; mudar uma seção do guia removeu o controle focado da árvore atual.
- Cálculo de contraste pelas cores CSS, incluindo composição do fundo com 10% de opacidade sobre branco. Não foi medida a cor computada da janela real do Figma.
- Tamanhos atuais: `dist/ui.js` 112.946 bytes, `dist/code.js` 131.048 bytes e `dist/ui.html` 151.373 bytes. O HTML já contém o script da UI; esses dois arquivos não representam necessariamente duas transferências em execução.
- Sem captura visual atual, navegador real, leitor de tela, zoom ou gesto de toque. O escopo suportado é a janela de desktop do plugin, de 560 × 720 ou 920 × 900; não foi exigida uma versão móvel.
- A suíte completa não foi repetida nesta auditoria: a implementação não mudou. A última execução nesta conversa teve 68 testes aprovados.

## P1 — corrigir antes de publicar

### 1. Busca não filtra os tokens

**Local:** `src/ui.ts:765`, `src/ui.ts:1015`. Categoria: integridade.

O campo anuncia busca de tokens e estilos. Entretanto, `matchesSearch` só é usado nas listas de estilos; `renderGroupInto` recebe todos os tokens da categoria, independentemente do texto pesquisado. A execução com uma busca sem correspondência confirmou que o cartão continuou presente.

**Impacto:** usuários não conseguem localizar tokens em seleções grandes e podem interpretar os resultados como correspondências válidas.

**Recomendação:** aplicar o filtro antes de agrupar tokens; manter a inclusão independente da visibilidade; mostrar um estado específico de busca sem resultados. Comando: `$impeccable harden`.

### 2. Selecionar seções do guia remove o foco do teclado

**Local:** `src/ui.ts:504–521`. Categoria: acessibilidade.

O evento `change` chama `renderDesignGuide`, que executa `replaceChildren` e recria todos os checkboxes. A referência focada deixa de pertencer à árvore atual. A prévia expandida também é descartada a cada mudança.

**Impacto:** seleção por teclado perde continuidade; o usuário precisa reencontrar o controle e reabrir a prévia. A consequência exata da próxima tecla Tab ainda precisa ser verificada em navegador real. Referência relevante: [WCAG 2.4.3, ordem de foco](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html).

**Recomendação:** atualizar contagem, seleção e prévia preservando os controles; se reconstrução for necessária, restaurar foco por identificador estável e preservar o estado do details. Comando: `$impeccable harden`.

### 3. Badges não atingem o contraste mínimo sobre branco

**Local:** `src/ui.html:741–763`. Categoria: acessibilidade e temas.

Para texto de 12 px, as combinações declaradas, compostas sobre branco, resultam em aproximadamente:

| Badge | Contraste |
|---|---:|
| Tipografia | 3,70:1 |
| Alias | 3,46:1 |
| Estilo | 4,28:1 |

O limite AA para texto normal é 4,5:1. [WCAG 1.4.3, contraste mínimo](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). O achado é confirmado para esse fundo; deve ser reavaliado com as cores computadas dos temas reais.

**Impacto:** categorias e relações de alias ficam difíceis de ler para usuários com baixa visão.

**Recomendação:** texto com token de cor legível em ambos os temas; reservar a cor de categoria para borda ou indicador, ou definir pares acessíveis de texto/fundo por tema. Comando: `$impeccable colorize`.

## P2 — próxima rodada

### 4. Listas grandes ainda são construídas integralmente

**Local:** `src/ui.ts:642`, `src/ui.ts:765`, `src/ui.ts:925–1005`. Categoria: desempenho.

A prévia de criação cria um `li` para cada variável antes de abrir o details. A aba ativa monta todos os cartões de estilos, e cada tecla na busca chama o render completo. Os tokens já têm expansão sob demanda, mas esses outros caminhos não têm a mesma proteção.

**Impacto:** o trabalho de DOM cresce com todo o resultado, mesmo quando detalhes estão fechados; seleções grandes podem atrasar a digitação. Não foi medido tempo de quadro em navegador real.

**Recomendação:** criação sob demanda dos detalhes, paginação ou virtualização de estilos e atualização restrita ao resultado da busca. Comando: `$impeccable optimize`.

### 5. Prévia sem resposta deixa a criação indisponível

**Local:** `src/ui.ts:1391`, `src/ui.ts:1456`. Categoria: integridade e tratamento de erros.

`requestImpactPreview` marca `previewValid = false` e desativa a criação até receber a resposta correta. Ao contrário do scan, a prévia não tem prazo de recuperação, ação de tentar novamente ou mensagem de falha por ausência de resposta.

**Impacto:** uma chamada de leitura pendente pode deixar os botões desativados sem explicar como continuar.

**Recomendação:** recuperação para essa leitura, com aviso e botão de repetir; manter a criação bloqueada enquanto a prévia não for válida. Não aplicar liberação por tempo a operações que escrevem no arquivo. Comando: `$impeccable harden`.

### 6. Destaque usa o tema do sistema, não o tema da janela do Figma

**Local:** `src/ui.html:15`. Categoria: temas.

As cores-base seguem `--figma-color-*`, mas `--plugin-accent` muda por `prefers-color-scheme`. Quando o tema escolhido no Figma difere do sistema operacional, esses dois conjuntos de cores podem divergir.

**Impacto:** o plugin combina superfícies de um tema com o destaque previsto para outro; consistência e contraste não estão garantidos.

**Recomendação:** derivar a variante do tema efetivo fornecido pelo Figma e validar os pares completos. Comando: `$impeccable colorize`.

### 7. Validação do guia inclui seções não escolhidas

**Local:** `src/ui.ts:467–481`, `src/ui.ts:496–510`. Categoria: integridade.

`getGuideItems` valida cores, raios e espaçamentos antes de aplicar `guideSections`. Um nome duplicado ou valor inválido nesses tokens pode impedir a geração de tipografia/efeitos, mesmo quando o usuário pretende documentar somente essas seções. Um erro na renderização ainda retorna antes de mostrar os controles de seção.

**Impacto:** um problema fora do escopo escolhido bloqueia uma documentação válida e dificulta retirar a seção problemática.

**Recomendação:** manter os controles disponíveis e validar somente as seções selecionadas; exibir o erro junto à seção afetada. Comando: `$impeccable harden`.

## Padrões recorrentes

- Reconstrução ampla de DOM simplifica a implementação, mas perde estado e cria trabalho desnecessário.
- Algumas proteções estão concentradas no scan; prévias e listas de estilos ainda não têm cobertura equivalente.
- Tokens do Figma convivem com cores fixas e uma segunda fonte de tema.

## Pontos positivos

- Tabs com roles, aria-controls, seleção e navegação por setas, Home e End.
- Inputs e checkboxes com nomes acessíveis; foco visível nos controles principais.
- Preferência por movimento reduzido desativa animações contínuas sem esconder o estado textual.
- Expansão dos grupos de tokens e da prévia do guia sob demanda.
- Escape de HTML nos nomes e uso de textContent nas mensagens de resultado.
- Validação anterior à criação de variáveis, resultados persistentes e avisos de fontes indisponíveis.
- Documentação com textos mínimos de 12 px e títulos nos três idiomas.

## Ordem recomendada

1. **P1 — `$impeccable harden`:** busca de tokens e preservação de foco.
2. **P1/P2 — `$impeccable colorize`:** contraste dos badges e sincronização do tema.
3. **P2 — `$impeccable harden`:** recuperação da prévia e validação por seção.
4. **P2 — `$impeccable optimize`:** detalhes e listas grandes.
5. **Verificação — `$impeccable adapt`:** conferir 560/920 px, texto ampliado e nomes longos; corrigir apenas defeitos reproduzidos.
6. **Acabamento — `$impeccable polish`.**

É possível executar os comandos individualmente, em conjunto ou em outra ordem. Reexecutar `$impeccable audit` depois das correções permite comparar os resultados.

## Atualização — Impeccable harden

Aplicadas correções dos achados **1, 2, 5 e 7**:

- Busca de tokens por nome, categoria e origem, com estado sem resultados. Edições e inclusão são preservadas ao filtrar.
- Foco restaurado por identificador estável nos controles de seção; estado expandido da prévia preservado.
- Prévia com prazo de 15 segundos, ação de repetir e descarte de respostas atrasadas. Falha mantém a criação desativada até uma prévia válida. Leituras de prévia não ocupam a fila de operações que alteram o arquivo.
- Guia valida somente as seções selecionadas e mantém os controles disponíveis quando há erro.
- Mensagens novas em inglês, português e espanhol; áreas de resultados permitem quebra de nomes longos.

Validação desta rodada: **73 testes aprovados**, TypeScript sem erros e detector Impeccable sem ocorrências. Os testes de interface usam DOM simulado, não comprovam aparência, próximo destino do Tab, zoom ou comportamento de leitor de tela no Figma. Não foi atribuída uma nova nota de auditoria. Os achados de contraste/tema e desempenho permanecem para `colorize` e `optimize`.

## Atualização — Impeccable colorize

Aplicadas correções dos achados **3 e 6**. Os cinco tipos de badge usam pares opacos de texto e fundo por tema, com nomes mantidos como identificação. O destaque conserva verde-azulado no claro e dourado no escuro. A variante escura segue `html.figma-dark`, fornecida pelo Figma com `themeColors`, em vez da preferência do sistema operacional. Referência: [CSS Variables and Theming do Figma](https://developers.figma.com/docs/plugins/css-variables/).

Contraste calculado a partir dos pares CSS finais:

| Elemento | Claro | Escuro |
|---|---:|---:|
| Badge cores | 6,43:1 | 8,04:1 |
| Badge tipografia | 6,37:1 | 8,07:1 |
| Badge tamanhos | 6,59:1 | 8,41:1 |
| Badge estilos | 6,84:1 | 8,15:1 |
| Badge aliases | 6,54:1 | 8,64:1 |
| Texto do botão primário | 5,17:1 | 10,38:1 |
| Texto do botão primário no hover | 7,18:1 | 7,83:1 |
| Etapa concluída | 7,31:1 | 8,41:1 |

Essas medições cobrem os pares definidos pelo plugin; não substituem a verificação das cores computadas, de todos os controles e da mudança de tema na janela real do Figma. O achado de desempenho continua pendente.

## Atualização — Impeccable optimize

Aplicada a correção do achado **4**. Listas de estilos usam páginas de 50 cartões; prévias de criação e do guia são montadas ao abrir e exibem 100 linhas por página. A busca agrupa alterações por 180 ms e usa a consulta mais recente. A navegação de páginas preserva edições, inclusão e foco.

Medição dos handlers reais com DOM simulado e 5.000 itens:

| Trabalho de DOM | Antes | Depois |
|---|---:|---:|
| Cartões na lista de estilos | 5.000 | 50 |
| Linhas na prévia de criação fechada | 5.000 | 0 |
| Linhas na prévia de criação aberta | 5.000 | Até 100 |

A redução é do número de elementos construídos, não uma medição de INP, FPS ou tempo de resposta no Figma. Testes cobrem paginação, preservação de edições/seleção, foco e busca rápida; a apresentação e o desempenho em navegador real continuam sem verificação. Esta atualização não atribui uma nova nota de auditoria.
