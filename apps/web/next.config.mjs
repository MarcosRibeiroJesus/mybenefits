import { networkInterfaces } from "node:os";

/** IPs desta máquina na rede local: o `next dev` só entrega os scripts de desenvolvimento a origens permitidas. */
const lanHosts = Object.values(networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i.address);

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Site estático (S3 + CloudFront): nenhum servidor ligado esperando requisição.
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@mybenefits/core"],
  poweredByHeader: false,
  // Só vale para `next dev`: permite abrir o app de outro aparelho da rede (ex.: http://192.168.1.8:3000).
  allowedDevOrigins: lanHosts,
};

export default nextConfig;
