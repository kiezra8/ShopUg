"use client";

// ShopUg — Carousel slides and site pictures from Supabase (no image URLs live in the app code).

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { HeroSlide } from "@/types/marketplace";
import { fetchHeroSlides, fetchSiteImages, SiteImage } from "@/lib/data/siteService";
import { isSupabaseConfigured } from "@/lib/supabase/client";

const CACHE_KEY = "miu_site_content_v1";

interface SiteContentContextType {
  /** Active slides, in order */
  heroSlides: HeroSlide[];
  /** Every site picture (admin editor) */
  siteImages: SiteImage[];
  /** Picture URL for a site image key, if the admin has set one */
  imageFor: (key: string) => string | undefined;
  loading: boolean;
  refresh: () => Promise<void>;
}

const SiteContentContext = createContext<SiteContentContextType | undefined>(undefined);

export function SiteContentProvider({ children }: { children: React.ReactNode }) {
  const [slides, setSlides] = useState<HeroSlide[]>([]);
  const [images, setImages] = useState<SiteImage[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const [s, i] = await Promise.all([fetchHeroSlides(), fetchSiteImages()]);
      setSlides(s);
      setImages(i);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ slides: s, images: i }));
      } catch {
        // ignore
      }
    } catch {
      // keep cached content
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (cached) {
        setSlides(cached.slides || []);
        setImages(cached.images || []);
        setLoading(false); // open instantly with the saved banners; fresh ones replace them quietly
      }
    } catch {
      // ignore
    }
    refresh();
  }, [refresh]);

  const map = useMemo(() => new Map(images.map((i) => [i.key, i.image_url])), [images]);
  const imageFor = useCallback((key: string) => map.get(key), [map]);
  const heroSlides = useMemo(() => slides.filter((s) => s.is_active), [slides]);

  return (
    <SiteContentContext.Provider value={{ heroSlides, siteImages: images, imageFor, loading, refresh }}>
      {children}
    </SiteContentContext.Provider>
  );
}

export function useSiteContent(): SiteContentContextType {
  const ctx = useContext(SiteContentContext);
  if (!ctx) throw new Error("useSiteContent must be used within a SiteContentProvider");
  return ctx;
}
