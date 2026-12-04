"use client";

// ShopUg — Search-engine details for one product page: title, description, canonical link,
// social preview, and schema.org Product data (price in UGX, stock, rating) for Google rich results.
// On pre-built pages (/products/<slug>) this is already in the HTML; on the /product?slug=… fallback
// it is set once the product has loaded. The canonical address is always /products/<slug>.

import { useEffect } from "react";
import type { Product } from "@/types/marketplace";
import { SITE_URL } from "@/lib/site";

function setMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = href;
}

export function ProductSeo({ product }: { product: Product }) {
  const url = `${SITE_URL}/products/${encodeURIComponent(product.slug)}`;
  const images = product.images.map((i) => i.image_url).filter(Boolean);
  const description = (product.short_description || product.full_description || `${product.name} — made in Uganda.`)
    .replace(/\s+/g, " ")
    .slice(0, 160);

  useEffect(() => {
    document.title = `${product.name} — UGX ${product.price_ugx.toLocaleString("en-US")} | ShopUg`;
    setMeta("name", "description", description);
    setCanonical(url);
    setMeta("property", "og:title", `${product.name} | ShopUg`);
    setMeta("property", "og:description", description);
    setMeta("property", "og:url", url);
    setMeta("property", "og:type", "product");
    if (images[0]) {
      setMeta("property", "og:image", images[0]);
      setMeta("name", "twitter:image", images[0]);
    }
  }, [product.name, product.price_ugx, description, url, images[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description,
    sku: product.sku || product.id,
    image: images.slice(0, 5),
    brand: { "@type": "Brand", name: product.manufacturer || "ShopUg" },
    category: product.category_name,
    countryOfOrigin: "UG",
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "UGX",
      price: product.price_ugx,
      availability: product.inventory_quantity > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: "ShopUg" },
    },
    ...(product.review_count > 0 && product.rating > 0
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: product.review_count } }
      : {}),
  };

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />;
}
