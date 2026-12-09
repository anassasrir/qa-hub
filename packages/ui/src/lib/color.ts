/** Calculs de couleurs (sRGB) : mélange et contraste WCAG. */

type Rgb = [number, number, number];

export function parseHex(color: string): Rgb {
  const hex = color.replace("#", "");
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`Couleur hexadécimale attendue : ${color}`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
}

/** `weight` de `color` mélangé au reste de `base` (0 : `base`, 1 : `color`). */
export function mix(color: string, base: string, weight: number): string {
  const a = parseHex(color);
  const b = parseHex(base);
  return toHex([0, 1, 2].map((i) => a[i] * weight + b[i] * (1 - weight)) as Rgb);
}

function luminance(color: string): number {
  const [r, g, b] = parseHex(color).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste WCAG entre deux couleurs (1 à 21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * La couleur la plus proche de `color` qui atteint `ratio` sur `background` : assombrie sur un fond
 * clair, éclaircie sur un fond sombre.
 */
export function ensureContrast(color: string, background: string, ratio: number): string {
  const target = luminance(background) > 0.5 ? "#000000" : "#ffffff";
  for (let step = 0; step <= 20; step++) {
    const candidate = mix(target, color, step / 20);
    if (contrast(candidate, background) >= ratio) return candidate;
  }
  return target;
}

/** Couleur de texte lisible (blanc ou presque noir) sur un fond donné. */
export function readableOn(background: string): string {
  return contrast("#ffffff", background) >= contrast("#0f172a", background) ? "#ffffff" : "#0f172a";
}
