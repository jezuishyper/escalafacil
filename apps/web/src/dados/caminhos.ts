// Caminhos das caixas no Firestore (ver mapa no CLAUDE.md).
export const C = {
  empresa: (org: string) => `orgs/${org}`,
  membros: (org: string) => `orgs/${org}/members`,
  membro: (org: string, uid: string) => `orgs/${org}/members/${uid}`,
  grupos: (org: string) => `orgs/${org}/grupos`,
  coberturas: (org: string) => `orgs/${org}/coberturas`,
  auditoria: (org: string) => `orgs/${org}/auditoria`,
  lojas: (org: string) => `orgs/${org}/lojas`,
  loja: (org: string, loja: string) => `orgs/${org}/lojas/${loja}`,
  config: (org: string, loja: string) => `orgs/${org}/lojas/${loja}/config/atual`,
  colaboradores: (org: string, loja: string) => `orgs/${org}/lojas/${loja}/colaboradores`,
  colaborador: (org: string, loja: string, id: string) => `orgs/${org}/lojas/${loja}/colaboradores/${id}`,
  semana: (org: string, loja: string, s: string) => `orgs/${org}/lojas/${loja}/semanas/${s}`,
  linhas: (org: string, loja: string, s: string) => `orgs/${org}/lojas/${loja}/semanas/${s}/linhas`,
  linha: (org: string, loja: string, s: string, colab: string) => `orgs/${org}/lojas/${loja}/semanas/${s}/linhas/${colab}`,
  publicacoes: (org: string, loja: string) => `orgs/${org}/lojas/${loja}/publicacoes`,
  resumo: (org: string, loja: string, s: string) => `orgs/${org}/lojas/${loja}/resumos/${s}`,
};
