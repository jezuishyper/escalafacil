// Erros do Firebase em português simples, para mostrar na tela.
const MENSAGENS: Record<string, string> = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'Esse e-mail não parece certo.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/expired-action-code': 'Este link expirou. Peça um novo em "Esqueci a senha".',
  'auth/invalid-action-code': 'Este link já foi usado ou não vale mais. Peça um novo em "Esqueci a senha".',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/invalid-verification-code': 'Código errado ou vencido. Confira o aplicativo e digite o código que aparece agora.',
  'auth/missing-code': 'Digite o código de 6 números do aplicativo.',
  'auth/requires-recent-login': 'Por segurança, saia e entre de novo antes de ativar a verificação em duas etapas.',
  'auth/sem-segunda-etapa': 'Entre de novo com a senha.',
  'auth/operation-not-allowed': 'A verificação em duas etapas ainda não está ligada neste projeto.',
  'auth/unsupported-first-factor': 'Esta conta não pode usar a verificação em duas etapas.',
  'permission-denied': 'Você não tem permissão para isso.',
  'unavailable': 'Sem conexão agora. Suas mudanças sobem quando a internet voltar.',
  'functions/unavailable': 'O servidor não respondeu. Tente de novo em instantes.',
  'functions/internal': 'Algo deu errado no servidor. Tente de novo.',
  'functions/unauthenticated': 'Entre na sua conta para continuar.',
};

/** Mensagem para a pessoa. Erros das nossas funções já vêm em português. */
export function mensagemDeErro(e: unknown): string {
  const x = e as { code?: string; message?: string };
  const codigo = x.code ?? '';
  if (codigo.startsWith('functions/') && !['functions/internal', 'functions/unavailable', 'functions/unauthenticated'].includes(codigo) && x.message) {
    // O SDK acrescenta o código HTTP no fim da mensagem ("... [400]"): não interessa a quem usa.
    return x.message.replace(/\s*\[\d{3}\]$/, '');
  }
  return MENSAGENS[codigo] ?? MENSAGENS[codigo.replace(/^firestore\//, '')] ?? 'Algo deu errado. Tente de novo.';
}

/** Detalhes que as funções mandam junto com o erro (ex.: problemas que impedem publicar). */
export function detalhesDoErro<T>(e: unknown): T | undefined {
  return (e as { details?: T }).details;
}
