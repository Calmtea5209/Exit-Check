import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Attribution } from "@/components/Attribution";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Exit Check — know your real exit before you buy.",
  description:
    "Before you buy a small Solana token, see what you would really get back when you sell.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-bg font-sans text-ink">
        <div className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col px-4 pt-7 pb-10 desk:px-8">
          <main className="flex flex-1 flex-col">{children}</main>
          <footer className="mt-6 flex items-center justify-between gap-4 text-xs text-muted">
            <span>Quotes by Jupiter · not financial advice</span>
            <Attribution />
          </footer>
        </div>
      </body>
    </html>
  );
}
