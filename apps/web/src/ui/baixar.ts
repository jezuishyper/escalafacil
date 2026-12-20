// Baixar um arquivo gerado no aparelho (planilha modelo, por exemplo).

/** "Loja Ensaio B" → "loja-ensaio-b": sem acento, espaço nem símbolo. */
export const nomeDeArquivo = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'arquivo';

export function baixarArquivo(dados: Uint8Array | string, nome: string, tipo: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([dados as BlobPart], { type: tipo }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
