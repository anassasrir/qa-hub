import React from "react";
import { siAndroid, siApple, siFirefoxbrowser, siGooglechrome, siSafari, type SimpleIcon } from "simple-icons";
import { CHROME_LOGO, FIREFOX_LOGO, SAFARI_LOGO } from "./platform-logo-images";

/**
 * Logos des navigateurs et plateformes.
 * - Thème clair : logos officiels en couleur (Chrome, Firefox, Safari).
 * - Thème sombre : marques unies de Simple Icons (licence CC0), plus lisibles sur fond sombre.
 * Le thème choisit la variante par `--qa-light-only` et `--qa-dark-only` (voir theme-tokens).
 * Apple, noir, suit la couleur du texte ; Android est déjà dans sa couleur officielle.
 */
function brandLogo(icon: SimpleIcon, options: { color?: string; colorImage?: string } = {}) {
  const color = options.color ?? `#${icon.hex}`;
  function Logo({ className }: { className?: string }) {
    const mono = (
      <svg
        viewBox="0 0 24 24"
        role="img"
        aria-label={icon.title}
        className={className}
        fill={color}
        style={options.colorImage ? { display: "var(--qa-dark-only, none)" } : undefined}
      >
        <path d={icon.path} />
      </svg>
    );
    if (!options.colorImage) return mono;
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element -- URI data locale, rien à optimiser */}
        <img
          src={options.colorImage}
          alt={icon.title}
          className={className}
          style={{ display: "var(--qa-light-only, inline-block)" }}
        />
        {mono}
      </>
    );
  }
  Logo.displayName = `${icon.title.replace(/\W/g, "")}Logo`;
  return Logo;
}

export const ChromeLogo = brandLogo(siGooglechrome, { colorImage: CHROME_LOGO });
export const FirefoxLogo = brandLogo(siFirefoxbrowser, { colorImage: FIREFOX_LOGO });
export const SafariLogo = brandLogo(siSafari, { colorImage: SAFARI_LOGO });
export const AppleLogo = brandLogo(siApple, { color: "var(--color-slate-900)" });
export const AndroidLogo = brandLogo(siAndroid);
