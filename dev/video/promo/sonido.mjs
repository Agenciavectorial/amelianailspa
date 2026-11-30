// Voz en off y música de las piezas promocionales (sin volver a dibujar los cuadros).
//   NODE_USE_ENV_PROXY=1 node dev/video/promo/sonido.mjs [ya-tenemos-app|asi-reservas] [--forzar]
// 1. Genera la voz de cada pieza en UNA solicitud (Gemini TTS, voz Sulafat) y la corta por frases:
//    dev/video/audio/promo/<pieza>/l1.wav, l2.wav, … (si ya existen no se vuelven a pedir).
// 2. Mezcla la voz con la música (la música baja sola cuando habla la voz) y normaliza a −14 LUFS.
// 3. Deja la mezcla en dev/video/salida/promo/<pieza>.wav (render.mjs la usa si se vuelve a dibujar)
//    y la pone sobre dev/video/promo/final/<pieza>.mp4 sin tocar la imagen.
// Música: FreePD (dominio público, CC0), recortes en dev/video/promo/musica/.
import { existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sintetizar, cortar, ESTILO } from '../voz.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SALIDA = path.join(AQUI, '..', 'salida', 'promo');
const ff = (a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);
const dur = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());

const RECORTE = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse';
const RITMO = 1.1; // la voz se acelera un poco para el formato de anuncio
const ESTILO_PROMO = ESTILO.replace('tranquila,', 'alegre,') +
  ' Es un anuncio corto para redes: con energía y entusiasmo, frases ágiles, pero natural, nada de locutora de radio.' +
  ' Lee exactamente las palabras escritas, tuteando (elige, escoge, reserva), nunca con voseo.';

// `en`: segundo en que debería empezar cada frase (va con la animación de cada HTML).
const PIEZAS = {
  'ya-tenemos-app': {
    musica: 'feel-good-feel.mp3', // FreePD · "Feel Good Feel"
    // Cortes medidos a mano en los silencios del audio generado (el corte automático se corría una frase).
    // Si se regenera la voz con --forzar, hay que quitarlos o volver a medirlos.
    cortes: [1.7, 4.98, 9.94, 11.9, 15.8],
    frases: [
      { en: 0.3, texto: '¡Ya tenemos app!' },
      { en: 2.7, texto: 'Amelia Nail Spa, ahora en tu celular.' },
      { en: 6.5, texto: 'Reservas en segundos: con quién, día y hora.' },
      { en: 10.3, texto: 'Y te recordamos tu cita.' },
      { en: 12.8, texto: 'Instálala gratis, en Android o en iPhone.' },
      { en: 17.7, texto: 'Entra a amelianailspa punto com.' },
    ],
  },
  'asi-reservas': {
    musica: 'funshine.mp3', // FreePD · "Funshine"
    frases: [
      { en: 0.3, texto: 'Así reservas, en cinco pasos.' },
      { en: 2.8, texto: 'Uno: elige tu servicio.' },
      { en: 6.0, texto: 'Dos: elige con quién.' },
      { en: 9.2, texto: 'Tres: escoge el día y la hora.' },
      { en: 12.4, texto: 'Cuatro: pon tu nombre y celular.' },
      { en: 15.6, texto: '¡Listo! Te llega tu código.' },
      { en: 18.8, texto: 'Reserva ya en amelianailspa punto com.' },
    ],
  },
};

async function voz(pieza, forzar) {
  const { frases } = PIEZAS[pieza];
  const dir = path.join(AQUI, '..', 'audio', 'promo', pieza);
  const crudos = path.join(dir, '..', 'bloques'); // dev/video/audio/promo/bloques (no se sube)
  mkdirSync(crudos, { recursive: true }); mkdirSync(dir, { recursive: true });
  const destinos = frases.map((_, i) => path.join(dir, `l${i + 1}.wav`));
  if (!forzar && destinos.every(existsSync)) return destinos;
  const crudo = path.join(crudos, `${pieza}.wav`);
  if (forzar || !existsSync(crudo)) {
    process.stdout.write(`${pieza}: voz (${frases.length} frases) … `);
    const texto = 'Entre un párrafo y el siguiente haz una pausa clara de un segundo.\n\n' + frases.map((f) => f.texto).join('\n\n');
    writeFileSync(crudo, await sintetizar(texto, { estilo: ESTILO_PROMO }));
    console.log(`${dur(crudo).toFixed(1)} s`);
  }
  const { cortes } = PIEZAS[pieza];
  if (!cortes) cortar(crudo, frases.map((f) => f.texto), destinos);
  else {
    const lims = [0, ...cortes, dur(crudo)];
    destinos.forEach((d, i) => ff(['-i', crudo, '-ss', String(lims[i]), '-to', String(lims[i + 1]), '-af', RECORTE, '-ar', '24000', '-ac', '1', d]));
  }
  return destinos;
}

function mezclar(pieza, lineas) {
  const { musica, frases } = PIEZAS[pieza];
  const video = path.join(AQUI, 'final', `${pieza}.mp4`);
  const total = Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', video]).toString());
  // Cada frase en su segundo; si la anterior todavía no termina, espera a que termine.
  let libre = 0;
  const pos = lineas.map((f, i) => {
    const a = Math.max(frases[i].en, libre + 0.12);
    libre = a + dur(f) / RITMO;
    console.log(`   l${i + 1} ${a.toFixed(1)}–${libre.toFixed(1)} s  ${frases[i].texto}`);
    return a;
  });
  if (libre > total - 0.4) console.log(`   ⚠ La voz termina en ${libre.toFixed(1)} s y el video dura ${total.toFixed(1)} s`);

  const entradas = lineas.flatMap((f) => ['-i', f]);
  const n = lineas.length;
  const fv = lineas.map((_, i) => `[${i}:a]aresample=48000,atempo=${RITMO},adelay=${Math.round(pos[i] * 1000)}:all=1[v${i}]`).join(';');
  const filtro = `${fv};${lineas.map((_, i) => `[v${i}]`).join('')}amix=inputs=${n}:normalize=0,apad,atrim=0:${total},asplit=2[voz][llave];` +
    `[${n}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${total},volume=0.55,` +
    `afade=t=in:d=0.4,afade=t=out:st=${(total - 1.6).toFixed(2)}:d=1.6[mus];` +
    `[llave]aformat=channel_layouts=stereo[llave2];` +
    `[mus][llave2]sidechaincompress=threshold=0.03:ratio=5:attack=20:release=350[musb];` +
    `[voz]aformat=channel_layouts=stereo,volume=1.0[voz2];` +
    `[voz2][musb]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000,apad=whole_dur=${total}[out]`;
  mkdirSync(SALIDA, { recursive: true });
  const wav = path.join(SALIDA, `${pieza}.wav`);
  ff([...entradas, '-i', path.join(AQUI, 'musica', musica), '-filter_complex', filtro, '-map', '[out]', '-ac', '2', wav]);
  const tmp = path.join(SALIDA, `${pieza}-sonido.mp4`);
  ff(['-i', video, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-t', String(total), '-movflags', '+faststart', tmp]);
  renameSync(tmp, video);
  console.log(`   → ${path.relative(process.cwd(), video)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const forzar = args.includes('--forzar');
  const piezas = args.filter((a) => !a.startsWith('--'));
  for (const p of piezas.length ? piezas : Object.keys(PIEZAS)) {
    const lineas = await voz(p, forzar);
    mezclar(p, lineas);
  }
}
