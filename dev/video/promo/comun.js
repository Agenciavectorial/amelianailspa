// Utilidades de animación compartidas por las piezas promocionales (se dibujan cuadro a cuadro).
const $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const prog = (t, a, b) => clamp((t - a) / (b - a));
const eIn = (k) => k * k * k;
const eOut = (k) => 1 - Math.pow(1 - k, 3);
const eInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eBack = (k) => { const c = 1.6; return k <= 0 ? 0 : k >= 1 ? 1 : 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
// 0 → 1 al entrar en [a, b] y 1 → 0 al salir, con rampas de duración r.
const ventana = (t, a, b, r = 0.35) => Math.min(eOut(prog(t, a, a + r)), 1 - eIn(prog(t, b - r, b)));

// Cuadros de la grabación de la app (30 por segundo, extraídos por render.mjs).
const CPS = 30;
const cuadroApp = (s) => `cap/${String(Math.max(1, Math.round(s * CPS) + 1)).padStart(5, '0')}.jpg`;

async function cargarImg(img, src) {
  if (img.dataset.src === src) return;
  img.dataset.src = src;
  img.src = src;
  try { await img.decode(); } catch { /* el cuadro siguiente lo vuelve a intentar */ }
}

// Fondo: destellos suaves que flotan (en lugar de un patrón geométrico).
function destellos(svg, n = 70) {
  let h = '';
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) {
    const x = r() * 1480, y = r() * 2320, z = 6 + r() * 16, o = 0.25 + r() * 0.75;
    h += `<path transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${(z / 10).toFixed(2)})" opacity="${o.toFixed(2)}" d="M0-10C1-3 3-1 10 0C3 1 1 3 0 10C-1 3-3 1-10 0C-3-1-1-3 0-10Z" fill="#efe3fa"/>`;
  }
  svg.innerHTML = h;
}
