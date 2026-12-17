// Horas em outras lojas (modo compartilhada) no formato do motor. O app só recebe os totais
// por dia: a jornada vai sem horário nem loja, e o motor conta horas, dias seguidos e domingo.
import type { HorasExternas } from '@escalafacil/motor';
import type { HorasEmOutrasLojas } from '@escalafacil/tipos';

export function paraHorasExternas(h: HorasEmOutrasLojas): HorasExternas {
  const externas: HorasExternas = {};
  for (const pessoas of Object.values(h)) {
    for (const [colab, { dias }] of Object.entries(pessoas)) {
      (externas[colab] ??= []).push(...dias.map(d => ({ data: d.data, minutos: d.minutos, inicio: '', fim: '', pausaMin: 0, lojaId: '' })));
    }
  }
  return externas;
}
