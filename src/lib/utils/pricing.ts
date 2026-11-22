// UG Made — Retail vs wholesale pricing
import { Product, PurchaseType } from "@/types/marketplace";

/** Default wholesale terms when the admin hasn't set custom ones */
export const DEFAULT_WHOLESALE_MIN_QTY = 10;
export const DEFAULT_WHOLESALE_DISCOUNT = 0.15;

export interface WholesaleTerms {
  available: boolean;
  minQty: number;
  unitPrice: number;
  savingsPercent: number;
}

export function getWholesaleTerms(product: Product): WholesaleTerms {
  const minQty = product.wholesale_min_qty ?? DEFAULT_WHOLESALE_MIN_QTY;
  const unitPrice =
    product.wholesale_price_ugx ?? Math.round((product.price_ugx * (1 - DEFAULT_WHOLESALE_DISCOUNT)) / 100) * 100;
  return {
    available: product.inventory_quantity >= minQty && unitPrice < product.price_ugx,
    minQty,
    unitPrice,
    savingsPercent: Math.round((1 - unitPrice / product.price_ugx) * 100),
  };
}

export function unitPriceFor(product: Product, type: PurchaseType = "retail"): number {
  if (type === "wholesale") {
    const terms = getWholesaleTerms(product);
    if (terms.available) return terms.unitPrice;
  }
  return product.price_ugx;
}

export function minQtyFor(product: Product, type: PurchaseType = "retail"): number {
  return type === "wholesale" ? getWholesaleTerms(product).minQty : 1;
}
