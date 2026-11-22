// UG Made — Product photo views
// Every product page shows 5 views so shoppers can understand what they are buying.
// The admin uploads 5 photos (front, back, left, right, close-up). When a listing
// has fewer, the missing slots are filled with zoomed crops of the main photo so the
// gallery still offers a closer look at texture and edges.

import { Product, ProductImageAngle } from "@/types/marketplace";

export const REQUIRED_PRODUCT_VIEWS = 5;

export const ANGLE_LABELS: Record<ProductImageAngle, string> = {
  front: "Front",
  back: "Back",
  left: "Left side",
  right: "Right side",
  top: "Top",
  detail: "Close-up",
  in_use: "In use",
};

/** Order of the 5 photo angles */
export const PHOTO_ANGLES: ProductImageAngle[] = ["front", "back", "left", "right", "detail"];

export interface ProductView {
  id: string;
  image_url: string;
  alt_text: string;
  label: string;
  /** CSS transform-origin / focal point for derived crops */
  focus: string;
  zoom: number;
  /** True when this view is a zoomed crop of another photo, not a separate photo */
  isCrop: boolean;
}

const CROP_VIEWS = [
  { label: "Close-up", focus: "50% 50%", zoom: 1.9 },
  { label: "Left detail", focus: "0% 50%", zoom: 1.7 },
  { label: "Right detail", focus: "100% 50%", zoom: 1.7 },
  { label: "Top detail", focus: "50% 0%", zoom: 1.7 },
  { label: "Bottom detail", focus: "50% 100%", zoom: 1.7 },
];

export function getProductViews(product: Pick<Product, "images" | "name">): ProductView[] {
  const photos = (product.images || []).filter((img) => img.image_url);
  const sorted = [...photos].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));

  const views: ProductView[] = sorted.slice(0, REQUIRED_PRODUCT_VIEWS).map((img, i) => ({
    id: img.id || `photo-${i}`,
    image_url: img.image_url,
    alt_text: img.alt_text || product.name,
    label: img.angle ? ANGLE_LABELS[img.angle] : i === 0 ? "Front" : `Photo ${i + 1}`,
    focus: "50% 50%",
    zoom: 1,
    isCrop: false,
  }));

  // No photo at all → empty URL; the gallery shows a placeholder
  const base = sorted[0]?.image_url || "";
  let c = 0;
  while (views.length < REQUIRED_PRODUCT_VIEWS) {
    const crop = CROP_VIEWS[c++ % CROP_VIEWS.length];
    views.push({
      id: `crop-${c}`,
      image_url: base,
      alt_text: `${product.name} — ${crop.label.toLowerCase()}`,
      label: crop.label,
      focus: crop.focus,
      zoom: crop.zoom,
      isCrop: true,
    });
  }
  return views;
}
