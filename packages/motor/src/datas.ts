// Utilitários de data do motor. Sempre em texto ISO (AAAA-MM-DD) e em UTC,
// para que o resultado não dependa do fuso de quem roda o código.

const FORMATO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Converte "AAAA-MM-DD" em Date (meia-noite UTC). Recusa datas inválidas. */
function lerDataIso(iso: string): Date {
  const partes = FORMATO_ISO.exec(iso);
  if (!partes) throw new Error(`Data inválida: "${iso}". Use o formato AAAA-MM-DD.`);
  const [, ano, mes, dia] = partes.map(Number) as [number, number, number, number];
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) {
    throw new Error(`Data inválida: "${iso}".`);
  }
  return data;
}

function escreverDataIso(data: Date): string {
  return data.toISOString().slice(0, 10);
}

/**
 * Devolve a segunda-feira da semana da data informada (chave de `semanas/{semana}`).
 * A semana vai de segunda a domingo.
 */
export function segundaDaSemana(iso: string): string {
  const data = lerDataIso(iso);
  const diaDaSemana = data.getUTCDay(); // 0 = domingo
  const voltar = diaDaSemana === 0 ? 6 : diaDaSemana - 1;
  data.setUTCDate(data.getUTCDate() - voltar);
  return escreverDataIso(data);
}
