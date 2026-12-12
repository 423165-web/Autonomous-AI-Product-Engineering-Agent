import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Resolve AI | Product & Engineering Agent",
  description: "A sandbox for turning unclear requests into reviewable engineering outcomes.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
