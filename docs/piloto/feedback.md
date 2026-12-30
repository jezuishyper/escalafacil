# Feedback do piloto

## Como o gerente relata um problema

**Onde:** no grupo de WhatsApp "EscalaFácil Piloto" (você e os gerentes e supervisores das lojas no piloto). Sem WhatsApp, pelo e-mail de suporte: **suporteescalafacil5x2@gmail.com**. Se for urgente, ligue também.

**O que mandar** (copie e preencha):

```
Loja:
O que eu estava fazendo:
O que aconteceu:
Quando (dia e hora):
Print da tela: (anexe)
Atrapalha publicar a escala? sim / não
```

**Não mande:** CPF, telefone nem dados pessoais de funcionários no grupo. O print da escala pode ir (ela já vai para a equipe).

## Como cada relato é tratado

| Tipo | Exemplo | Resposta | Solução |
|---|---|---|---|
| **Grave** | Não consegue publicar; escala publicada errada; dados sumiram; sistema fora do ar | Na hora | No mesmo dia, ou a loja volta para a escala antiga naquela semana |
| **Atrapalha** | Tela confusa, demora, precisa de um caminho longo | No mesmo dia | Em até 1 semana |
| **Sugestão** | "Seria bom se..." | Na conversa da segunda | Vai para a lista e é decidida com o dono da rede |
| **Dúvida de lei** | "Por que o sistema não deixa a pessoa trabalhar 7 dias?" | O Escaleto explica na tela; se não ficar claro, você explica | Se parecer erro de regra, vai para o advogado |

Guarde cada relato numa lista simples (planilha ou caderno): data, loja, tipo, o que foi, situação (aberto ou resolvido) e data da solução.

## O que você acompanha toda semana

**Quando:** segunda de manhã, sobre a semana que começou no domingo.

**1. Rode o acompanhamento** (só lê o banco, não muda nada):

```
npm run acompanhamento -w scripts -- --destino prod --org <empresa> --semana <domingo>
```

Ele mostra, por loja e no total:

| O quê | Como ler |
|---|---|
| **Escalas publicadas** | Quantas lojas publicaram e em que versão |
| **No prazo** | Publicada antes do domingo em que a semana começa |
| **Bloqueios por lei** | Problemas que impedem publicar. Numa loja que não publicou, mostram o que falta corrigir |
| **Reaberturas** | Quantas vezes a semana foi reaberta depois de publicada. Muitas reaberturas indicam escala mal conferida ou mudança de última hora |
| **Tempo para montar** | Da criação do rascunho até a primeira publicação. É uma medida aproximada: inclui as pausas do gerente |
| **Envios pelo WhatsApp** | Quantas vezes a escala foi enviada pelo app |
| **Coberturas** | Pessoas de outra loja na semana (só na equipe compartilhada) |

**2. Erros do servidor:** abra o Error Reporting (o link aparece no fim do acompanhamento). Cada erro novo vira um relato "grave" ou "atrapalha". Com os alertas ligados, você também recebe um e-mail na hora (ver [checklist-producao.md](checklist-producao.md)).

**3. Custo:** veja o faturamento do projeto no console do Google Cloud. O alerta de custo avisa em 50%, 90% e 100% do orçamento do mês.

**4. Conversa de 15 minutos** com os gerentes das lojas no piloto: o que funcionou, o que atrapalhou e o que eles fizeram fora do sistema.

**5. Anote numa linha por semana:**

```
Semana | Lojas no piloto | Publicadas no prazo | Bloqueios | Reaberturas | Tempo médio | Relatos graves abertos | Decisão (seguir / avançar / voltar)
```

Com essa linha, você decide a cada 2 semanas se avança de fase (ver [plano-piloto.md](plano-piloto.md)).
