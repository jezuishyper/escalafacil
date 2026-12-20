// Grava docs/piloto/modelo-importacao.xlsx: a planilha modelo em branco (abas Loja, Equipe e Como preencher),
// com as listas da aba Equipe. Na tela Equipe, "Baixar modelo" gera a mesma planilha já com a loja.
// Uso: npm run modelo:importacao -w apps/web
import * as XLSX from 'xlsx';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { arquivoDoModelo, planilhaModelo } from '../src/equipe/modelo-planilha.ts';

const destino = fileURLToPath(new URL('../../../docs/piloto/modelo-importacao.xlsx', import.meta.url));
writeFileSync(destino, arquivoDoModelo(XLSX, planilhaModelo(XLSX)));
console.warn(`Modelo gravado em ${destino}`);
