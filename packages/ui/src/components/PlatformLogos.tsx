import React from "react";
import { siAndroid, siApple, siFirefoxbrowser, siGooglechrome, siSafari, type SimpleIcon } from "simple-icons";

/**
 * Logos officiels des navigateurs et plateformes (Simple Icons, licence CC0), dans la couleur de
 * leur marque. Apple, noir, suit le texte du thème pour rester visible en thème sombre.
 */
function brandLogo(icon: SimpleIcon, color = `#${icon.hex}`) {
  function Logo({ className }: { className?: string }) {
    return (
      <svg viewBox="0 0 24 24" role="img" aria-label={icon.title} className={className} fill={color}>
        <path d={icon.path} />
      </svg>
    );
  }
  Logo.displayName = `${icon.title.replace(/\W/g, "")}Logo`;
  return Logo;
}

export const ChromeLogo = brandLogo(siGooglechrome);
export const FirefoxLogo = brandLogo(siFirefoxbrowser);
export const SafariLogo = brandLogo(siSafari);
export const AppleLogo = brandLogo(siApple, "var(--color-slate-900)");
export const AndroidLogo = brandLogo(siAndroid);
