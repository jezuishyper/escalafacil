# Teste do PR #7 no escalafacil-dev (18/12/2026)

Publicado da `main` em `b58695f` (`etapa-7-34-gb58695f`). Login: `gerente.caruaru-centro@piloto.test`, loja Supermercado Centro (Caruaru).

| Print | O que mostra |
|---|---|
| `01-adicionar-formulario.jpg` | Pessoa de teste "TESTE Pessoa Temporaria" no formulário |
| `02-adicionada.jpg` | "entrou na equipe" (62 → 63 ativas) |
| `03-editar.jpg`, `04-editada.jpg` | Função trocada para "Fiscal de caixa": "Cadastro atualizado." |
| `05-desligar-confirmar.jpg`, `06-desligada.jpg` | Desligar: 63 → 62 ativas, "Mostrar desligados (1)" |
| `07-antiga-editar.jpg`, `08-antiga-salva.jpg` | Adriana Almeida Cabral (uma das 300 da semente), salva sem mudar nada: "Cadastro atualizado." |

A primeira tentativa de editar ainda deu "Você não tem permissão para isso.": a aba estava aberta antes da publicação e rodava o código antigo (`index-CgBGPtfp.js`; o novo é `index-04CjB6ja.js`). Depois de recarregar a página, tudo passou. Quem estiver com o app aberto precisa recarregar.

No fim, a pessoa de teste foi apagada pelo servidor (firebase-admin, só esse documento; não tinha CPF, celular, escala nem férias). No banco, Adriana continua com os mesmos 8 campos, sem `id`.
