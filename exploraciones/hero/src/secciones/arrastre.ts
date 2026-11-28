/**
 * Carruseles que se arrastran con el mouse (los gestos táctiles y del trackpad ya los resuelve el scroll nativo de la
 * pista, con su snap). Mientras se arrastra se apaga el snap; al soltar, la pista se acomoda en la tarjeta más cercana
 * hacia donde se venía moviendo. Un arrastre no abre la tarjeta: el clic que lo termina se descarta.
 */
export function arrastrable(pista: HTMLElement) {
  const UMBRAL = 6; // px antes de considerar que es un arrastre (un clic normal sigue abriendo la tarjeta)
  let id = -1, x0 = 0, s0 = 0, movido = false, ultX = 0, ultT = 0, vel = 0;
  const suave = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  pista.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    id = e.pointerId; x0 = ultX = e.clientX; ultT = e.timeStamp; s0 = pista.scrollLeft; movido = false; vel = 0;
  });
  pista.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    if (!movido && Math.abs(dx) > UMBRAL) {
      movido = true; pista.classList.add('es-arrastre');
      try { pista.setPointerCapture(id); } catch { /* puntero ya liberado: el arrastre sigue igual */ }
    }
    if (!movido) return;
    pista.scrollLeft = s0 - dx;
    const dt = e.timeStamp - ultT;
    if (dt > 0) vel = 0.8 * ((e.clientX - ultX) / dt) + 0.2 * vel; // px/ms, suavizada
    ultX = e.clientX; ultT = e.timeStamp;
  });
  const soltar = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (!movido) return;
    if (pista.hasPointerCapture(e.pointerId)) pista.releasePointerCapture(e.pointerId);
    // Tarjeta más cercana al punto donde quedaría con la inercia del gesto (≈ 150 ms).
    const r = pista.getBoundingClientRect(), destino = pista.scrollLeft - vel * 150;
    let mejor = pista.scrollLeft, d = Infinity;
    for (const it of pista.children) {
      const x = pista.scrollLeft + (it.getBoundingClientRect().left - r.left);
      if (Math.abs(x - destino) < d) { d = Math.abs(x - destino); mejor = x; }
    }
    mejor = Math.max(0, Math.min(mejor, pista.scrollWidth - pista.clientWidth));
    pista.scrollTo({ left: mejor, behavior: suave() });
    // El snap vuelve cuando la pista llegó (scrollend; si el navegador no lo tiene, a los 600 ms).
    let listo = false;
    const fin = () => { if (listo) return; listo = true; pista.classList.remove('es-arrastre'); };
    pista.addEventListener('scrollend', fin, { once: true });
    setTimeout(fin, 600);
  };
  pista.addEventListener('pointerup', soltar);
  pista.addEventListener('pointercancel', soltar);
  // Que el arrastre no termine abriendo la tarjeta ni arrastre la imagen o el enlace (arrastre nativo del navegador).
  pista.addEventListener('click', (e) => { if (movido) { e.preventDefault(); e.stopPropagation(); movido = false; } }, true);
  pista.addEventListener('dragstart', (e) => e.preventDefault());
}
