// CPF: o validador único do sistema. A tela Equipe, a importação e as sementes usam este arquivo;
// as regras do banco (firestore.rules, função cpfValido) repetem a mesma conta, porque não importam
// código. No banco o CPF fica só com os 11 números. CPF é opcional: vazio não é conferido.

/** Mensagem única para CPF recusado, igual na tela, na importação e no servidor. */
export const MENSAGEM_CPF_INVALIDO = 'CPF inválido: confira os números.';

/** Tira pontos, traço, barras e espaços: sobram só os números. */
export const normalizarCpf = (texto: string): string => texto.replace(/\D/g, '');

/** Os 2 dígitos verificadores de um CPF, a partir dos 9 primeiros números. */
export function digitosVerificadoresCpf(base: string): string {
  const digito = (numeros: string) => {
    let soma = 0;
    for (let i = 0; i < numeros.length; i++) soma += Number(numeros[i]) * (numeros.length + 1 - i);
    return String(((soma * 10) % 11) % 10); // resto 10 vira 0
  };
  const d1 = digito(base);
  return d1 + digito(base + d1);
}

/**
 * CPF válido: exatamente 11 números (sem pontos nem traço; normalize antes), não todos iguais
 * (000.000.000-00 a 999.999.999-99 passam na conta, mas não são CPF) e dígitos verificadores certos.
 */
export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  return cpf.slice(9) === digitosVerificadoresCpf(cpf.slice(0, 9));
}
