import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { Providers } from "./providers";
import { Toaster } from "@/components/ui/sonner";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from "@/i18n/config";

// Theme type: Outfit for UI, headings and body; JetBrains Mono for every figure
// (tabular), since the theme's generic monospace has no reliable tabular digits.
const sans = localFont({
  src: "../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  variable: "--font-sans",
  weight: "100 900",
  display: "swap",
});

const mono = localFont({
  src: "../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-mono",
  weight: "100 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Ledgerly",
  description: "Personal net worth and expense tracker",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Ledgerly",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f5" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
};

/** Renders the root HTML shell, fonts, global providers, and toast host. */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hint = (await cookies()).get(LOCALE_COOKIE)?.value;
  const initialLocale = isLocale(hint) ? hint : DEFAULT_LOCALE;

  return (
    <html
      lang={initialLocale}
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {/* The theme is a per-device choice (Settings → Appearance), kept in localStorage. */}
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <Providers initialLocale={initialLocale}>{children}</Providers>
          <Toaster
            richColors
            position="bottom-center"
            offset={{ bottom: 24 }}
            mobileOffset={{ bottom: "calc(5.75rem + env(safe-area-inset-bottom))", left: 8, right: 8 }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
