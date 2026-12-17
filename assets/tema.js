/* Tema claro, escuro ou o do sistema. A escolha fica guardada neste navegador. */
(function () {
  'use strict';
  const raiz = document.documentElement;
  const aplicar = t => { if (t === 'light' || t === 'dark') raiz.setAttribute('data-theme', t); else raiz.removeAttribute('data-theme'); };
  let salvo = 'auto';
  try { salvo = localStorage.getItem('spu-normas-tema') || 'auto'; } catch (e) { /* sem armazenamento */ }
  aplicar(salvo);
  document.addEventListener('DOMContentLoaded', () => {
    const botoes = [...document.querySelectorAll('.tema button')];
    const marcar = t => botoes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tema === t)));
    marcar(salvo);
    botoes.forEach(b => b.addEventListener('click', () => {
      aplicar(b.dataset.tema); marcar(b.dataset.tema);
      try { localStorage.setItem('spu-normas-tema', b.dataset.tema); } catch (e) { /* sem armazenamento */ }
    }));
  });
})();
