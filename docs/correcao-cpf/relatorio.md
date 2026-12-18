# Correção: CPF conferido em todo lugar que grava

Branch `correcao-cpf-servidor`, 18/12/2026. Sem tag e sem deploy: as regras novas só valem no banco depois de publicadas.

## 1. Mapa de quem grava ou altera CPF (antes de mexer)

| Caminho | Arquivo | Como grava | Conferia os dígitos? |
|---|---|---|---|
| Tela Equipe (cadastrar e editar pessoa) | `apps/web/src/telas/equipe.ts` → `salvarColaborador` em `apps/web/src/dados/equipe.ts` | **Direto no banco pelo app** (lote: cadastro + `documentos/{colab}`). CPF vazio = sem o campo (apaga o documento se não houver celular) | Sim, na tela (cópia própria do validador) |
| Importação de planilha (CSV e XLSX) | `apps/web/src/equipe/importacao.ts` → `importarColaboradores` em `apps/web/src/dados/equipe.ts` | **Direto no banco pelo app** (lotes, `documentos` com `merge`). CPF vazio = não mexe no CPF guardado | Sim, na prévia (mesma cópia) |
| Regras do banco (`documentos/{colab}`) | `firestore.rules` | Confere o que o app grava | **Não**: só o formato de 11 números |
| Escaleto | `apps/web/src/escaleto/` | Não grava CPF | — |
| Functions (todas, inclusive convites e membros) | `functions/src/` | **Nenhuma** lê ou grava a caixa Documentos ou CPF | — |
| Semente do piloto (emulador e escalafacil-dev) | `scripts/sementes/piloto/carregar.ts` | **SDK de administrador**: passa por cima das regras | Não: gravava CPF com dígito errado de propósito |
| Outros scripts (`admin`, `admin-recuperar`, `sementes/admin-exemplos`, `acompanhamento`, `producao/`) | `scripts/` | Não gravam CPF | — |

## 2. Validador único
- `packages/motor/src/cpf.ts`: `cpfValido` (11 números, não todos iguais, dígitos verificadores certos), `normalizarCpf` (tira pontos, traço e espaços), `digitosVerificadoresCpf` e `MENSAGEM_CPF_INVALIDO` ("CPF inválido: confira os números.").
- A importação e a tela Equipe importam de `@escalafacil/motor`. A cópia antiga de `importacao.ts` foi apagada, e a conta própria da semente também.
- Um teste (`apps/web/src/equipe/cpf-unico.test.ts`) procura em `apps/web/src`, `functions/src`, `scripts` e no motor e falha se aparecer outro validador.

## 3. Functions
Nenhuma function grava CPF, então não havia caminho para mudar. `functions/testes/cpf.test.ts` falha se alguma passar a gravar na caixa Documentos ou mexer em `cpf` sem importar o `cpfValido` do motor.

## 4. Regras do banco
A linguagem das regras deixa ler um dígito por posição (`c[0]`), converter (`int()`) e fazer a conta (`%`). Testado no emulador antes de mudar. Por isso o caminho de gravação ficou o mesmo (o app grava direto) e as regras conferem:
- só os 11 números (`^[0-9]{11}$`): com pontos, espaço, letra, número em vez de texto ou vazio (`''`) é recusado;
- as 10 sequências repetidas, uma por uma (`0{11}|1{11}|...|9{11}`), porque o RE2 não tem `\1`;
- os dois dígitos verificadores (função `digitosDoCpfBatem`, a mesma conta do motor).

## 5. CPF continua opcional
Já era assim e ficou: vazio na tela e na planilha passa e o app não grava o campo. Nas regras, documento sem `cpf` passa (só com o celular). Preenchido, tem de ser válido. No banco o CPF fica só com os 11 números.

## 6. Sementes e testes
- Semente do piloto: **sem CPF** (o campo é opcional). Assim nenhum número inventado pode coincidir com o CPF de alguém. Os documentos ficam só com o celular; quem não tem celular fica sem documento.
- Testes de functions e regras que gravam CPF: CPF válido calculado na hora (`100200300` + dígitos do motor). `12345678900` ficou só nos casos que testam a recusa.

## 7. Dados já gravados (só leitura, 18/12/2026)

| Projeto | Documentos | Com CPF | CPF inválido |
|---|---|---|---|
| escalafacil-dev | 300 (empresa `piloto`, 7 lojas) | 300 | **300**, todos por dígito verificador errado (a semente antiga gravava assim de propósito) |
| escalafacil-prod | 0 | 0 | 0 |

Nada foi alterado. **Atenção para quando as regras forem publicadas no dev:** essas 300 pessoas vão precisar ter o CPF corrigido ou apagado na tela Equipe para salvar de novo, e uma importação que atualize o celular delas será recusada (o `merge` mantém o CPF antigo, que as regras conferem). Rodar de novo a semente do piloto no dev (`semente:piloto:dev`) troca tudo por pessoas sem CPF.

## 8. Testes novos
| Onde | O quê |
|---|---|
| `packages/motor/testes/cpf.test.ts` (6) | aceita válido (também começando com zero); a conta bate com a regra da Receita feita de outro jeito em 500 casos; recusa cada dígito errado; recusa as 10 sequências; recusa tamanho errado, letras, pontos e vazio; `normalizarCpf` e a mensagem |
| `functions/testes/cpf.test.ts` (2) | nenhuma function grava CPF sem o validador; o validador recusa inválido, aceita válido e deixa vazio de fora |
| `tests/regras/regras.test.ts`, bloco 11b (6) | aceita válido e documento sem CPF; recusa cada dígito errado, as 10 sequências, pontos e traço, espaço, letra, tamanho errado, vazio e número; atualizar também confere; **300 CPFs sorteados: as regras dizem o mesmo que o motor** |
| `apps/web/src/equipe/cpf-unico.test.ts` (3) | importação e tela Equipe importam do motor; a importação não tem mais cópia; não existe outro validador no código |

## Bateria completa
Typecheck e lint sem erro. **412 testes, todos passaram**: motor 139, functions 121, web 69, scripts 17, regras 66.
