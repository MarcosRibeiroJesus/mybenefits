import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Space_Grotesk } from "next/font/google";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-grotesk", display: "swap" });

export const metadata: Metadata = {
  title: "MyBenefits: o que seus cartões te dão aqui",
  description: "Veja os benefícios dos seus cartões perto de você, com fonte oficial. App independente, não é dos bancos.",
  // App instalável: abre em tela cheia, sem barra de endereço nem botões do navegador.
  manifest: "/manifest.webmanifest",
  applicationName: "MyBenefits",
  appleWebApp: { capable: true, title: "MyBenefits", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  // iPhones com iOS anterior ao 16.4 só abrem em tela cheia com a meta antiga da Apple (o Next gera apenas a padrão).
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: "#050506",
  width: "device-width",
  initialScale: 1,
  // Ocupa a tela toda (inclusive atrás do entalhe); o espaçamento das áreas seguras fica no CSS.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: extensões de modo escuro alteram atributos do <html> antes do React carregar.
    <html lang="pt-BR" suppressHydrationWarning className={`${inter.variable} ${grotesk.variable}`}>
      <body className="min-h-dvh">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
