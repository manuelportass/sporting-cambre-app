// Cálculos del módulo TFM en el navegador (vista previa mientras se escribe; el servidor guarda y calcula lo mismo)
export const brzycki = (w, reps) => (w > 0 && reps >= 1 && reps <= 36 ? w / (1.0278 - 0.0278 * reps) : null);
export const num = v => (v === '' || v == null || !Number.isFinite(Number(String(v).replace(',', '.'))) ? null : Number(String(v).replace(',', '.')));
export const lsiOf = (les, sano, deficit) => {
  if (les == null || sano == null) return null;
  const a = deficit ? 180 - les : les, b = deficit ? 180 - sano : sano;
  return b > 0 ? Math.round(a / b * 1000) / 10 : null;
};
// [lesionado, sano]
export const sideKeys = inj => (inj === 'izquierda' ? ['i', 'd'] : ['d', 'i']);
export const sideName = (s, inj) => `${s === 'd' ? 'Derecha' : 'Izquierda'}${(inj === 'izquierda') === (s === 'i') ? ' · lesionada' : ' · sana'}`;
export const ZONE = { verde: '#2e9e4f', amarillo: '#c99a00', rojo: '#d6262f', gris: '#9a9b95' };
export const ZONE_TXT = { verde: 'Listo', amarillo: 'Precaución', rojo: 'Alerta', gris: 'Sin referencia' };
