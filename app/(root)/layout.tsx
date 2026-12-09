import type { ReactNode } from "react";
import "../globals.css";

// Root layout for "/" only, which just sends the visitor to their language. Every other page lives under [locale].
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
