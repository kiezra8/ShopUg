import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Shop by Category — Made in Uganda Products",
  description:
    "Browse authentic Ugandan products by category: fashion & kitenge, bags, arts & crafts, coffee, honey & food, beauty, home & living, electronics, farm produce, footwear and books.",
  alternates: { canonical: "/categories" },
};

export default function CategoriesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
