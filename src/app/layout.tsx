import type { Metadata, Viewport } from "next";
import { Caveat } from "next/font/google";
import "./globals.css";

// Handwriting for the session dates in the full form. Next serves it from this site.
const handwriting = Caveat({
  subsets: ["latin"],
  weight: "600",
  display: "swap",
  preload: false,
  variable: "--font-handwriting",
});

export const metadata: Metadata = {
  title: "Game Journal · Tu historia jugando",
  description:
    "Un lugar para tus partidas, tus recuerdos y los juegos que vienen.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#11130f",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={handwriting.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
