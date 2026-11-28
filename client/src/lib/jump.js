// Utilidades de vídeo para los tests con marcado MANUAL (saltos y sentadilla).
// Salto: altura por tiempo de vuelo, h = g · t² / 8 (Bosco et al., 1983). El preparador marca en el visor
// el primer fotograma en el aire (despegue) y el primer fotograma de nuevo en el suelo (aterrizaje).
export const G = 9.81;
export const heightCm = T => (G * T * T / 8) * 100;
// Error de altura por cada fotograma de error en el tiempo de vuelo (dh/dT · 1/fps)
export const frameErrorCm = (T, fps) => (G * T / 4) * (1 / fps) * 100;

// Salto a un instante del vídeo (con tiempo máximo, por si el navegador no avisa al llegar)
export async function seek(video, t) {
  if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return;
  await new Promise(r => { const k = setTimeout(r, 3000); video.addEventListener('seeked', () => { clearTimeout(k); r(); }, { once: true }); video.currentTime = t; });
}
// Fotograma k: se busca a mitad del fotograma para no caer justo en el cambio entre dos
export const seekFrame = (video, k, fps) => seek(video, (k + 0.5) / fps);

// iPhone/iPad (Safari): un vídeo no muestra imagen hasta que se reproduce una vez con un toque del usuario.
// Se llama DENTRO del toque (sin esperas antes) para «desbloquearlo».
export function primeVideo(video) {
  if (!video || video.__primed) return;
  video.muted = true; video.playsInline = true;
  try {
    const p = video.play();
    if (p && p.then) p.then(() => { video.__primed = true; video.pause(); }).catch(() => {});
  } catch { /* nada */ }
}
async function tryPlay(video) { try { await video.play(); return true; } catch { return false; } }

// ¿La imagen leída está vacía? (negra y lisa: el navegador no deja leer los píxeles, p. ej. vídeo HDR en iPhone)
export function isBlank(px) {
  let mn = 255, mx = 0, sum = 0;
  for (let i = 0; i < px.length; i += 3) { const v = px[i]; if (v < mn) mn = v; if (v > mx) mx = v; sum += v; }
  return mx - mn < 4 && sum / Math.ceil(px.length / 3) < 12;
}
export async function canReadPixels(video) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 36;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (const f of [0.5, 0.2, 0.8]) {
    await seek(video, video.duration * f);
    g.drawImage(video, 0, 0, 64, 36);
    const d = g.getImageData(0, 0, 64, 36).data, gray = new Uint8Array(d.length / 4);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) gray[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    if (!isBlank(gray)) return true;
  }
  return false;
}

// Vídeos grabados en el navegador (webm) a veces no indican su duración: se fuerza su cálculo
export async function fixDuration(video) {
  if (Number.isFinite(video.duration) && video.duration > 0) return;
  await new Promise(res => {
    const on = () => { if (Number.isFinite(video.duration)) { video.removeEventListener('durationchange', on); res(); } };
    video.addEventListener('durationchange', on);
    video.currentTime = 1e7;
    setTimeout(res, 4000);
  });
  video.currentTime = 0;
}

// fps de una serie de tiempos de fotogramas consecutivos (ajustado a los valores estándar)
function fpsOf(ts) {
  const dts = ts.slice(1).map((t, i) => t - ts[i]).filter(x => x > 0).sort((a, b) => a - b);
  const md = dts[Math.floor(dts.length / 2)] || 1 / 30;
  const normal = dts.filter(x => x <= md * 1.6), mean = normal.length ? normal.reduce((a, x) => a + x, 0) / normal.length : md;
  const raw = 1 / mean, cand = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 119.88, 120, 180, 239.76, 240, 480, 960];
  const best = cand.reduce((b, f) => (Math.abs(f - raw) < Math.abs(b - raw) ? f : b), cand[0]);
  return Math.abs(best - raw) / best < 0.04 ? best : Math.round(raw);
}
// Solo si el archivo no indica sus fps (p. ej. webm): se reproducen unos fotogramas despacio y se miden
export async function measureFps(video) {
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return null;
  await seek(video, Math.min(0.2, video.duration / 4));
  video.muted = true; video.playbackRate = 0.25;
  if (!(await tryPlay(video))) { video.playbackRate = 1; return null; }
  const ts = [];
  await new Promise(resolve => {
    const t0 = setTimeout(resolve, 4000);
    const cb = (now, meta) => { ts.push(meta.mediaTime); if (ts.length >= 25 || video.ended) { clearTimeout(t0); resolve(); } else video.requestVideoFrameCallback(cb); };
    video.requestVideoFrameCallback(cb);
  });
  video.pause(); video.playbackRate = 1;
  return ts.length > 5 ? fpsOf(ts) : null;
}
