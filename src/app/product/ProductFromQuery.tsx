"use client";

// /product?slug=… — fallback for products added since the last deploy (and inside the phone app).
// Pre-built pages live at /products/<slug>.

import { useSearchParams } from "next/navigation";
import ProductDetailClient from "./ProductDetailClient";

export default function ProductFromQuery() {
  const slug = useSearchParams().get("slug") || "";
  return <ProductDetailClient slug={slug} />;
}
