import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ВузМост — перевод в другой университет",
  description: "Учебный прототип команды UniVerse для предварительного сопоставления учебных планов.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ru"><body>{children}</body></html>;
}
