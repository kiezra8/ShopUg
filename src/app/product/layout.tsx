import type { Metadata } from "next";

// Each product sets its own title, description, canonical link and product data on the page itself
export const metadata: Metadata = {
  title: "Made in Uganda Product",
};

export default function ProductLayout({ children }: { children: React.ReactNode }) {
  return children;
}
