import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader, Noto_Nastaliq_Urdu } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// All Urdu text (see the font stacks in globals.css)
const notoNastaliqUrdu = Noto_Nastaliq_Urdu({
  variable: "--font-noto-nastaliq-urdu",
  subsets: ["arabic"],
});

const siteUrl = "https://deeptrace.mychatbot.codes";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "DeepTrace: bank statement checks",
  description:
    "Check bank statements for signs of tampering: balances, IBAN, fonts, pasted areas and file history.",
  applicationName: "DeepTrace",
  authors: [{ name: "DeepTrace Forensics" }],
  keywords: [
    "document forensics",
    "financial fraud detection",
    "tamper detection",
    "bank statement",
  ],
  icons: {
    icon: [
      { url: "/icon.png", sizes: "512x512", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    title: "DeepTrace: bank statement checks",
    description:
      "Check bank statements for signs of tampering.",
    url: siteUrl,
    siteName: "DeepTrace Forensics",
    images: [
      {
        url: "/og-image.png",
        width: 600,
        height: 600,
        alt: "DeepTrace: bank statement checks",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "DeepTrace: bank statement checks",
    description:
      "Check bank statements for signs of tampering.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${newsreader.variable} ${geistSans.variable} ${geistMono.variable} ${notoNastaliqUrdu.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-paper-0 text-ink-900 selection:bg-accent-200 selection:text-ink-900"
      >
        <ErrorBoundary>
          <AuthProvider>{children}</AuthProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
