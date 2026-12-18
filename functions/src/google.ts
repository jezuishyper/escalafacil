// Serviços do Google usados pelo painel do admin, com a conta de serviço das funções:
// e-mail de senha do Firebase Auth (Identity Toolkit) e erros das funções (Cloud Monitoring).
import { getApp } from 'firebase-admin/app';
import type { Correio, FonteDeSaude } from './comum.js';

export function projetoAtual(): string {
  try {
    const config = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}') as { projectId?: string };
    if (config.projectId) return config.projectId;
  } catch { /* sem FIREBASE_CONFIG */ }
  return process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? '';
}

export const noEmulador = (): boolean => process.env.FUNCTIONS_EMULATOR === 'true';

async function token(): Promise<string> {
  const credencial = getApp().options.credential;
  if (!credencial) throw new Error('Sem credencial do Google.');
  return (await credencial.getAccessToken()).access_token;
}

/** E-mail de criar ou trocar a senha, mandado pelo próprio Firebase para a caixa da pessoa. */
export function correioDoFirebase(): Correio {
  return {
    async linkDeSenha(email) {
      const projeto = projetoAtual();
      const hostEmulador = process.env.FIREBASE_AUTH_EMULATOR_HOST;
      const base = hostEmulador ? `http://${hostEmulador}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
      const r = await fetch(`${base}/v1/projects/${projeto}/accounts:sendOobCode`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${hostEmulador ? 'owner' : await token()}`, 'x-firebase-locale': 'pt-BR' },
        body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
      });
      if (!r.ok) throw new Error(`O e-mail não saiu (${r.status}).`);
    },
  };
}

/**
 * Erros das funções pelo Cloud Monitoring: soma das entradas de log com gravidade ERROR ou mais
 * de cada serviço do Cloud Run (cada função v2 é um serviço, com o nome em minúsculas).
 * `nomes` devolve o nome da função como está no código (publicarSemana, e não publicarsemana).
 */
export function saudePeloMonitoring(nomes: string[]): FonteDeSaude {
  const porMinusculo = new Map(nomes.map(n => [n.toLowerCase(), n]));
  return {
    async errosPorFuncao(inicio, fim) {
      const segundos = Math.max(60, Math.round((fim.getTime() - inicio.getTime()) / 1000));
      const q = new URLSearchParams({
        filter: 'metric.type="logging.googleapis.com/log_entry_count" AND resource.type="cloud_run_revision" AND metric.label.severity=one_of("ERROR","CRITICAL","ALERT","EMERGENCY")',
        'interval.startTime': inicio.toISOString(),
        'interval.endTime': fim.toISOString(),
        'aggregation.alignmentPeriod': `${segundos}s`,
        'aggregation.perSeriesAligner': 'ALIGN_SUM',
        'aggregation.crossSeriesReducer': 'REDUCE_SUM',
        'aggregation.groupByFields': 'resource.label.service_name',
      });
      const r = await fetch(`https://monitoring.googleapis.com/v3/projects/${projetoAtual()}/timeSeries?${q}`, { headers: { authorization: `Bearer ${await token()}` } });
      if (!r.ok) throw new Error(`Monitoring respondeu ${r.status}.`);
      const corpo = await r.json() as { timeSeries?: { resource: { labels: Record<string, string> }; points: { value: { int64Value?: string } }[] }[] };
      const erros: Record<string, number> = {};
      for (const serie of corpo.timeSeries ?? []) {
        const servico = serie.resource.labels.service_name ?? '';
        const total = serie.points.reduce((t, p) => t + Number(p.value.int64Value ?? 0), 0);
        if (total) erros[porMinusculo.get(servico) ?? servico] = (erros[porMinusculo.get(servico) ?? servico] ?? 0) + total;
      }
      return erros;
    },
  };
}
