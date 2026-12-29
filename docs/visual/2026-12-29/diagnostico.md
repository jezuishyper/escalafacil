# Diagnóstico do EscalaFácil depois do ajuste visual

29/12/2026 · branch `visual-paineis` · conferido no emulador, com os dados de exemplo (7 lojas). Nada foi publicado.

**Quem usa:** gerente e supervisor de supermercado, todo dia, muitas vezes no celular e com pressa. **O que querem:** ver o que está errado na semana, corrigir e publicar. O dono quer saber quais lojas precisam dele.

**Conclusão:** a base está boa e os fluxos principais funcionam. O que mais pesa agora é comportamento, não visual: o sistema não mostra que está trabalhando enquanto espera o servidor e repete avisos que não ajudam.

Gravidade: 3 = atrapalha de verdade, 2 = incomoda, 1 = acabamento. Esforço: P = pequeno, M = médio, G = grande.

## Fazer primeiro

### 1. "Aprovar" cobertura não mostra que está trabalhando (gravidade 3, esforço P)
- **O que acontece:** com o servidor demorando 4 segundos (simulado), depois de confirmar não aparece aviso e o botão continua ativo. Um segundo clique fez uma segunda chamada ao servidor.
- **Princípio:** visibilidade do que o sistema está fazendo; resposta em menos de 0,4 s.
- **Para quem usa:** parece que não funcionou, e a pessoa clica de novo ou desiste.
- **Recomendação:** ao confirmar, trocar o botão por "Aprovando..." e travar a linha até a resposta. Conferir o mesmo em Recusar, Cancelar, Férias, Renomear e Desligar, que usam a mesma janela.

### 2. O aviso "perto do limite da semana" aparece para quase todo mundo (gravidade 3, esforço P)
- **O que acontece:** numa semana normal e sem erro, o Escaleto disse "21 pessoas estão perto do limite da semana", numa loja com 22. Quem faz 5 dias de 8h24 fecha exatamente 42h, então o aviso sai sempre.
- **Princípio:** só avisar o que pede ação; aviso repetido deixa de ser lido.
- **Para quem usa:** a pessoa aprende a ignorar o Escaleto, inclusive quando ele tem razão.
- **Recomendação:** não avisar quem está na jornada normal; avisar só quem tem hora fora do padrão ou horas em outra loja. Precisa de decisão do Jezuis, porque muda um aviso ligado à lei.

### 3. O Escaleto manda fazer o que a pessoa não pode (gravidade 3, esforço P)
- **O que acontece:** o papel de consulta lê "Você muda isso em Loja", mas não tem a tela Loja. O gerente de turno lê "Confira os avisos e publique", mas não publica.
- **Princípio:** falar a língua e a realidade de quem lê.
- **Para quem usa:** procura um botão que não existe.
- **Recomendação:** texto por papel: "Quem muda isso é o dono, em Loja" e "Quando terminar, marque o turno como pronto".

### 4. O mesmo erro é repetido pessoa por pessoa (gravidade 2, esforço M)
- **O que acontece:** a faixa de cima e o primeiro cartão dizem a mesma frase, e cada pessoa com o mesmo erro ganha um cartão igual e um botão próprio. Uma loja do exemplo tem 41 problemas.
- **Princípio:** tirar trabalho repetido; agrupar o que é igual.
- **Para quem usa:** corrige um por um e não enxerga que é um problema só.
- **Recomendação:** um cartão por tipo ("3 pessoas ficariam com 3 folgas"), com os nomes dentro, e "Corrigir todas" com a prévia do antes e depois.

### 5. O teclado sai da janela de confirmação (gravidade 2, esforço P)
- **O que acontece:** com a janela aberta, a tecla Tab foi para a página de trás nas 6 tentativas. Esc fecha e o foco volta ao botão, como deve ser.
- **Princípio:** acessibilidade (WCAG 2.4.3, ordem do foco).
- **Para quem usa:** quem navega por teclado ou leitor de tela se perde e pode acionar algo atrás da janela.
- **Recomendação:** prender o foco na janela enquanto ela estiver aberta.

## Fazer depois

| # | O que melhorar | Por quê | Recomendação | Grav. | Esf. |
|---|---|---|---|---|---|
| 6 | A tela Loja é longa: cerca de 6.300 px no celular | Difícil achar "Setores" ou "Feriados" | Atalhos no topo: Horário, Turnos, Setores, Datas, Feriados | 2 | P |
| 7 | Coberturas são aprovadas uma por uma, cada uma com janela | Com 10 pedidos são 20 toques | Marcar várias e aprovar juntas, com o resultado de cada uma | 2 | M |
| 8 | No Painel, um pedido entre duas lojas aparece nos dois cartões | 6 pedidos parecem 12 | Dizer "a receber" e "a ceder", ou mostrar só na loja que precisa | 2 | P |
| 9 | Escala no celular: o topo ocupa mais de meia tela antes do primeiro nome | A pessoa abre para ver quem trabalha hoje | Título curto ("28/12 a 3/1") e faixa de uma linha que abre ao tocar | 2 | M |
| 10 | Pessoas e acessos (Empresa) sem busca nem filtro | Já são 15 pessoas no exemplo | Busca e agrupamento por loja | 2 | P |
| 11 | O aplicativo baixa 981 kB de código de uma vez (300 kB comprimido) | Pesa na primeira abertura em 4G | Carregar o admin e as telas menos usadas só quando abrir | 2 | M |
| 12 | Várias abas do mesmo login abrem devagar: 1 aba em 1,6 s, 7 abas em cerca de 10 s | Medido no emulador; pode ser só do ambiente | Testar no dev antes de mexer | testar | P |
| 13 | Feriado de nome comprido quebra mal na coluna estreita ("Confrate / rnização") | Leitura ruim | Nome curto nos feriados ("Ano-Novo") | 1 | P |
| 14 | 25 nomes de estilo no `estilo.css` sem uso aparente | Dificulta manter | Conferir um por um e remover | 1 | P |

## O que funciona bem
- Um caminho claro: a faixa diz o problema e o botão ao lado resolve, com antes e depois.
- Semana vazia, busca sem resultado, senha errada e carregamento têm tela própria.
- Cada papel vê só o que pode usar no menu.
- Contraste e nomes dos campos sem falha grave na auditoria automática, em 13 telas, no computador e no celular.

## O que esta análise não cobre
- Nenhum gerente de verdade foi observado usando o sistema. Os itens 4, 6 e 9 são os que mais ganham com isso.
- Safari, iPhone real, leitor de tela real e internet lenta de verdade.
- Dev e produção: tudo foi feito no emulador.
