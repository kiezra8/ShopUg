import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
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
  metadataBase: new URL("https://miu.ug"),
  applicationName: "ShopUg",
  // Installable app (iPhone home screen)
  appleWebApp: { capable: true, title: "ShopUg", statusBarStyle: "default" },
  referrer: "no-referrer",
  title: "ShopUg — Made In Uganda | Everything Ugandan, In One Marketplace",
  description:
    "Official digital marketplace dedicated exclusively to authentic Ugandan products. Shop coffee, kitenge fashion, handcrafted crafts, organic produce, footwear, and locally manufactured goods nationwide.",
  keywords: [
    "Made In Uganda",
    "ShopUg",
    "Uganda marketplace",
    "Buy Ugandan",
    "Ugandan coffee",
    "Kitenge",
    "Ugandan fashion",
    "Kampala crafts",
    "Rwenzori honey",
    "Ugandan electronics",
  ],
  authors: [{ name: "ShopUg Ltd" }],
  openGraph: {
    title: "ShopUg — Made In Uganda Marketplace",
    description: "Everything Ugandan, in one marketplace. Authentic products directly from local farmers, artisans, and manufacturers.",
    url: "https://miu.ug",
    siteName: "ShopUg Marketplace",
    locale: "en_UG",
    type: "website",
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "ShopUg — Made In Uganda" }],
  },
  manifest: "/manifest.json",
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="antialiased min-h-screen bg-white text-gray-900 font-sans">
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
