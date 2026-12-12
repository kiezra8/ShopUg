import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { GOOGLE_SITE_VERIFICATION, SITE_DESCRIPTION, SITE_NAME, SITE_URL, SUPPORT_EMAIL } from "@/lib/site";
import { CartProvider } from "@/context/CartContext";
import { WishlistProvider } from "@/context/WishlistContext";
import { AuthProvider } from "@/context/AuthContext";
import { LanguageProvider } from "@/context/LanguageContext";
import { ProductsProvider } from "@/context/ProductsContext";
import { SiteContentProvider } from "@/context/SiteContentContext";
import { AppSplash } from "@/components/layout/AppSplash";
import { MessageNotifier } from "@/components/layout/MessageNotifier";
import { ChatUnreadProvider } from "@/context/ChatUnreadContext";
import { BottomPrompts } from "@/components/layout/BottomPrompts";
import { ServiceWorkerRegister } from "@/components/layout/ServiceWorkerRegister";
import { IOSViewportFix } from "@/components/layout/IOSViewportFix";
import { NativeAppBridge } from "@/components/layout/NativeAppBridge";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#008751",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  // Android: the page shrinks when the keyboard opens (instead of being pushed up)
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  // Installable app (iPhone home screen)
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
  referrer: "no-referrer",
  title: {
    default: "ShopUg — Buy Made in Uganda Products Online | Mobile Money & Delivery",
    template: "%s | ShopUg",
  },
  description: SITE_DESCRIPTION,
  keywords: [
    "ShopUg",
    "Made in Uganda",
    "online shopping Uganda",
    "Uganda online shop",
    "buy Ugandan products",
    "Kampala online shopping",
    "Ugandan coffee",
    "kitenge",
    "Ugandan crafts",
    "Rwenzori honey",
    "mobile money shopping",
  ],
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "shopping",
  openGraph: {
    title: "ShopUg — Made in Uganda Marketplace",
    description: "Everything Ugandan, in one marketplace. Authentic products direct from local farmers, artisans and manufacturers.",
    url: "/",
    siteName: SITE_NAME,
    locale: "en_UG",
    type: "website",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "ShopUg — Made in Uganda Marketplace" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "ShopUg — Made in Uganda Marketplace",
    description: "Authentic Ugandan products. Pay with Mobile Money. Live delivery tracking.",
    images: ["/og-image.png"],
  },
  // Icons under their own names (changing the file name makes Google fetch the new picture)
  icons: {
    icon: [
      { url: "/shopug-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/shopug-icon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/shopug-icon-48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: [{ url: "/shopug-apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/manifest.json",
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  ...(GOOGLE_SITE_VERIFICATION ? { verification: { google: GOOGLE_SITE_VERIFICATION } } : {}),
};

// Tells Google who ShopUg is and enables the search box in Google results
const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/icon-512.png`,
      description: SITE_DESCRIPTION,
      areaServed: { "@type": "Country", name: "Uganda" },
      ...(SUPPORT_EMAIL ? { email: SUPPORT_EMAIL } : {}),
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      alternateName: ["Shop UG", "ShopUg Uganda"],
      url: SITE_URL,
      inLanguage: "en-UG",
      publisher: { "@id": `${SITE_URL}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="antialiased min-h-screen bg-white text-gray-900 font-sans">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }} />
        <LanguageProvider>
          <AuthProvider>
            <ProductsProvider>
              <SiteContentProvider>
                <WishlistProvider>
                  <CartProvider>
                    <ChatUnreadProvider>
                      <AppSplash />
                      <MessageNotifier />
                      <BottomPrompts />
                      <ServiceWorkerRegister />
                      <IOSViewportFix />
                      <NativeAppBridge />
                      {children}
                    </ChatUnreadProvider>
                  </CartProvider>
                </WishlistProvider>
              </SiteContentProvider>
            </ProductsProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
