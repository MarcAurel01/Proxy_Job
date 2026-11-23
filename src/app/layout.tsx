import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ProxiJob — Services locaux de confiance",
  description:
    "ProxiJob facilite la mise en relation entre prestataires de services et clients locaux : trouvez un artisan près de chez vous, en toute confiance.",
  icons: {
    icon: [{ url: "/icon.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/images/proxijob-logo-2.png", sizes: "1024x1024" }],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="bg-gray-50 text-gray-900 antialiased">{children}</body>
    </html>
  );
}
