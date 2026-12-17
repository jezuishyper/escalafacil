// Ambiente das funções: projeto atual e se roda no emulador.
export function projetoAtual(): string {
  try {
    const config = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}') as { projectId?: string };
    if (config.projectId) return config.projectId;
  } catch { /* sem FIREBASE_CONFIG */ }
  return process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? '';
}

export const noEmulador = (): boolean => process.env.FUNCTIONS_EMULATOR === 'true';
