// ShopUg — Site address and contact settings, in one place.
//
// Set these in Cloudflare Pages → Settings → Variables (Production), then redeploy:
//   NEXT_PUBLIC_SITE_URL                 https://your-domain   (once your domain is connected)
//   NEXT_PUBLIC_SUPPORT_EMAIL            support@your-domain
//   NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION the code from Google Search Console (HTML tag method)
//
// Until NEXT_PUBLIC_SITE_URL is set, the site uses its Cloudflare Pages address
// (https://<project>.pages.dev), worked out from Cloudflare's build variable CF_PAGES_URL.

function pagesProductionUrl(): string | null {
  const preview = process.env.CF_PAGES_URL; // e.g. https://a1b2c3d4.shopug.pages.dev
  if (!preview) return null;
  try {
    const host = new URL(preview).hostname.split(".");
    // <hash>.<project>.pages.dev → <project>.pages.dev
    return host.length > 3 ? `https://${host.slice(1).join(".")}` : `https://${host.join(".")}`;
  } catch {
    return null;
  }
}

/** Public address of the website, without a trailing slash (used at build time) */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || pagesProductionUrl() || "http://localhost:3000").replace(/\/+$/, "");

export const SITE_NAME = "ShopUg";
export const SITE_TAGLINE = "Made In Uganda Marketplace";
export const SITE_DESCRIPTION =
  "Shop authentic Made in Uganda products on ShopUg — coffee, honey, kitenge fashion, crafts, shoes, bags and more, direct from Ugandan farmers, artisans and manufacturers. Pay with MTN Mobile Money or Airtel Money and track your delivery live.";

/** Customer support email (empty until set — pages then point people to the in-app chat) */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "";

export const GOOGLE_SITE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || "";
