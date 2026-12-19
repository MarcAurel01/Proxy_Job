import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ProxyJob — Services locaux de confiance",
  description:
    "ProxyJob facilite la mise en relation entre jobeurs qualifiés et clients locaux : trouvez un prestataire près de chez vous, en toute confiance.",
  icons: {
    icon: [{ url: "/images/proxyjob-icon.webp", sizes: "512x512", type: "image/webp" }],
    apple: [{ url: "/images/proxyjob-square.webp", sizes: "768x768", type: "image/webp" }],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh bg-[var(--surface-canvas)] font-sans text-slate-900 antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-xl focus:bg-client-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
        >
          Aller au contenu principal
        </a>
        {children}
      </body>
    </html>
  );
}
