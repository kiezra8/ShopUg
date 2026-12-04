"use client";

// ShopUg — Live product catalogue from Supabase.
// Starts with the last catalogue seen on this device (empty on first visit), then loads the
// real catalogue from the database. No product data or images are bundled with the app. Admin edits appear after a refresh().

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Product } from "@/types/marketplace";
import { fetchProducts } from "@/lib/data/productService";
import { isSupabaseConfigured } from "@/lib/supabase/client";

const CACHE_KEY = "miu_products_cache_v1";

interface ProductsContextType {
  /** Products shoppers can see (active only) */
  products: Product[];
  /** True until the database has answered at least once */
  loading: boolean;
  /** Set when the database couldn't be reached — the last cached catalogue is shown instead */
  error: string | null;
  refresh: () => Promise<void>;
  getBySlug: (slug: string) => Product | undefined;
}

const ProductsContext = createContext<ProductsContextType | undefined>(undefined);

export function ProductsProvider({ children }: { children: React.ReactNode }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const list = await fetchProducts();
      setProducts(list);
      setError(null);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(list));
      } catch {
        // storage full / blocked
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load products");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const list = JSON.parse(cached);
        if (Array.isArray(list) && list.length) {
          setProducts(list);
          setLoading(false); // show the saved catalogue instantly; fresh data replaces it quietly
        }
      }
    } catch {
      // ignore
    }
    refresh();
  }, [refresh]);

  // Shoppers only ever see active products (the admin's fetch also returns drafts)
  const visible = useMemo(() => products.filter((p) => p.status === "active"), [products]);
  const getBySlug = useCallback((slug: string) => products.find((p) => p.slug === slug), [products]);

  return (
    <ProductsContext.Provider value={{ products: visible, loading, error, refresh, getBySlug }}>
      {children}
    </ProductsContext.Provider>
  );
}

export function useProducts(): ProductsContextType {
  const ctx = useContext(ProductsContext);
  if (!ctx) throw new Error("useProducts must be used within a ProductsProvider");
  return ctx;
}
