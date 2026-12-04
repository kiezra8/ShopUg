import type { Metadata } from "next";
import { CATEGORIES } from "@/lib/data/store";
import { SITE_URL } from "@/lib/site";
import CategoryClient from "./CategoryClient";

export function generateStaticParams() {
  return CATEGORIES.map((cat) => ({
    slug: cat.slug,
  }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const cat = CATEGORIES.find((c) => c.slug === slug);
  if (!cat) return {};
  const title = `${cat.name} — Made in Uganda`;
  const description = `${cat.description} Buy online from Ugandan makers on ShopUg and pay with Mobile Money.`;
  return {
    title,
    description,
    alternates: { canonical: `/categories/${cat.slug}` },
    openGraph: { title: `${title} | ShopUg`, description, url: `/categories/${cat.slug}` },
  };
}

export default async function CategoryProductsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cat = CATEGORIES.find((c) => c.slug === slug);
  const breadcrumbs = cat && {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Categories", item: `${SITE_URL}/categories` },
      { "@type": "ListItem", position: 3, name: cat.name, item: `${SITE_URL}/categories/${cat.slug}` },
    ],
  };
  return (
    <>
      {breadcrumbs && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs) }} />}
      <CategoryClient />
    </>
  );
}
