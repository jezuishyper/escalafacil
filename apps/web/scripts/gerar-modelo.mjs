// Grava docs/piloto/modelo-importacao.xlsx (planilha que cada loja preenche com a equipe).
// Uso: npm run modelo:importacao -w apps/web
import * as XLSX from 'xlsx';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { planilhaModelo } from '../src/equipe/modelo-planilha.ts';

const destino = fileURLToPath(new URL('../../../docs/piloto/modelo-importacao.xlsx', import.meta.url));
writeFileSync(destino, XLSX.write(planilhaModelo(XLSX), { type: 'buffer', bookType: 'xlsx', compression: true }));
console.warn(`Modelo gravado em ${destino}`);
