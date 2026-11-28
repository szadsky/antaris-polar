/**
 * Scroll con peso: la rueda (o el trackpad) no mueve la página de golpe; mueve un objetivo y la posición real lo sigue
 * con una inercia suave, cuadro a cuadro. Así la transición del hero y los textos se deslizan en vez de saltar por
 * muescas de la rueda.
 *
 * Lo activa la barra común (compartido/navbar/navbar.ts) en todas las páginas del sitio.
 *
 * Solo intercepta la rueda vertical. Teclado, barra de desplazamiento, táctil, anclas y scrollIntoView siguen siendo
 * nativos: cuando la página se mueve por otro lado, el objetivo se pone al día. No actúa:
 *  - con «reducir movimiento»;
 *  - si la página no scrollea (visores a pantalla completa: la rueda es de la escena);
 *  - con Ctrl (zoom del navegador) o rueda horizontal;
 *  - si otro elemento ya usó la rueda (preventDefault, p. ej. el zoom de la escena de las islas);
 *  - dentro de un elemento con scroll propio que todavía puede moverse en ese sentido (listas desplegables).
 */
export function activarScrollSuave(opciones: { rigidez?: number } = {}): () => void {
  const reducido = matchMedia('(prefers-reduced-motion: reduce)');
  // Rigidez del resorte (1/s): más baja = más peso. 6 ≈ el «lerp 0.1» habitual a 60 cuadros por segundo.
  const k = opciones.rigidez ?? 5.5;
  const raiz = document.scrollingElement ?? document.documentElement;
  let objetivo = scrollY, actual = scrollY, animando = false, ultimo = 0, rafId = 0;

  const maximo = () => Math.max(0, raiz.scrollHeight - innerHeight);
  const puedeScrollear = (el: Element, dy: number) => {
    const cs = getComputedStyle(el);
    if (!/(auto|scroll|overlay)/.test(cs.overflowY) || el.scrollHeight <= el.clientHeight + 1) return false;
    return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
  };

  const paso = () => {
    // Reloj propio (no el sello del cuadro): el sello puede ser anterior al instante de la rueda, el intervalo daba
    // negativo y la página saltaba para atrás al arrancar cada movimiento.
    const ahora = performance.now();
    const bruto = (ahora - ultimo) / 1000;
    const dt = bruto > 0 ? Math.min(0.05, bruto) : 1 / 60;
    ultimo = ahora;
    // Si algo movió la página por fuera (teclado, ancla, barra), se respeta y se corta la animación.
    if (Math.abs(scrollY - actual) > 2) { objetivo = actual = scrollY; animando = false; return; }
    actual += (objetivo - actual) * (1 - Math.exp(-dt * k));
    if (Math.abs(objetivo - actual) < 0.5) actual = objetivo;
    window.scrollTo(0, actual);
    if (actual === objetivo) { animando = false; return; }
    rafId = requestAnimationFrame(paso);
  };

  const alRodar = (e: WheelEvent) => {
    if (reducido.matches || e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || maximo() <= 0) return;
    for (const el of e.composedPath()) {
      if (!(el instanceof Element) || el === raiz || el === document.body) break;
      if (puedeScrollear(el, e.deltaY)) return;
    }
    e.preventDefault();
    const unidad = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    if (!animando) { objetivo = actual = scrollY; }
    objetivo = Math.min(maximo(), Math.max(0, objetivo + e.deltaY * unidad));
    if (!animando) { animando = true; ultimo = performance.now(); rafId = requestAnimationFrame(paso); }
  };
  const alScrollear = () => { if (!animando) objetivo = actual = scrollY; };

  window.addEventListener('wheel', alRodar, { passive: false });
  window.addEventListener('scroll', alScrollear, { passive: true });
  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('wheel', alRodar);
    window.removeEventListener('scroll', alScrollear);
  };
}
