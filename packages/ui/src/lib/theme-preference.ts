/**
 * Thème choisi par le visiteur sur /design, mémorisé dans le navigateur. Sans choix, le thème de
 * l'instance (config `branding.theme`) s'applique.
 */
export const THEME_STORAGE_KEY = "qa-hub-theme";
export const THEME_ATTRIBUTE = "data-qa-theme";
const CHANGE_EVENT = "qa-hub-theme-change";

/**
 * Script exécuté en tête de `<body>`, avant l'affichage du contenu : pose le thème mémorisé, ce qui évite
 * d'afficher un instant le thème de l'instance.
 */
export function themeInitScript(ids: readonly string[]): string {
  return `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(${JSON.stringify(ids)}.indexOf(t)>-1)document.documentElement.setAttribute(${JSON.stringify(THEME_ATTRIBUTE)},t)}catch(e){}`;
}

/** Thème mémorisé, ou `null` (thème de l'instance) s'il est absent ou inconnu. */
export function readThemeChoice(ids: readonly string[]): string | null {
  try {
    const id = localStorage.getItem(THEME_STORAGE_KEY);
    return id && ids.includes(id) ? id : null;
  } catch {
    return null;
  }
}

/** Mémorise et applique un thème ; `null` revient au thème de l'instance. */
export function applyThemeChoice(id: string | null): void {
  const root = document.documentElement;
  try {
    if (id) localStorage.setItem(THEME_STORAGE_KEY, id);
    else localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Stockage indisponible (navigation privée stricte) : le choix vaut pour la page en cours.
  }
  if (id) root.setAttribute(THEME_ATTRIBUTE, id);
  else root.removeAttribute(THEME_ATTRIBUTE);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Abonnement aux changements de thème de cet onglet, pour `useSyncExternalStore`. */
export function subscribeThemeChoice(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback);
  return () => window.removeEventListener(CHANGE_EVENT, callback);
}
