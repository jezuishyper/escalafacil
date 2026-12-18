# Etapa 7 — painel do admin da plataforma

Fechada em 17/12/2026, tag `etapa-7` (na main). Tudo testado no emulador. Publicação: só no escalafacil-dev (veja "Publicação" no fim). Nada foi feito no prod.

## O que entrou

### Acesso
- O painel fica em `/admin` (no app: `#/admin`). Só entra quem tem a custom claim `admin: true`.
- **Verificação em duas etapas obrigatória**, por aplicativo autenticador (Google Authenticator, Microsoft Authenticator e outros). Sem ela:
  - as funções do admin recusam com "Entre com a verificação em duas etapas para usar a área do admin.";
  - as regras do banco não deixam o admin gravar regras, feriados nem convenções;
  - o app mostra a tela de ativar (QR code, chave para digitar e o código de 6 números).
- Depois de ativar, o login do admin pede a senha e depois o código do aplicativo.
- O admin **não vê dado de funcionário**. As funções só devolvem números (quantidades, status e valores). Nas regras do banco, o admin não tem acesso a nada dentro de `orgs/`.

### Telas
1. **Visão geral** (print 01 e 08): empresas, lojas e funcionários ativos; empresas por situação (teste, ativa, atrasada, suspensa, cancelada e isenta); receita mensal prevista (ativas e atrasadas) e quanto as empresas em teste somariam.
2. **Empresas** (print 02 e 09): busca por nome, filtro por situação, plano, lojas, valor por mês, data de entrada e último acesso do dono.
3. **Ficha da empresa** (print 03, 04 e 10): valor, lojas com a faixa de funcionários e o preço de cada uma, dono e contato, condições (fim do teste, desconto), uso nas últimas 8 semanas (escalas publicadas, bloqueios por lei e PDFs enviados) e linha do tempo da situação (print 07).
4. **Ações na ficha** (print 05 e 06): suspender, reativar, cancelar, isentar, dar desconto com prazo, estender o teste, trocar o plano e reenviar o convite do dono. Cada uma pede motivo (5 letras ou mais) e confirmação.
5. **Saúde**: erros das funções nas últimas 24 horas e nos últimos 7 dias, por função (lidos do Cloud Monitoring). No emulador aparece "Registros de erro indisponíveis".

### Situação da empresa (caixa nova `assinaturas/{org}`)
- Situações: teste, ativa, atrasada, suspensa, cancelada e isenta.
- A situação vai para `assinatura.status` de cada loja. Atrasada e isenta contam como ativa (a loja funciona). Suspensa usa o bloqueio de leitura que as lojas já tinham. **Nenhuma situação apaga dado.**
- Empresa nova entra em teste por 30 dias (valor em `precos.json`). Loja nova recebe a situação da empresa.
- Empresas antigas, sem o documento, são lidas pela situação das lojas; o documento é criado na primeira ação.
- Toda ação do admin vai para a auditoria da empresa, com o motivo. O dono vê no Histórico como "EscalaFácil" (print 11).
- Ninguém lê essa caixa pelo navegador: só o servidor.

### Tabela de preços
`functions/src/precos.json`. O Jezuis ajusta ali: dias de teste, faixas de funcionários por loja e valor por loja de cada plano (mensal e anual). **Os valores de hoje são exemplos** (mensal: R$ 149, 199, 249 e 299; anual: R$ 119, 159, 199 e 239 por mês). Mudou o arquivo, publica as funções de novo.

### Lugar pronto para o Asaas (Etapa 8)
`functions/src/asaas.ts`: `aplicarEventoDoAsaas` muda a situação pelo evento de pagamento (confirmado → ativa, vencido → atrasada, assinatura inativada → suspensa, apagada → cancelada), pelo mesmo caminho das ações do admin, com origem "asaas" no histórico. Não mexe em empresa isenta nem cancelada. Falta, na Etapa 8: o webhook, o token no Secret Manager e a caixa `webhookEvents`.

### Reenviar convite do dono
- Dono que nunca entrou: o admin recebe o link de criar senha, para mandar.
- Dono que já entrou: o sistema manda o e-mail de trocar senha direto para o dono. O admin não recebe o link.

### Códigos de recuperação das duas etapas (caixa nova `admins/{uid}`)
- Página **Segurança** do painel (prints 12, 13 e 14): o admin gera 10 códigos de uso único. Eles aparecem uma vez só; o banco guarda só o hash. Gerar de novo invalida os antigos. Sem códigos, o painel mostra um aviso.
- **"Perdi o celular"** no login: com e-mail, senha e um código certo, o servidor tira o aplicativo da conta e encerra as sessões. A senha continua sendo pedida. A resposta é a mesma para e-mail desconhecido, conta que não é admin e código errado; 5 erros seguram as tentativas por 1 hora.
- Sem códigos: `npm run admin:recuperar -w scripts` tira as duas etapas de um admin, com motivo no histórico (prod só com `--confirmo-producao`).
- Ninguém lê essa caixa pelo navegador: só o servidor e o script.

