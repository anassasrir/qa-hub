import type { PathLike } from "fs";

/** Chemin avec des « / », quel que soit l'OS : path.join produit des « \ » sous Windows. */
export const toPosix = (p: PathLike): string =>
  p.toString().replace(/\\/g, "/");
