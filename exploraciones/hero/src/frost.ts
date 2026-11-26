import * as THREE from 'three';

/**
 * Transición del hero al hacer scroll: una máscara que lo va cubriendo desde los bordes hacia el centro y termina en el
 * color de fondo de la sección de abajo, así no hay corte entre el hero y lo que sigue.
 *
 * Sin geometría visible (pedido del usuario): nada de malla, triángulos, celdas, líneas ni partículas. El borde es
 * orgánico (ruido suave, lento) y ancho; en la franja de transición la imagen se esmerila (desenfoque leve y un tinte
 * frío, como escarcha) antes de fundirse en el color de la sección.
 *
 * Cómo: la escena se dibuja a pantalla como siempre; si hay progreso, ese cuadro final (ya con tone mapping y en sRGB) se
 * copia a una textura y encima se dibuja un triángulo de pantalla completa con la máscara, en el mismo espacio de color
 * de la imagen y del CSS. Con progreso 0 no se hace nada (costo cero en reposo).
 */
export interface Frost {
  /** progress: 0 (nada) … 1 (hero cubierto por el color de la sección). time en segundos (0 = borde quieto). */
  render(progress: number, time: number): void;
  /** Color final de la máscara, en sRGB 0…1 (el fondo de la sección siguiente). */
  setColor(r: number, g: number, b: number): void;
  /** Contorno del recuadro (radio de las esquinas) y ancho de la franja difusa del borde, en píxeles CSS. */
  setBorde(radio: number, fundido: number): void;
  /** Distancia normalizada del frente sin ruido (1 = bordes, 0 = centro): para apagar los textos que va cubriendo. */
  edgeAt(progress: number): number;
  /**
   * true si con este progreso la máscara cubre todo el cuadro con el color de la sección, sea cual sea el ruido: la escena
   * de abajo no se ve y no hace falta dibujarla (main.ts deja de dibujar hasta que el progreso baje).
   */
  cubre(progress: number): boolean;
  dispose(): void;
}

/** Alcance del frente por unidad de progreso: con 1 la franja de transición entera ya pasó el centro. */
const REACH = 1.35;
/** Ancho de la franja de transición (unidades de la distancia normalizada, 1 = del borde al centro). */
const FEATHER = 0.22;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 uRes;
  uniform vec3 uBg;
  uniform float uP, uTime;
  uniform float uRadio, uFundido; // borde del recuadro del hero, en píxeles del buffer
  varying vec2 vUv;

  const vec3 FROST = vec3(0.90, 0.945, 0.97); // tinte frío de la franja (sRGB)

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.6 + noise(p * 2.03 + 17.1) * 0.28 + noise(p * 4.1 + 3.7) * 0.12; }

  void main() {
    vec2 uv = vUv;
    float asp = uRes.x / uRes.y;
    vec2 q = uv * 2.0 - 1.0;
    float s = pow(pow(abs(q.x), 6.0) + pow(abs(q.y), 6.0), 1.0 / 6.0); // rectángulo redondeado: 1 en los bordes
    vec2 qa = q * vec2(asp, 1.0);
    float reach = uP * ${REACH.toFixed(2)};
    // Borde orgánico: ruido de baja frecuencia, que crece al empezar y se calma al final (sin huecos con progreso 1).
    float amp = min(reach * 2.5, 1.0) * (1.0 - 0.8 * smoothstep(0.7, 1.0, uP));

    // Borde del recuadro (esquinas redondeadas del CSS): la escarcha llega siempre al color final justo en el contorno,
    // así el recorte del navegador no se ve como una línea. Antes del contorno, una franja ancha y difusa con el mismo
    // ruido del frente: en reposo es un cuadro más de la animación, no un borde aparte.
    vec2 px = uv * uRes;
    vec2 qb = abs(px - 0.5 * uRes) - (0.5 * uRes - uRadio);
    float adentro = -(length(max(qb, 0.0)) + min(max(qb.x, qb.y), 0.0) - uRadio); // px hacia adentro del contorno

    // Atajo (rendimiento): fbm() vale 0…1, así que wob está en [−0,5, 0,5]. Si ni con el ruido más desfavorable el frente
    // ni el borde llegan a este píxel, el resultado es el mismo «sin tocar» de abajo, sin calcular el ruido.
    if (s - (1.0 - reach - 0.16 * amp) < -0.02 && adentro >= 1.3 * uFundido) { gl_FragColor = vec4(0.0); return; }

    float wob = fbm(qa * 1.3 + vec2(uTime * 0.05, -uTime * 0.04)) - 0.5;
    float edge = 1.0 - reach + wob * 0.32 * amp;
    float d = s - edge;                                  // > 0: adentro de la máscara
    float borde = 1.0 - smoothstep(0.0, uFundido, adentro + wob * uFundido * 0.6);

    if (d < -0.02 && borde <= 0.0) { gl_FragColor = vec4(0.0); return; } // todavía sin tocar

    float m = max(smoothstep(-0.02, ${FEATHER.toFixed(2)}, d), borde); // 0 → imagen, 1 → color de la sección
    if (m > 0.995) { gl_FragColor = vec4(uBg, 1.0); return; }

    // Franja de transición: imagen esmerilada (desenfoque difuso, como un sueño) con un tinte frío que se funde en el
    // color final. La espiral de muestras gira distinto en cada píxel (ruido de gradiente intercalado): con una espiral
    // fija, cada muestra dejaba una copia corrida de las letras y el texto se veía «roto» al pasar la franja; así el
    // error se vuelve un grano fino, como vidrio esmerilado.
    float rad = mix(1.5, 11.0, m) / uRes.y;
    float giro = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float a = fi * 2.39996 + giro, rr = sqrt((fi + 0.5) / 16.0);
      acc += texture2D(tScene, uv + vec2(cos(a) / asp, sin(a)) * rr * rad).rgb;
    }
    vec3 img = acc / 16.0;
    float band = smoothstep(0.0, 0.35, m) * (1.0 - smoothstep(0.55, 1.0, m)); // escarcha solo en la franja
    vec3 col = mix(img, uBg, 0.35 * band);
    col = mix(col, uBg, smoothstep(0.25, 1.0, m));
    gl_FragColor = vec4(col * m, m);                     // premultiplicado: m cubre la imagen
  }
