// Piezas promocionales verticales (1080×1920) para redes: "Ya tenemos app" y "Así reservas".
//   node dev/video/promo/render.mjs [ya-tenemos-app|asi-reservas] [--cuadros 2,6,11]
// La pantalla del celular sale de una grabación real de la app con datos de ejemplo:
// dev/video/salida/promo/app.mp4 (si no existe se toma dev/video/salida/reel/pantalla.mp4,
// que deja `node dev/video/grabar.mjs reel`). Los tiempos de cada fragmento están en cada HTML.
// Resultado: dev/video/salida/promo/<pieza>.mp4 y <pieza>.jpg (portada).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, copyFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..', '..', '..');
const SALIDA = path.join(AQUI, '..', 'salida', 'promo');
const CPS = 30;
const ff = (a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);

function prepararCaptura() {
  const app = path.join(SALIDA, 'app.mp4');
  if (!existsSync(app)) {
    const reel = path.join(AQUI, '..', 'salida', 'reel', 'pantalla.mp4');
    if (!existsSync(reel)) throw new Error('Falta la grabación de la app: corre primero node dev/video/grabar.mjs reel');
    mkdirSync(SALIDA, { recursive: true });
    copyFileSync(reel, app);
  }
  const cap = path.join(SALIDA, 'cap');
  if (!existsSync(cap) || readdirSync(cap).length < 100) {
    rmSync(cap, { recursive: true, force: true }); mkdirSync(cap, { recursive: true });
    ff(['-i', app, '-vf', `fps=${CPS},scale=600:1298:flags=lanczos`, '-q:v', '3', path.join(cap, '%05d.jpg')]);
  }
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function servir() {
  const rutas = [['/cap/', path.join(SALIDA, 'cap')], ['/img/', path.join(RAIZ, 'public', 'img')], ['/fonts/', path.join(RAIZ, 'public', 'fonts')], ['/icon-512.png', path.join(RAIZ, 'public', 'icon-512.png')], ['/', AQUI]];
  const srv = createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    const [pre, dir] = rutas.find(([p]) => u.startsWith(p));
    const f = pre.endsWith('/') ? path.join(dir, u.slice(pre.length)) : dir;
    if (!f.startsWith(dir) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
    res.end(readFileSync(f));
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

async function render(pieza, soloCuadros) {
  prepararCaptura();
  const srv = await servir();
  const base = `http://127.0.0.1:${srv.address().port}`;
  const dir = path.join(SALIDA, pieza);
  const cuadros = path.join(dir, 'cuadros');
  rmSync(dir, { recursive: true, force: true }); mkdirSync(cuadros, { recursive: true });
  const nav = await chromium.launch();
  try {
    const page = await nav.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('  [página]', e.message));
    await page.goto(`${base}/${pieza}.html`);
    await page.waitForFunction(() => window.listo === true, null, { timeout: 60000 });
    const dur = await page.evaluate(() => window.DURACION);
    if (soloCuadros) {
      for (const s of soloCuadros) {
        await page.evaluate((t) => window.dibujar(t), s);
        await page.screenshot({ path: path.join(dir, `cuadro-${String(s).replace('.', '_')}.jpg`), type: 'jpeg', quality: 85 });
      }
      console.log(`Cuadros de prueba en ${path.relative(process.cwd(), dir)}`);
      return;
    }
    const n = Math.round(dur * CPS);
    for (let i = 0; i < n; i++) {
      await page.evaluate((t) => window.dibujar(t), i / CPS);
      await page.screenshot({ path: path.join(cuadros, `${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
      if (i % 60 === 0) process.stdout.write(`\r  ${pieza}: ${(i / CPS).toFixed(0)} / ${dur} s`);
    }
    console.log('');
    const mp4 = path.join(SALIDA, `${pieza}.mp4`);
    const voz = path.join(SALIDA, `${pieza}.wav`);
    const audio = existsSync(voz) ? ['-i', voz] : ['-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=r=48000:cl=stereo'];
    ff(['-framerate', String(CPS), '-i', path.join(cuadros, '%05d.jpg'), ...audio, '-map', '0:v', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', mp4]);
    const portada = await page.evaluate(() => window.PORTADA ?? 1.9);
    await page.evaluate((t) => window.dibujar(t), portada);
    await page.screenshot({ path: path.join(SALIDA, `${pieza}.jpg`), type: 'jpeg', quality: 88 });
    rmSync(cuadros, { recursive: true, force: true });
    console.log(`Video: ${path.relative(process.cwd(), mp4)} · ${dur} s`);
  } finally {
    await nav.close();
    srv.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--cuadros');
  const solo = i >= 0 ? args[i + 1].split(',').map(Number) : null;
  const piezas = args.filter((a, k) => !a.startsWith('--') && (i < 0 || k !== i + 1));
  for (const p of piezas.length ? piezas : ['ya-tenemos-app', 'asi-reservas']) await render(p, solo);
}
