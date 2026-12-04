import { Suspense } from "react";
import ProductFromQuery from "./ProductFromQuery";

export default function ProductDetailPage() {
  return (
    <Suspense fallback={null}>
      <ProductFromQuery />
    </Suspense>
  );
}
