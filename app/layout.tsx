import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Footer } from "./components/Footer";
import "./globals.css";

export const metadata: Metadata = {
  title: "kooki",
  description:
    "An external working memory for ADHD and overloaded minds: one messy input, one next action.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <div className="flex-1">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