`;

export function createFrost(renderer: THREE.WebGLRenderer): Frost {
  let tex = new THREE.FramebufferTexture(1, 1);
  const uniforms = {
    tScene: { value: tex as THREE.Texture },
    uRes: { value: new THREE.Vector2(1, 1) },
    uBg: { value: new THREE.Vector3(0.957, 0.969, 0.984) }, // #f4f7fb hasta que se lea el de la página
    uP: { value: 0 },
    uTime: { value: 0 },
    uRadio: { value: 0 },
    uFundido: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const tri = new THREE.Mesh(geo, material);
  tri.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(tri);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  const bordeCss = { radio: 0, fundido: 0 };
  const gl = renderer.getContext();
  let texLista = false; // la textura ya tiene memoria en la GPU (primera copia completa hecha)

  /** Lo mismo que el shader, sin el ruido: amplitud del borde orgánico y extremos del frente. */
  const frente = (p: number) => {
    const reach = p * REACH;
    const k = Math.min(1, Math.max(0, (p - 0.7) / 0.3));
    const amp = Math.min(reach * 2.5, 1) * (1 - 0.8 * k * k * (3 - 2 * k));
    const wob = 0.16 * amp; // |wob × 0,32 × amp| ≤ 0,16 × amp (fbm vale 0…1)
    return { min: 1 - reach - wob, max: 1 - reach + wob };
  };
  // m = smoothstep(−0,02, FEATHER, d) > 0,995 (color final puro) cuando d > −0,02 + (FEATHER + 0,02) × 0,9592.
  const D_LLENO = -0.02 + (FEATHER + 0.02) * 0.9592 + 0.005;
  const cubre = (p: number) => -frente(p).max > D_LLENO; // el centro (s = 0) es el último en cubrirse

  /**
   * Rectángulo central (píxeles del buffer, origen abajo a la izquierda) que la máscara seguro no toca con este progreso,
   * o null. s (la distancia «superelipse» del shader) es ≤ 2^(1/6) × max(|x|, |y|): si el máximo queda por debajo de
   * (frente − 0,02) / 2^(1/6), el píxel está fuera del frente aun con el ruido. Además tiene que estar a más de 1,3 ×
   * fundido del contorno (el borde difuso con su ruido) y del radio de las esquinas.
   */
  const hueco = (p: number, W: number, H: number, radio: number, fundido: number) => {
    const k = (frente(p).min - 0.02) / 2 ** (1 / 6) - 0.004;
    if (k <= 0) return null;
    const inset = Math.ceil(Math.max(1.3 * fundido, radio)) + 2;
    const x0 = Math.max(Math.ceil(W / 2 - (k * W) / 2), inset), x1 = Math.min(Math.floor(W / 2 + (k * W) / 2), W - inset);
    const y0 = Math.max(Math.ceil(H / 2 - (k * H) / 2), inset), y1 = Math.min(Math.floor(H / 2 + (k * H) / 2), H - inset);
    return x1 - x0 > 64 && y1 - y0 > 64 ? { x0, x1, y0, y1 } : null;
  };

  /** Copia del cuadro a la textura solo en un rectángulo (misma posición en los dos). */
  const copiar = (x: number, y: number, w: number, h: number) => {
    if (w <= 0 || h <= 0) return;
    const props = renderer.properties.get(tex) as { __webglTexture?: WebGLTexture };
    if (!props.__webglTexture) return;
    renderer.state.bindTexture(gl.TEXTURE_2D, props.__webglTexture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, x, y, w, h);
    renderer.state.unbindTexture();
  };
  const dibujar = () => {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(scene, cam);
    renderer.autoClear = autoClear;
  };

  return {
    edgeAt: (p) => 1 - p * REACH,
    cubre,
    setColor: (r, g, b) => { uniforms.uBg.value.set(r, g, b); },
    setBorde: (radio, fundido) => { bordeCss.radio = radio; bordeCss.fundido = fundido; },
    render(progress, time) {
      if (progress <= 0.0005) return;
      renderer.getDrawingBufferSize(size);
      if (tex.image.width !== size.x || tex.image.height !== size.y) {
        tex.dispose();
        tex = new THREE.FramebufferTexture(size.x, size.y);
        tex.minFilter = tex.magFilter = THREE.LinearFilter;
        uniforms.tScene.value = tex;
        uniforms.uRes.value.copy(size);
        texLista = false;
      }
      // En píxeles del buffer: la calidad adaptativa cambia la resolución interna sin avisar.
      const pr = renderer.getPixelRatio();
      uniforms.uRadio.value = bordeCss.radio * pr;
      uniforms.uFundido.value = Math.max(1, bordeCss.fundido * pr);
      uniforms.uP.value = progress;
      uniforms.uTime.value = time;
      // Todo cubierto: el shader da el color de la sección en cada píxel y no lee la escena (sin copia).
      if (cubre(progress) && texLista) { dibujar(); return; }

      const W = size.x, H = size.y;
      const h = texLista ? hueco(progress, W, H, uniforms.uRadio.value, uniforms.uFundido.value) : null;
      if (!h) {
        renderer.copyFramebufferToTexture(tex);
        texLista = true;
        dibujar();
        return;
      }
      // Rendimiento: el centro (h) queda igual que la escena, así que la copia y la máscara se hacen solo en el marco
      // alrededor. La copia se extiende 14 px hacia adentro: el desenfoque de la franja lee hasta 11 px del píxel.
      const M = 14;
      copiar(0, 0, W, Math.min(H, h.y0 + M));
      copiar(0, Math.max(0, h.y1 - M), W, H - Math.max(0, h.y1 - M));
      copiar(0, h.y0, Math.min(W, h.x0 + M), h.y1 - h.y0);
      copiar(Math.max(0, h.x1 - M), h.y0, W - Math.max(0, h.x1 - M), h.y1 - h.y0);
      // Cuatro tiras con tijera (en píxeles CSS para three: las multiplica por el pixel ratio y redondea).
      const tiras = [[0, 0, W, h.y0], [0, h.y1, W, H - h.y1], [0, h.y0, h.x0, h.y1 - h.y0], [h.x1, h.y0, W - h.x1, h.y1 - h.y0]];
      renderer.setScissorTest(true);
      for (const [x, y, w, hh] of tiras) { renderer.setScissor(x / pr, y / pr, w / pr, hh / pr); dibujar(); }
      renderer.setScissorTest(false);
      renderer.setScissor(0, 0, W / pr, H / pr);
    },
    dispose() { tex.dispose(); geo.dispose(); material.dispose(); },
  };
}
