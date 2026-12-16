// Tela provisória da Etapa 0. As telas do legado entram na Etapa 4.
import './estilo.css';

const raiz = document.querySelector<HTMLDivElement>('#app');
if (raiz) {
  raiz.innerHTML = `
    <main class="provisoria">
      <h1>EscalaFácil 5x2</h1>
      <p>Nova versão em construção.</p>
    </main>
  `;
}
