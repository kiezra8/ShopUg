// ShopUg — Pre-built product pages (/products/<slug>), one per active product, made at each deploy.
// The HTML already contains the product's name, photos, price, description and Google product
// data, so search engines see everything without running JavaScript. The page then comes alive
// with live prices and stock like the rest of the app.
// Products added after the last deploy are handled by public/products/404.html → /product?slug=…

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildTimeProducts } from "@/lib/data/buildCatalog";
import { SITE_URL } from "@/lib/site";
import { CATEGORIES } from "@/lib/data/store";
import ProductDetailClient from "@/app/product/ProductDetailClient";

export const dynamicParams = false;

const PLACEHOLDER = "__none"; // static export needs at least one page, even with an empty catalogue

export async function generateStaticParams() {
  const products = await buildTimeProducts();
  return products.length ? products.map((p) => ({ slug: p.slug })) : [{ slug: PLACEHOLDER }];
}

async function findProduct(slug: string) {
  return (await buildTimeProducts()).find((p) => p.slug === slug);
}

function describe(p: { short_description: string; full_description: string; name: string }): string {
  return (p.short_description || p.full_description || `${p.name} — made in Uganda.`).replace(/\s+/g, " ").trim().slice(0, 155);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await findProduct(slug);
  if (!product) return { robots: { index: false } };
  const price = `UGX ${product.price_ugx.toLocaleString("en-US")}`;
  const title = `${product.name} — ${price}`;
  const description = describe(product);
  const image = product.images[0]?.image_url;
  const path = `/products/${product.slug}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: `${product.name} | ShopUg`,
      description,
      url: path,
      type: "website",
      ...(image ? { images: [{ url: image, alt: product.images[0]?.alt_text || product.name }] } : {}),
    },
    twitter: { card: "summary_large_image", title: `${product.name} | ShopUg`, description, ...(image ? { images: [image] } : {}) },
    other: { "product:price:amount": String(product.price_ugx), "product:price:currency": "UGX" },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await findProduct(slug);
  if (!product) notFound();

  const category = CATEGORIES.find((c) => c.id === product.category_id);
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      ...(category
        ? [{ "@type": "ListItem", position: 2, name: category.name, item: `${SITE_URL}/categories/${category.slug}` }]
        : []),
      { "@type": "ListItem", position: category ? 3 : 2, name: product.name, item: `${SITE_URL}/products/${product.slug}` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs) }} />
      <ProductDetailClient slug={product.slug} initialProduct={product} />
    </>
  );
}