## Testes
| O quê | Resultado |
|---|---|
| `functions/testes/admin.test.ts` (preços, Asaas, acesso, cada ação, motivo, visão geral, lista, ficha, uso, empresa antiga, **admin não vê dado de funcionário**, saúde) | 21 de 21 |
| `functions/testes/funcoes.test.ts` (o resto das funções, depois das mudanças em `criarEmpresa` e `criarLoja`) | 56 de 56 |
| `tests/regras` (regras do banco no emulador, com o bloco novo "admin da plataforma") | 59 de 59 |
| Typecheck de functions, apps/web e scripts; eslint | sem erro |

O teste de privacidade cria funcionários com nome, função, CPF, telefone e escala, chama todas as funções do admin e confere que nenhuma resposta traz esses dados (nem ids de funcionário).

As regras provam que o admin, mesmo com as duas etapas, não lê empresa, pessoas, documentos, escalas, publicações nem auditoria, e não grava nas empresas; e que ninguém lê nem grava `assinaturas`.

## Prints
Emulador com a semente do piloto e as empresas de exemplo (`npm run semente:admin -w scripts`). Em `docs/etapa-7/prints/`:

| | |
|---|---|
| ![](prints/01-computador-visao-geral.jpg) | ![](prints/02-computador-empresas.jpg) |
| ![](prints/03-computador-ficha.jpg) | ![](prints/04-computador-ficha-uso-e-acoes.jpg) |
| ![](prints/05-computador-acao-com-motivo.jpg) | ![](prints/06-computador-depois-do-desconto.jpg) |
| ![](prints/07-computador-historico-da-situacao.jpg) | ![](prints/11-celular-historico-do-dono.jpg) |
| ![](prints/08-celular-visao-geral.jpg) | ![](prints/09-celular-empresas.jpg) |
| ![](prints/10-celular-ficha.jpg) | ![](prints/12-computador-aviso-sem-codigos.jpg) |
| ![](prints/13-computador-codigos-gerados.jpg) | ![](prints/14-computador-codigos-guardados.png) |

## Publicação (escalafacil-dev, 17/12/2026)
- Com o ok do Jezuis, o escalafacil-dev passou para o **Firebase Authentication com Identity Platform**, e a verificação em duas etapas por aplicativo (TOTP) foi ligada. Não tem volta. Continua grátis até 50 mil usuários ativos por mês.
- A conta de serviço das funções tem o papel Editor, que já lê o Cloud Monitoring (tela Saúde).
- `bash scripts/producao/deploy.sh dev` rodou typecheck, lint e a bateria completa: **377 testes, todos passaram** (motor 133, functions 108, web 60, scripts 17, regras 59). Depois publicou e conferiu o site (abre, aponta para o dev, CSP, HSTS, link de PDF falso recusado, backups agendados).

### Duas etapas testadas de verdade no dev
Com uma conta de teste temporária (senha sorteada e nunca mostrada, apagada no fim), pela API do Firebase:

| Passo | Resultado |
|---|---|
| Admin entra só com a senha e chama `adminVisaoGeral` | recusado (403): "Entre com a verificação em duas etapas para usar a área do admin." |
| Ativar: o servidor gera a chave e aceita o código do aplicativo | ok |
| Depois de ativar, entrar só com a senha | não entrega a sessão: pede o código |
| Código errado | recusado (INVALID_CODE) |
| Senha + código certo | entra; o token marca a segunda etapa (`totp`) |
| `adminVisaoGeral` | 1 empresa, 7 lojas, 300 ativos, 1 ativa, R$ 1.493,00 por mês |
| `adminEmpresas` | 1 empresa |
| `adminSaude` | disponível; 676 erros em 24 h em `gerarResumoDaLinha` (veja abaixo) |
| Conta de teste apagada | ok |

As telas de ativar e de digitar o código não têm print: no emulador elas não aparecem, porque o emulador não faz TOTP. No dev, a primeira ativação é a do próprio Jezuis: ao abrir `#/admin` com a conta dele, o app mostra a tela de ativar.

### A Saúde já achou um problema (de antes desta etapa)
`gerarResumoDaLinha` estourou a memória (256 MiB) 676 vezes no dev, a última às 04:21 de 17/12/2026, quando a semente do piloto gravou as 300 pessoas de uma vez. Não é da Etapa 7. **Corrigido no mesmo dia**, sem aumentar a memória: veja `docs/etapa-7/memoria-resumo/relatorio.md`.

## Fechamento (17/12/2026)
Bateria completa depois dos códigos de recuperação e da correção da memória: typecheck e lint sem erro e **389 testes, todos passaram** (motor 133, functions 119, web 60, scripts 17, regras 60). Branch juntada na main com a tag `etapa-7` e publicada de novo no escalafacil-dev. Tudo enviado ao GitHub (`jezuishyper/escalafacil`): branches e tags; o README que o GitHub criou entrou na main num commit de junção depois da tag.

## O que falta
- **Prod:** antes de publicar a Etapa 7 lá, ligar no escalafacil-prod o Firebase Authentication com Identity Platform e a verificação em duas etapas por aplicativo (TOTP). Sem isso o admin não consegue entrar no painel. Depois de entrar, gerar e guardar os códigos de recuperação.
- **Preços de verdade** em `functions/src/precos.json`.
- **Etapa 8:** webhook do Asaas usando `aplicarEventoDoAsaas`.
