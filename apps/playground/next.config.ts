import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Les packages qa-hub sont publiés en TypeScript : Next les compile.
  transpilePackages: ["@anassasrir/qa-hub-ui", "@anassasrir/qa-hub-core"],
  // PGlite charge ses fichiers WebAssembly à l'exécution : il ne doit pas être empaqueté.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
