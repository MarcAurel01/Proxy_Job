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
      <body className="min-h-screen bg-[#F8FAFC] text-slate-900 antialiased">{children}</body>
    </html>
  );
}
