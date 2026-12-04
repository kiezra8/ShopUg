import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Help & Support",
  description: "Get help with ShopUg orders, Mobile Money payments, delivery and returns. Chat with our team or read the FAQs.",
  alternates: { canonical: "/support" },
};

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
