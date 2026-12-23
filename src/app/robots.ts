import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

// Private screens (accounts, admin, chat, riders, orders) are kept out of Google
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/account", "/chat", "/rider", "/settings", "/signin", "/track", "/orders", "/cart", "/app-return", "/api/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
