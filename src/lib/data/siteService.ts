// UG Made — Carousel slides & site images in Supabase (tables hero_slides, site_images; bucket site-images)
// Everyone can read; only the admin can change (enforced by RLS + storage policies).

import { createClient } from "@/lib/supabase/client";
import { HeroSlide } from "@/types/marketplace";
import { prepareImageForUpload } from "@/lib/utils/imageFile";

export interface SiteImage {
  key: string;
  label: string;
  image_url: string;
  storage_path?: string;
}

/** Keys for site images */
export const siteImageKey = {
  category: (id: string) => `category:${id}`,
  subcategory: (id: string) => `subcategory:${id}`,
  supportAvatar: "support_avatar",
};

const BUCKET = "site-images";

export async function fetchHeroSlides(): Promise<HeroSlide[]> {
  const { data, error } = await createClient()
    .from("hero_slides")
    .select("id, title, subtitle, badge_text, link_url, image_url, storage_path, position, is_active")
    .order("position", { ascending: true });
  if (error) throw error;
  return (data || []).map((r) => ({ ...r, storage_path: r.storage_path || undefined })) as HeroSlide[];
}

export async function fetchSiteImages(): Promise<SiteImage[]> {
  const { data, error } = await createClient().from("site_images").select("key, label, image_url, storage_path");
  if (error) throw error;
  return (data || []).map((r) => ({ ...r, storage_path: r.storage_path || undefined })) as SiteImage[];
}

export async function saveHeroSlide(slide: Partial<HeroSlide> & { image_url: string }): Promise<HeroSlide> {
  const row = {
    ...(slide.id ? { id: slide.id } : {}),
    title: slide.title ?? "",
    subtitle: slide.subtitle ?? "",
    badge_text: slide.badge_text ?? "",
    link_url: slide.link_url ?? "",
    image_url: slide.image_url,
    storage_path: slide.storage_path ?? null,
    position: slide.position ?? 0,
    is_active: slide.is_active ?? true,
  };
  const { data, error } = await createClient().from("hero_slides").upsert(row).select().single();
  if (error) throw error;
  return { ...data, storage_path: data.storage_path || undefined } as HeroSlide;
}

export async function deleteHeroSlide(slide: HeroSlide): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("hero_slides").delete().eq("id", slide.id);
  if (error) throw error;
  if (slide.storage_path) await supabase.storage.from(BUCKET).remove([slide.storage_path]);
}

/** Save the new order of slides */
export async function reorderHeroSlides(ids: string[]): Promise<void> {
  const supabase = createClient();
  const results = await Promise.all(ids.map((id, position) => supabase.from("hero_slides").update({ position }).eq("id", id)));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

export async function setSiteImage(img: SiteImage, previousPath?: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("site_images")
    .upsert({ key: img.key, label: img.label, image_url: img.image_url, storage_path: img.storage_path ?? null });
  if (error) throw error;
  if (previousPath && previousPath !== img.storage_path) await supabase.storage.from(BUCKET).remove([previousPath]);
}

export async function clearSiteImage(img: SiteImage): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("site_images").delete().eq("key", img.key);
  if (error) throw error;
  if (img.storage_path) await supabase.storage.from(BUCKET).remove([img.storage_path]);
}

/** Upload a picture to the site-images bucket (admin only) */
export async function uploadSiteImage(picked: File, folder: "hero" | "categories" | "site"): Promise<{ url: string; path: string }> {
  // Carousel photos are kept larger so they stay sharp across the full width
  const file = await prepareImageForUpload(picked, folder === "hero" ? 2000 : 1200);
  const supabase = createClient();
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (error) throw error;
  return { url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, path };
}

export async function removeSiteImageFile(path: string): Promise<void> {
  await createClient().storage.from(BUCKET).remove([path]);
}
