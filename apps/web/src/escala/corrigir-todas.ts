// "Corrigir todas": a sugestão do motor para cada pessoa, uma depois da outra, cada uma já contando com a mudança
// das anteriores (senão duas pessoas poderiam trocar a folga para o mesmo dia e deixar o setor sem gente).
// Nada é gravado aqui: a tela mostra o antes e o depois e só grava com a confirmação.
import { faltasDaSemana, sugerirCorrecao, validarSemana, type Correcao, type EntradaMotor, type Problema } from '@escalafacil/motor';

export type CorrecaoDaPessoa = { colab: string; correcao: Correcao };
export type CorrecaoDeTodas = {
  feitas: CorrecaoDaPessoa[];
  /** Sem semana melhor sem mexer no que foi marcado à mão, ou que o banco não deixaria gravar. */
  semJeito: string[];
  /** O que ainda impede publicar para essas pessoas, conferido pelo motor com tudo corrigido. */
  sobra: Problema[];
  /** Gente que falta nos setores (somando os dias), antes e depois. */
  faltas: { antes: number; depois: number };
};

const quantaFalta = (e: EntradaMotor) => faltasDaSemana(e).reduce((n, f) => n + f.falta, 0);

/** `aceita`: o banco deixa gravar (o gerente de turno não mexe em turno dos outros). `respirar`: devolve a vez à tela entre uma pessoa e outra. */
export async function corrigirTodas(entrada: EntradaMotor, ids: string[], aceita: (x: CorrecaoDaPessoa) => boolean = () => true, respirar: () => Promise<void> = () => Promise.resolve()): Promise<CorrecaoDeTodas> {
  let agora = entrada;
  const feitas: CorrecaoDaPessoa[] = [];
  const semJeito: string[] = [];
  for (const colab of ids) {
    await respirar();
    const x = { colab, correcao: sugerirCorrecao(agora, colab) };
    if (!x.correcao.corrigiu || !aceita(x)) { semJeito.push(colab); continue; }
    feitas.push(x);
    agora = {
      ...agora,
      semana: { ...agora.semana, [colab]: x.correcao.semana },
      ...(x.correcao.semanaSeguinte ? { semanaSeguinte: { ...agora.semanaSeguinte, [colab]: x.correcao.semanaSeguinte } } : {}),
    };
  }
  const deles = new Set(ids);
  return {
    feitas, semJeito,
    sobra: validarSemana(agora).problemas.filter(p => p.gravidade === 'bloqueia' && deles.has(p.colaboradorId)),
    faltas: { antes: quantaFalta(entrada), depois: quantaFalta(agora) },
  };
}
