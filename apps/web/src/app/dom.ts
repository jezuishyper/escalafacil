// Atualiza a tela a partir do HTML novo sem recriar o que continua igual.
// Antes, cada desenho trocava o `innerHTML` inteiro: todo campo era recriado, e o campo em que a pessoa
// digitava perdia o cursor. Nos campos de hora e de número o navegador não deixa devolver o cursor, então
// a tecla seguinte caía no lugar errado (ex.: "1015" virava "05:00" e "95" virava "59").
// Aqui, o elemento que já existe é aproveitado: muda só o que mudou (atributos, textos, filhos). O campo em
// foco nunca tem o valor reescrito, e nada é movido de lugar (mover um elemento tira o foco dele).

const ELEMENTO = 1;
const chave = (n: Node): string => (n.nodeType === ELEMENTO ? (n as Element).id : '');
const tipoDoCampo = (e: Element): string => (e.getAttribute('type') ?? 'text').toLowerCase();
/** Campos em que a pessoa digita: o valor e o cursor são dela enquanto ela está neles. */
const CAMPOS_DE_DIGITAR = new Set(['text', 'search', 'email', 'tel', 'url', 'password', 'number', 'time', 'date', 'datetime-local', 'month', 'week']);
const deDigitar = (e: Element): boolean => e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && CAMPOS_DE_DIGITAR.has(tipoDoCampo(e)));

function compativel(a: Node, b: Node): boolean {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== ELEMENTO) return true;
  const x = a as Element;
  const y = b as Element;
  return x.tagName === y.tagName && x.id === y.id && (x.tagName !== 'INPUT' || tipoDoCampo(x) === tipoDoCampo(y));
}

const adiante = (de: Node | null, alvo: Node): boolean => {
  for (let c = de; c; c = c.nextSibling) if (c === alvo) return true;
  return false;
};

/** Elemento sem id que corresponde ao novo: o primeiro adiante com a mesma classe; se não houver, o da mesma posição. */
function procurar(ref: ChildNode | null, novo: Node): ChildNode | null {
  if (novo.nodeType !== ELEMENTO) return ref && compativel(ref, novo) ? ref : null;
  const classe = (novo as Element).getAttribute('class');
  let c = ref;
  for (let i = 0; c && i < 40; i++, c = c.nextSibling) {
    if (!chave(c) && compativel(c, novo) && (c as Element).getAttribute('class') === classe) return c;
  }
  // Na mesma posição, mas com outra classe: aproveita, a não ser que o campo em foco esteja dentro.
  if (ref && !chave(ref) && compativel(ref, novo) && !ref.contains(document.activeElement)) return ref;
  return null;
}

function juntarFilhos(velho: Node, novo: Node): void {
  const porId = new Map<string, ChildNode>();
  velho.childNodes.forEach(n => { const k = chave(n); if (k) porId.set(k, n); });
  const mantidos = new Set<Node>();
  let ref: ChildNode | null = velho.firstChild;
  for (const n of Array.from(novo.childNodes)) {
    const k = chave(n);
    const candidato = k ? porId.get(k) : procurar(ref, n);
    // Só aproveita o que está adiante: o que ficou para trás teria de ser movido.
    const alvo = candidato && !mantidos.has(candidato) && compativel(candidato, n) && adiante(ref, candidato) ? candidato : null;
    if (alvo) {
      mantidos.add(alvo);
      ref = alvo.nextSibling;
      atualizarNo(alvo, n);
    } else {
      velho.insertBefore(n, ref);
      mantidos.add(n);
    }
  }
  Array.from(velho.childNodes).forEach(n => { if (!mantidos.has(n)) velho.removeChild(n); });
}

function atualizarNo(alvo: Node, novo: Node): void {
  if (alvo.nodeType !== ELEMENTO) {
    if (alvo.nodeValue !== novo.nodeValue) alvo.nodeValue = novo.nodeValue;
    return;
  }
  const a = alvo as Element;
  const b = novo as Element;
  const emUso = a === document.activeElement && deDigitar(a);
  for (const at of Array.from(a.attributes)) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of Array.from(b.attributes)) {
    if (emUso && at.name === 'value') continue;
    if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  }
  if (a.tagName === 'TEXTAREA') {
    if (!emUso && (a as HTMLTextAreaElement).value !== (b.textContent ?? '')) (a as HTMLTextAreaElement).value = b.textContent ?? '';
    return;
  }
  juntarFilhos(a, b);
  if (a.tagName === 'INPUT') {
    const campo = a as HTMLInputElement;
    const tipo = tipoDoCampo(a);
    if (tipo === 'checkbox' || tipo === 'radio') campo.checked = b.hasAttribute('checked');
    else if (tipo !== 'file' && !emUso) {
      const v = b.getAttribute('value') ?? '';
      if (campo.value !== v) campo.value = v;
    }
  } else if (a.tagName === 'SELECT') {
    const lista = a as HTMLSelectElement;
    const marcada = Array.from(lista.options).findIndex(o => o.hasAttribute('selected'));
    const indice = marcada >= 0 ? marcada : lista.options.length && !lista.multiple ? 0 : -1;
    if (lista.selectedIndex !== indice) lista.selectedIndex = indice;
  }
}

/** Põe na tela o HTML novo, aproveitando os elementos que já existem (o campo em foco fica intacto). */
export function atualizarTela(raiz: Element, html: string): void {
  const molde = document.createElement('template');
  molde.innerHTML = html;
  juntarFilhos(raiz, molde.content);
}
