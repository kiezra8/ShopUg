// ShopUg — Site address and contact settings, in one place.
//
// The site lives at https://shopug.app. Optional overrides in Cloudflare Pages → Settings → Variables:
//   NEXT_PUBLIC_SITE_URL                 another address (e.g. for a test copy)
//   NEXT_PUBLIC_SUPPORT_EMAIL            support@shopug.app (once Email Routing is set up)
//   NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION code from Google Search Console (only for the "HTML tag" method)

/** Public address of the website, without a trailing slash */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://shopug.app").replace(/\/+$/, "");

export const SITE_NAME = "ShopUg";
export const SITE_TAGLINE = "Made In Uganda Marketplace";
export const SITE_DESCRIPTION =
  "Shop authentic Made in Uganda products on ShopUg — coffee, honey, kitenge fashion, crafts, shoes, bags and more, direct from Ugandan farmers, artisans and manufacturers. Pay with MTN Mobile Money or Airtel Money and track your delivery live.";

/** Customer support email (empty until set — pages then point people to the in-app chat) */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "";

export const GOOGLE_SITE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || "";
