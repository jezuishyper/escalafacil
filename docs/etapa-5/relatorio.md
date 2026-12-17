# Etapa 5: PDF da escala e envio por WhatsApp

Branch `etapa-5`, publicada só no **escalafacil-dev** (https://escalafacil-dev-44012.web.app). O prod não foi tocado.

## O que entrou, item por item

| # | Pedido | Como ficou | Commit |
|---|---|---|---|
| 1 | Gerado no servidor, da semana publicada e congelada | A publicação guarda a "folha" (nomes, ausências, quem vem cobrir, regra e quem publicou) junto com as linhas e o retrato da configuração. O PDF sai só disso, nunca do rascunho nem da configuração de hoje. Um gatilho gera o PDF ao publicar; se ele atrasar, o link gera na hora. | aec23ce, 377d5d8, ecb88c1 |
| 2 | PDF da loja | Nome da loja, semana, regra vigente (42h/8h24 ou 40h/8h), grade por setor e dia com turnos, folgas, férias, ausências, "outra loja" e quem vem cobrir, total de horas por pessoa, data e hora da publicação, quem publicou e versão. | aec23ce |
| 3 | PDF individual | A semana de uma pessoa, em quadros grandes, com o total e as linhas de assinatura. | aec23ce |
| 4 | A4 deitado, preto e branco, celular, sem CPF/telefone | A4 paisagem; cores claras com texto escrito ("Folga", "Férias", "Ausente"), legível sem cor; teste confere que CPF e telefone não entram nem quando estão no cadastro. | aec23ce |
| 5 | Republicar = versão nova; a anterior marcada | Cada versão tem a sua pasta (`pdf/{semana}/v{versão}/`). Ao publicar a v2, o PDF da v1 é refeito com a faixa "SUBSTITUÍDA pela versão 2. Não use esta escala" e a marca d'água. | 377d5d8 |
| 6 | Loja suspensa ou cancelada não gera | Status `bloqueado` com o motivo; o link responde que não há PDF. | 377d5d8 |
| 7 | Pasta da loja, isolamento, link assinado | Storage fechado para todos (nem o dono lê direto). Download só por `/pdf/<token>`, assinado com HMAC-SHA256 pela chave `CHAVE_LINKS_PDF` do Secret Manager. **Prazo proposto: 15 minutos** para abrir ou compartilhar pelo app e **24 horas** para o link que vai na mensagem do WhatsApp Web (o funcionário abre no mesmo dia ou no seguinte). | bb45539 |
| 8 | Testes pedidos | Gerente da loja A não baixa PDF da loja B (nem trocando a loja dentro do link); link vencido não abre (15 min e 24 h); semana em rascunho não tem PDF nem link. | 0a46a68 |
| 9 | Celular: compartilhar com o arquivo | "Enviar pelo WhatsApp" busca o PDF e mostra a janela com a mensagem; o toque em "Compartilhar" abre a lista do aparelho com o arquivo PDF (o WhatsApp aparece nela). | b67cd22 |
| 10 | Computador: WhatsApp Web | Abre `web.whatsapp.com/send` com a mensagem pronta e o link de 24 h. Abre direto na conversa da pessoa só se ela autorizou e quem envia é dono ou gerente. | b67cd22 |
| 11 | Registrar cada envio | Caixa nova `lojas/{loja}/envios`: quem, quando, tipo (loja, individual, cobertura), canal, semana, versão. Só o servidor grava (função `registrarEnvio`, com auditoria). A tela diz: "O app registra que o envio foi feito pelo app: quem enviou, quando e qual versão. Ele não sabe se a mensagem chegou nem se foi lida." | c7c9b20, b67cd22 |
| 12 | Telefone opcional, só dono e gerente | O celular saiu do cadastro (que supervisor e leitura leem) e foi para Documentos, junto do CPF. Regras do banco testadas no emulador. | 0916eb8 |
| 13 | Envio atrás de uma interface | `apps/web/src/envio/enviador.ts`: as telas só chamam `Enviador.enviar()`. Para a API oficial do WhatsApp, basta escrever outro Enviador e trocar uma linha em `envio/fluxo.ts`. | 134b425 |
| 14 | Avisos de cobertura com o botão | Em Coberturas, cada pedido, aprovação, recusa e cancelamento tem "Enviar … pelo WhatsApp"; na Escala, os avisos de cancelamento também. Mesmo envio e mesmo registro (tipo `cobertura`). | c29a9d0, c8c209e |
| 15 | PDF de exemplo de cada tipo | Gerados com a semente do piloto, nesta pasta. | e10df3f |

## PDFs de exemplo (semente do piloto)

- [exemplo-loja.pdf](exemplo-loja.pdf): Supermercado Centro, semana de 14/12/2026, versão 1 (5 páginas, 62 pessoas)
- [exemplo-individual.pdf](exemplo-individual.pdf): Adriana Almeida Cabral, mesma semana
- [exemplo-loja-substituida.pdf](exemplo-loja-substituida.pdf): Supermercado Matriz, versão 1, substituída pela versão 2

## Prints

| | |
|---|---|
| Semana publicada no computador, com o PDF da versão | ![](prints/01-computador-semana-publicada-pdf.png) |
| Computador: janela antes de abrir o WhatsApp Web | ![](prints/02-computador-enviar-whatsapp-web.png) |
| Celular: painel da pessoa com o PDF individual | ![](prints/03-celular-pessoa-pdf-individual.png) |
| Celular: janela antes do compartilhamento do aparelho | ![](prints/04-celular-compartilhar-pdf.png) |
| PDF da loja | ![](prints/05-pdf-loja.png) |
| PDF individual | ![](prints/06-pdf-individual.png) |
| PDF substituído | ![](prints/07-pdf-substituida.png) |
| Celular: Coberturas com o botão de enviar o aviso | ![](prints/08-celular-coberturas-enviar-aviso.png) |
| No dev: link da mensagem aberto por quem não tem login | ![](prints/09-dev-link-aberto-pelo-funcionario.png) |

## Testes

Bateria completa antes de publicar: typecheck e lint limpos, **342 testes passando**.
Motor 133 · Functions 86 (emuladores de Auth, Firestore e Storage) · App 55 · Regras do banco 55 · Sementes 13.

Conferido à mão no emulador e depois no dev:
- computador: abre o WhatsApp Web com a mensagem e o link, registra o envio, e o link entrega o PDF;
- celular simulado: compartilha o arquivo PDF com o nome certo, registra o envio, e o aviso de cobertura sai pelo compartilhamento;
- dev: o link aberto numa janela sem login mostra o PDF.

## Antes de ir para o prod (não feito, como pedido)

1. Criar o segredo `CHAVE_LINKS_PDF` no prod (no dev já foi criado, com valor sorteado, sem passar pela tela nem pelo git).
2. **Migrar o celular:** cadastros que já têm `telefone` em `colaboradores` precisam passar para `documentos`, porque as regras novas recusam o campo no cadastro. No prod ainda não há clientes, mas conferir antes.
3. Publicações antigas sem "folha" não geram PDF ("reabra e publique de novo").

## Limites que vale saber

- O app sabe que **abriu** o compartilhamento ou o WhatsApp Web, não que a mensagem foi enviada ou chegou. O registro diz só isso, e a tela avisa.
- Quem desiste na lista de compartilhar do celular não gera registro. No computador, o registro é feito ao abrir o WhatsApp Web.
- No celular, o compartilhamento manda o arquivo, e a pessoa escolhe a conversa. O app não abre a conversa sozinho.
