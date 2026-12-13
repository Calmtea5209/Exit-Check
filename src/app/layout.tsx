import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Attribution } from "@/components/Attribution";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Exit Check — know your real exit before you buy.",
  description:
    "Before you buy a small Solana token, see what you would really get back when you sell.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-zinc-950 font-sans text-zinc-100">
        <main className="flex flex-1 flex-col">{children}</main>
        <footer className="flex justify-center px-6 py-6">
          <Attribution />
        </footer>
      </body>
    </html>
  );
}
