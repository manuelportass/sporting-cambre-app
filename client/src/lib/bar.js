// Sentadilla: 1RM estimado (Brzycki, 1993), cargas del perfil y recta carga–velocidad.
// La velocidad de la barra se mide marcando a mano el disco en el visor de vídeo (sin seguimiento automático).
export const BRZYCKI = (peso, reps) => peso / (1.0278 - 0.0278 * reps);
export const PCTS = [20, 40, 60, 80];
export const loadFor = (rm, pct) => Math.round(rm * pct / 100 * 2) / 2; // redondeo a 0,5 kg

// Regresión lineal velocidad–carga
export function linfit(xs, ys) {
  const n = xs.length; if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  if (!sxx) return null;
  const slope = sxy / sxx, icpt = my - slope * mx;
  return { slope, icpt, r2: syy ? (sxy * sxy) / (sxx * syy) : 1 };
}

