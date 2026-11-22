"use client";

// UG Made — Admin editor for the home carousel, category & subcategory pictures and the support photo.
// Pictures are uploaded to the Supabase "site-images" bucket; nothing is hard-coded in the app.

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Upload, ArrowUp, ArrowDown, Loader2, Save, ImageIcon, Eye, EyeOff, ChevronDown, AlertCircle } from "lucide-react";
import { HeroSlide } from "@/types/marketplace";
import { CATEGORIES } from "@/lib/data/store";
import {
  clearSiteImage,
  deleteHeroSlide,
  fetchHeroSlides,
  fetchSiteImages,
  removeSiteImageFile,
  reorderHeroSlides,
  saveHeroSlide,
  setSiteImage,
  SiteImage,
  siteImageKey,
  uploadSiteImage,
} from "@/lib/data/siteService";
import { useSiteContent } from "@/context/SiteContentContext";

const input = "w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:border-emerald-700 bg-white";

function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message || e);
  if (/row-level security|permission denied|Unauthorized/i.test(msg)) return "Only the admin account can change pictures.";
  if (/does not exist|schema cache|Bucket not found/i.test(msg)) return "Run the Supabase setup SQL first (supabase/setup_all.sql).";
  return msg;
}

/** Small square preview */
function Thumb({ url, className = "w-16 h-16" }: { url?: string; className?: string }) {
  return (
    <div className={`${className} shrink-0 rounded-lg overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="w-full h-full object-cover" />
      ) : (
        <ImageIcon size={18} className="text-gray-400" />
      )}
    </div>
  );
}

/** "Upload" button that hands back the chosen file */
function UploadButton({ busy, onFile, label = "Upload" }: { busy: boolean; onFile: (f: File) => void; label?: string }) {
  return (
    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-700 text-emerald-800 text-[11px] font-bold cursor-pointer hover:bg-emerald-50 shrink-0">
      {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
      {label}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </label>
  );
}

// ───────────────────────────── Carousel ─────────────────────────────

type DraftSlide = HeroSlide & { dirty?: boolean; isNew?: boolean };

function CarouselManager({ onChanged }: { onChanged: () => void }) {
  const [slides, setSlides] = useState<DraftSlide[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSlides(await fetchHeroSlides());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const update = (id: string, patch: Partial<DraftSlide>) =>
    setSlides((list) => list.map((s) => (s.id === id ? { ...s, ...patch, dirty: true } : s)));

  const addSlide = () =>
    setSlides((list) => [
      ...list,
      {
        id: `new-${Date.now()}`,
        title: "",
        subtitle: "",
        badge_text: "",
        link_url: "",
        image_url: "",
        position: list.length,
        is_active: true,
        dirty: true,
        isNew: true,
      },
    ]);

  const upload = async (slide: DraftSlide, file: File) => {
    setBusyId(slide.id);
    setError(null);
    try {
      const { url, path } = await uploadSiteImage(file, "hero");
      if (slide.isNew) {
        // New slides are saved with the "Save new slide" button
        if (slide.storage_path) await removeSiteImageFile(slide.storage_path);
        update(slide.id, { image_url: url, storage_path: path });
      } else {
        // Existing slides: save the new picture right away, then delete the old uploaded file
        await saveHeroSlide({ ...slide, image_url: url, storage_path: path });
        if (slide.storage_path) await removeSiteImageFile(slide.storage_path);
        setSlides((list) => list.map((s) => (s.id === slide.id ? { ...s, image_url: url, storage_path: path } : s)));
        onChanged();
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const save = async (slide: DraftSlide) => {
    if (!slide.image_url) return setError("Upload a picture for the slide first.");
    setBusyId(slide.id);
    setError(null);
    try {
      const { isNew, dirty, ...data } = slide;
      void dirty;
      const saved = await saveHeroSlide({ ...data, id: isNew ? undefined : data.id, position: slides.findIndex((s) => s.id === slide.id) });
      setSlides((list) => list.map((s) => (s.id === slide.id ? saved : s)));
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (slide: DraftSlide) => {
    if (!confirm("Delete this slide?")) return;
    setBusyId(slide.id);
    try {
      if (slide.isNew) {
        if (slide.storage_path) await removeSiteImageFile(slide.storage_path);
      } else {
        await deleteHeroSlide(slide);
      }
      setSlides((list) => list.filter((s) => s.id !== slide.id));
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const move = async (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[i], next[j]] = [next[j], next[i]];
    setSlides(next);
    const saved = next.filter((s) => !s.isNew).map((s) => s.id);
    try {
      await reorderHeroSlides(saved);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-base font-black text-gray-900">Home carousel</h2>
        <button onClick={addSlide} className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-black flex items-center gap-1">
          <Plus size={14} /> Add slide
        </button>
      </div>
      <p className="text-[11px] text-gray-500 mb-4">The banner takes the shape of each photo, so photos fill it without being cut. Wide (landscape) photos look best on phones and computers; very tall photos are limited to most of the screen height. Hidden slides stay saved but aren&apos;t shown.</p>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5 mb-3 flex items-center gap-1.5">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-8 text-gray-400">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : slides.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-8">No slides yet — the carousel is hidden until you add one.</p>
      ) : (
        <ul className="space-y-3">
          {slides.map((slide, i) => (
            <li key={slide.id} className={`border rounded-xl p-3 ${slide.is_active ? "border-gray-200" : "border-dashed border-gray-300 bg-gray-50"}`}>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex sm:flex-col items-center gap-2">
                  <Thumb url={slide.image_url} className="w-32 h-16 sm:w-40 sm:h-20" />
                  <UploadButton busy={busyId === slide.id} onFile={(f) => upload(slide, f)} label={slide.image_url ? "Replace" : "Upload"} />
                </div>
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input className={input} value={slide.title} onChange={(e) => update(slide.id, { title: e.target.value })} placeholder="Title" />
                  <input className={input} value={slide.badge_text} onChange={(e) => update(slide.id, { badge_text: e.target.value })} placeholder="Badge (e.g. 100% Authentic)" />
                  <input className={`${input} sm:col-span-2`} value={slide.subtitle} onChange={(e) => update(slide.id, { subtitle: e.target.value })} placeholder="Subtitle" />
                  <input
                    className={`${input} sm:col-span-2`}
                    value={slide.link_url}
                    onChange={(e) => update(slide.id, { link_url: e.target.value })}
                    placeholder="Link when tapped (optional), e.g. /categories/food-beverages"
                  />
                </div>
                <div className="flex sm:flex-col gap-1.5 justify-end">
                  <button onClick={() => move(i, -1)} className="p-1.5 rounded-md border border-gray-300 hover:bg-gray-50" aria-label="Move up">
                    <ArrowUp size={14} />
                  </button>
                  <button onClick={() => move(i, 1)} className="p-1.5 rounded-md border border-gray-300 hover:bg-gray-50" aria-label="Move down">
                    <ArrowDown size={14} />
                  </button>
                  <button
                    onClick={() => update(slide.id, { is_active: !slide.is_active })}
                    className="p-1.5 rounded-md border border-gray-300 hover:bg-gray-50"
                    aria-label={slide.is_active ? "Hide slide" : "Show slide"}
                    title={slide.is_active ? "Visible — click to hide" : "Hidden — click to show"}
                  >
                    {slide.is_active ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <button onClick={() => remove(slide)} className="p-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50" aria-label="Delete slide">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {slide.dirty && (
                <div className="flex justify-end mt-2">
                  <button
                    onClick={() => save(slide)}
                    disabled={busyId === slide.id}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-lg text-xs font-black flex items-center gap-1"
                  >
                    {busyId === slide.id ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                    {slide.isNew ? "Save new slide" : "Save changes"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ───────────────────────────── Site pictures ─────────────────────────────

function ImageRow({
  label,
  imageKey,
  current,
  folder,
  onSaved,
  onError,
}: {
  label: string;
  imageKey: string;
  current?: SiteImage;
  folder: "categories" | "site";
  onSaved: (img: SiteImage | null) => void;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  const replace = async (file: File) => {
    setBusy(true);
    try {
      const { url, path } = await uploadSiteImage(file, folder);
      const img: SiteImage = { key: imageKey, label, image_url: url, storage_path: path };
      await setSiteImage(img, current?.storage_path);
      onSaved(img);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (!current || !confirm(`Remove the picture for “${label}”?`)) return;
    setBusy(true);
    try {
      await clearSiteImage(current);
      onSaved(null);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3 py-2">
      <Thumb url={current?.image_url} className="w-12 h-12" />
      <span className="flex-1 min-w-0 text-xs font-semibold text-gray-800 truncate">{label}</span>
      <UploadButton busy={busy} onFile={replace} label={current ? "Replace" : "Upload"} />
      {current && (
        <button onClick={clear} disabled={busy} className="p-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50" aria-label={`Remove picture for ${label}`}>
          <Trash2 size={13} />
        </button>
      )}
    </div>
  );
}

function SiteImagesManager({ onChanged }: { onChanged: () => void }) {
  const [images, setImages] = useState<Map<string, SiteImage>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(CATEGORIES[0]?.id || null);

  useEffect(() => {
    fetchSiteImages()
      .then((list) => setImages(new Map(list.map((i) => [i.key, i]))))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, []);

  const saved = (key: string) => (img: SiteImage | null) => {
    setImages((m) => {
      const next = new Map(m);
      if (img) next.set(key, img);
      else next.delete(key);
      return next;
    });
    setError(null);
    onChanged();
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs">
      <h2 className="text-base font-black text-gray-900 mb-1">Category &amp; subcategory pictures</h2>
      <p className="text-[11px] text-gray-500 mb-4">Square photos work best. Categories without a picture show a plain placeholder.</p>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5 mb-3 flex items-center gap-1.5">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-8 text-gray-400">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {CATEGORIES.map((cat) => {
            const isOpen = open === cat.id;
            const key = siteImageKey.category(cat.id);
            return (
              <div key={cat.id} className="py-1">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <ImageRow label={cat.name} imageKey={key} current={images.get(key)} folder="categories" onSaved={saved(key)} onError={setError} />
                  </div>
                  <button
                    onClick={() => setOpen(isOpen ? null : cat.id)}
                    className="text-[11px] font-bold text-gray-500 hover:text-gray-900 flex items-center gap-0.5 shrink-0"
                    aria-expanded={isOpen}
                  >
                    {cat.subcategories.length} subcategories <ChevronDown size={13} className={isOpen ? "rotate-180 transition" : "transition"} />
                  </button>
                </div>
                {isOpen && (
                  <div className="ml-6 pl-3 border-l-2 border-emerald-100 divide-y divide-gray-50">
                    {cat.subcategories.map((sub) => {
                      const sk = siteImageKey.subcategory(sub.id);
                      return (
                        <ImageRow key={sub.id} label={sub.name} imageKey={sk} current={images.get(sk)} folder="categories" onSaved={saved(sk)} onError={setError} />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          <div className="pt-3">
            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Chat</p>
            <ImageRow
              label="Support desk photo (chat)"
              imageKey={siteImageKey.supportAvatar}
              current={images.get(siteImageKey.supportAvatar)}
              folder="site"
              onSaved={saved(siteImageKey.supportAvatar)}
              onError={setError}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function SiteContentManager() {
  const { refresh } = useSiteContent();
  return (
    <div className="space-y-6">
      <CarouselManager onChanged={refresh} />
      <SiteImagesManager onChanged={refresh} />
    </div>
  );
}
