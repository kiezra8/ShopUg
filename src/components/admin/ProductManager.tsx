"use client";

// UG Made — Admin product manager
// The admin creates, edits and deletes every product: details, prices, wholesale terms, stock,
// promotions, origin, photos (uploaded to Supabase Storage), variants, specifications and local names.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Upload,
  ArrowUp,
  ArrowDown,
  Loader2,
  Search,
  ImageIcon,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { Product, ProductImage, ProductImageAngle, ProductVariant, ProductVerificationBadge } from "@/types/marketplace";
import { CATEGORIES, UGANDAN_DISTRICTS } from "@/lib/data/store";
import { APP_LANGUAGES } from "@/lib/i18n/languages";
import { ANGLE_LABELS, PHOTO_ANGLES } from "@/lib/utils/productViews";
import { DEFAULT_WHOLESALE_DISCOUNT, DEFAULT_WHOLESALE_MIN_QTY } from "@/lib/utils/pricing";
import { formatUGX } from "@/lib/utils/formatters";
import {
  deleteProduct,
  fetchProducts,
  removeProductImageFile,
  saveProduct,
  slugify,
  uploadProductImage,
} from "@/lib/data/productService";
import { useProducts } from "@/context/ProductsContext";

const BADGES: { id: ProductVerificationBadge; label: string }[] = [
  { id: "verified_made_in_uganda", label: "Verified Made in Uganda" },
  { id: "locally_grown", label: "100% Locally Grown" },
  { id: "locally_manufactured", label: "Locally Manufactured" },
  { id: "handcrafted", label: "Handcrafted" },
  { id: "locally_processed", label: "Locally Processed" },
  { id: "locally_assembled", label: "Locally Assembled" },
  { id: "standard", label: "Standard" },
];

const STATUSES: { id: Product["status"]; label: string }[] = [
  { id: "active", label: "Active (visible to shoppers)" },
  { id: "draft", label: "Draft (hidden)" },
  { id: "pending", label: "Pending (hidden)" },
  { id: "rejected", label: "Rejected (hidden)" },
];

const VARIANT_TYPES: ProductVariant["type"][] = ["color", "size", "material", "pack_size"];

function emptyProduct(): Product {
  const cat = CATEGORIES[0];
  return {
    id: "",
    slug: "",
    name: "",
    manufacturer: "",
    category_id: cat.id,
    subcategory_id: cat.subcategories[0]?.id || "",
    category_name: cat.name,
    subcategory_name: cat.subcategories[0]?.name,
    short_description: "",
    full_description: "",
    price_ugx: 0,
    inventory_quantity: 0,
    sku: "",
    is_featured: false,
    is_trending: false,
    is_flash_sale: false,
    verification_badge: "verified_made_in_uganda",
    production_location: "",
    district: "Kampala",
    status: "active",
    rating: 0,
    review_count: 0,
    sales_count: 0,
    images: PHOTO_ANGLES.map((angle, i) => ({ id: `new-${i}`, image_url: "", alt_text: "", is_primary: i === 0, angle })),
    variants: [],
    specifications: {},
    local_names: {},
    created_at: new Date().toISOString(),
  };
}

function friendlySaveError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message || e);
  if (/duplicate key.*slug|products_slug_key/i.test(msg)) return "Another product already uses this URL slug. Change the slug.";
  if (/row-level security|permission denied/i.test(msg)) return "Only the admin account can change products. Sign in as admin.";
  if (/relation .* does not exist|schema cache/i.test(msg)) return "Products table not found — run the Supabase migrations first.";
  return msg || "Something went wrong.";
}

/** datetime-local value ↔ ISO */
const toLocalInput = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : undefined);

const input = "w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:border-emerald-700 bg-white";
const label = "block text-[11px] font-bold text-gray-700 mb-1";

// ───────────────────────────── Editor ─────────────────────────────

interface EditorProps {
  initial: Product;
  isNew: boolean;
  onClose: () => void;
  onSaved: (p: Product) => void;
}

function ProductEditor({ initial, isNew, onClose, onSaved }: EditorProps) {
  const [p, setP] = useState<Product>(initial);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [specRows, setSpecRows] = useState<{ k: string; v: string }[]>(
    Object.entries(initial.specifications || {}).map(([k, v]) => ({ k, v }))
  );
  const [localRows, setLocalRows] = useState<{ lang: string; words: string }[]>(
    Object.entries(initial.local_names || {}).map(([lang, words]) => ({ lang, words: words.join(", ") }))
  );
  const [uploading, setUploading] = useState<number | null>(null);
  const [uploadedPaths, setUploadedPaths] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Product>(key: K, value: Product[K]) => setP((prev) => ({ ...prev, [key]: value }));
  const category = CATEGORIES.find((c) => c.id === p.category_id) || CATEGORIES[0];
  const images = p.images || [];
  const variants = p.variants || [];

  const setImages = (next: ProductImage[]) => set("images", next);
  const updateImage = (i: number, patch: Partial<ProductImage>) =>
    setImages(images.map((img, k) => (k === i ? { ...img, ...patch } : img)));
  const moveImage = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= images.length) return;
    const next = [...images];
    [next[i], next[j]] = [next[j], next[i]];
    setImages(next);
  };

  const handleUpload = async (i: number, file?: File) => {
    if (!file) return;
    setError(null);
    setUploading(i);
    try {
      const { url, path } = await uploadProductImage(file);
      setUploadedPaths((list) => [...list, path]);
      updateImage(i, { image_url: url, storage_path: path });
    } catch (e) {
      setError(`Upload failed: ${friendlySaveError(e)}`);
    } finally {
      setUploading(null);
    }
  };

  /** Pick several photos from the gallery at once: fills empty angle slots first, then adds more */
  const handleMultiUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    setUploading(-1);
    let next = [...images];
    try {
      for (const file of Array.from(files)) {
        const { url, path } = await uploadProductImage(file);
        setUploadedPaths((list) => [...list, path]);
        const empty = next.findIndex((img) => !img.image_url);
        if (empty !== -1) next = next.map((img, k) => (k === empty ? { ...img, image_url: url, storage_path: path } : img));
        else next = [...next, { id: `new-${Date.now()}-${next.length}`, image_url: url, storage_path: path, alt_text: "", is_primary: false }];
        setImages(next);
      }
    } catch (e) {
      setError(`Upload failed: ${friendlySaveError(e)}`);
    } finally {
      setUploading(null);
    }
  };

  const cancel = () => {
    // Remove photos uploaded in this session that were never saved
    uploadedPaths.forEach((path) => removeProductImageFile(path).catch(() => {}));
    onClose();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalImages = images.filter((img) => img.image_url.trim());
    if (!p.name.trim()) return setError("Product name is required.");
    if (!(p.price_ugx > 0)) return setError("Price must be more than 0.");
    if (!finalImages.length) return setError("Add at least one photo (5 angles recommended).");
    if (p.compare_at_price_ugx && p.compare_at_price_ugx <= p.price_ugx) {
      return setError("“Was” price must be higher than the selling price (or leave it empty).");
    }
    if (p.wholesale_price_ugx && p.wholesale_price_ugx >= p.price_ugx) {
      return setError("Wholesale price must be lower than the retail price (or leave it empty for the default).");
    }

    const specifications: Record<string, string> = {};
    specRows.forEach(({ k, v }) => k.trim() && v.trim() && (specifications[k.trim()] = v.trim()));
    const local_names: Record<string, string[]> = {};
    localRows.forEach(({ lang, words }) => {
      const list = words.split(",").map((w) => w.trim()).filter(Boolean);
      if (lang && list.length) local_names[lang] = [...(local_names[lang] || []), ...list];
    });

    setSaving(true);
    setError(null);
    try {
      const saved = await saveProduct({
        ...p,
        name: p.name.trim(),
        slug: slugify(p.slug || p.name),
        category_name: category.name,
        subcategory_name: category.subcategories.find((s) => s.id === p.subcategory_id)?.name,
        images: finalImages.map((img) => ({ ...img, alt_text: img.alt_text || `${p.name} — ${img.angle ? ANGLE_LABELS[img.angle] : "photo"}` })),
        specifications,
        local_names,
      });
      // Delete storage files for photos that were removed from the product
      const keep = new Set(finalImages.map((i) => i.storage_path).filter(Boolean));
      [...(initial.images || []).map((i) => i.storage_path), ...uploadedPaths]
        .filter((path): path is string => Boolean(path) && !keep.has(path!))
        .forEach((path) => removeProductImageFile(path).catch(() => {}));
      onSaved(saved);
    } catch (err) {
      setError(friendlySaveError(err));
    } finally {
      setSaving(false);
    }
  };

  const defaultWholesale = p.price_ugx ? Math.round((p.price_ugx * (1 - DEFAULT_WHOLESALE_DISCOUNT)) / 100) * 100 : 0;
  const discount =
    p.compare_at_price_ugx && p.compare_at_price_ugx > p.price_ugx
      ? Math.round((1 - p.price_ugx / p.compare_at_price_ugx) * 100)
      : 0;

  const section = "bg-white border border-gray-200 rounded-xl p-4 space-y-3";
  const h3 = "text-sm font-black text-gray-900";

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-stretch sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true">
      <form onSubmit={handleSave} className="w-full sm:max-w-3xl bg-gray-50 sm:rounded-2xl shadow-2xl flex flex-col max-h-screen sm:max-h-[94vh]">
        <div className="flex items-center justify-between px-5 py-3 bg-white border-b border-gray-200 sm:rounded-t-2xl">
          <h2 className="text-base font-black text-gray-900">{isNew ? "Add product" : `Edit: ${initial.name}`}</h2>
          <button type="button" onClick={cancel} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Basics */}
          <div className={section}>
            <h3 className={h3}>Basic details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="sm:col-span-2">
                <span className={label}>Product name *</span>
                <input
                  className={input}
                  value={p.name}
                  onChange={(e) => {
                    set("name", e.target.value);
                    if (!slugTouched) set("slug", slugify(e.target.value));
                  }}
                  required
                />
              </label>
              <label>
                <span className={label}>URL slug</span>
                <input
                  className={input}
                  value={p.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set("slug", e.target.value);
                  }}
                  placeholder="auto from name"
                />
              </label>
              <label>
                <span className={label}>Manufacturer (company / business name)</span>
                <input className={input} value={p.manufacturer || ""} onChange={(e) => set("manufacturer", e.target.value)} />
              </label>
              <label>
                <span className={label}>Category</span>
                <select
                  className={input}
                  value={p.category_id}
                  onChange={(e) => {
                    const c = CATEGORIES.find((x) => x.id === e.target.value) || CATEGORIES[0];
                    setP((prev) => ({ ...prev, category_id: c.id, subcategory_id: c.subcategories[0]?.id || "" }));
                  }}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className={label}>Subcategory</span>
                <select className={input} value={p.subcategory_id} onChange={(e) => set("subcategory_id", e.target.value)}>
                  {category.subcategories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className={label}>Status</span>
                <select className={input} value={p.status} onChange={(e) => set("status", e.target.value as Product["status"])}>
                  {STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className={label}>Origin badge</span>
                <select
                  className={input}
                  value={p.verification_badge}
                  onChange={(e) => set("verification_badge", e.target.value as ProductVerificationBadge)}
                >
                  {BADGES.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2">
                <span className={label}>Short summary</span>
                <input className={input} value={p.short_description} onChange={(e) => set("short_description", e.target.value)} />
              </label>
              <label className="sm:col-span-2">
                <span className={label}>Full description</span>
                <textarea
                  className={`${input} min-h-[110px]`}
                  value={p.full_description}
                  onChange={(e) => set("full_description", e.target.value)}
                />
              </label>
            </div>
          </div>

          {/* Photos — chosen from the phone / computer gallery */}
          <div className={section}>
            <div className="flex items-center justify-between gap-2">
              <h3 className={h3}>Photos</h3>
              <span className="text-[11px] text-gray-500">{images.filter((i) => i.image_url).length} / 5 angles · first photo is the main one</span>
            </div>

            {/* Pick several at once */}
            <label
              className={`flex items-center justify-center gap-2 w-full py-3 rounded-xl border-2 border-dashed text-sm font-bold cursor-pointer transition ${
                uploading !== null ? "border-gray-300 text-gray-400" : "border-emerald-600 text-emerald-800 hover:bg-emerald-50"
              }`}
            >
              {uploading === -1 ? <Loader2 size={18} className="animate-spin" /> : <ImageIcon size={18} />}
              {uploading === -1 ? "Uploading photos…" : "Choose photos from gallery"}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={uploading !== null}
                onChange={(e) => {
                  handleMultiUpload(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {images.map((img, i) => (
                <div key={img.id || i} className="bg-gray-50 border border-gray-200 rounded-lg p-1.5 flex flex-col gap-1.5">
                  {/* Tap the square to choose / change this photo from the gallery */}
                  <label className="relative aspect-square rounded-md overflow-hidden bg-gray-200 flex items-center justify-center cursor-pointer group">
                    {img.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img.image_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="flex flex-col items-center text-gray-500 text-[11px] font-semibold">
                        <Upload size={20} className="mb-1" /> Choose photo
                      </span>
                    )}
                    {img.image_url && (
                      <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[10px] font-bold py-1 text-center opacity-90 group-hover:opacity-100">
                        Change photo
                      </span>
                    )}
                    {i === 0 && img.image_url && (
                      <span className="absolute top-1 left-1 bg-emerald-700 text-white text-[9px] font-black uppercase px-1.5 py-0.5 rounded">Main</span>
                    )}
                    {uploading === i && (
                      <span className="absolute inset-0 bg-white/70 flex items-center justify-center">
                        <Loader2 size={20} className="animate-spin text-emerald-700" />
                      </span>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploading !== null}
                      onChange={(e) => {
                        handleUpload(i, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <select
                    className={input}
                    value={img.angle || ""}
                    onChange={(e) => updateImage(i, { angle: (e.target.value || undefined) as ProductImageAngle | undefined })}
                    aria-label="Angle"
                  >
                    <option value="">No angle</option>
                    {(Object.keys(ANGLE_LABELS) as ProductImageAngle[]).map((a) => (
                      <option key={a} value={a}>
                        {ANGLE_LABELS[a]}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-1 justify-between">
                    <button type="button" onClick={() => moveImage(i, -1)} className="flex-1 p-1.5 rounded-md border border-gray-300 hover:bg-white flex justify-center" aria-label="Move earlier">
                      <ArrowUp size={13} className="-rotate-90 sm:rotate-0" />
                    </button>
                    <button type="button" onClick={() => moveImage(i, 1)} className="flex-1 p-1.5 rounded-md border border-gray-300 hover:bg-white flex justify-center" aria-label="Move later">
                      <ArrowDown size={13} className="-rotate-90 sm:rotate-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setImages(images.filter((_, k) => k !== i))}
                      className="flex-1 p-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50 flex justify-center"
                      aria-label="Remove photo"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setImages([...images, { id: `new-${Date.now()}`, image_url: "", alt_text: "", is_primary: false }])}
              className="text-xs font-bold text-emerald-800 flex items-center gap-1"
            >
              <Plus size={14} /> Add another photo slot
            </button>
          </div>

          {/* Pricing & stock */}
          <div className={section}>
            <h3 className={h3}>Price, wholesale &amp; stock</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label>
                <span className={label}>Retail price (UGX) *</span>
                <input type="number" min={0} className={input} value={p.price_ugx || ""} onChange={(e) => set("price_ugx", Number(e.target.value))} required />
              </label>
              <label>
                <span className={label}>“Was” price (UGX)</span>
                <input
                  type="number"
                  min={0}
                  className={input}
                  value={p.compare_at_price_ugx ?? ""}
                  onChange={(e) => set("compare_at_price_ugx", e.target.value ? Number(e.target.value) : undefined)}
                  placeholder="optional"
                />
                {discount > 0 && <span className="text-[10px] text-red-600 font-bold">Shows “Save {discount}%”</span>}
              </label>
              <label>
                <span className={label}>Stock (units)</span>
                <input type="number" min={0} className={input} value={p.inventory_quantity} onChange={(e) => set("inventory_quantity", Number(e.target.value))} />
              </label>
              <label>
                <span className={label}>Wholesale price (UGX)</span>
                <input
                  type="number"
                  min={0}
                  className={input}
                  value={p.wholesale_price_ugx ?? ""}
                  onChange={(e) => set("wholesale_price_ugx", e.target.value ? Number(e.target.value) : undefined)}
                  placeholder={defaultWholesale ? `default ${formatUGX(defaultWholesale)}` : "default −15%"}
                />
              </label>
              <label>
                <span className={label}>Wholesale minimum units</span>
                <input
                  type="number"
                  min={1}
                  className={input}
                  value={p.wholesale_min_qty ?? ""}
                  onChange={(e) => set("wholesale_min_qty", e.target.value ? Number(e.target.value) : undefined)}
                  placeholder={`default ${DEFAULT_WHOLESALE_MIN_QTY}`}
                />
              </label>
              <label>
                <span className={label}>SKU</span>
                <input className={input} value={p.sku} onChange={(e) => set("sku", e.target.value)} />
              </label>
            </div>
          </div>

          {/* Promotion & origin */}
          <div className={section}>
            <h3 className={h3}>Promotion, origin &amp; stats</h3>
            <div className="flex flex-wrap gap-4 text-xs">
              {(
                [
                  ["is_featured", "Featured"],
                  ["is_trending", "Trending"],
                  ["is_flash_sale", "Flash sale"],
                ] as const
              ).map(([key, text]) => (
                <label key={key} className="flex items-center gap-1.5 font-semibold text-gray-800">
                  <input type="checkbox" checked={p[key]} onChange={(e) => set(key, e.target.checked)} className="accent-emerald-700" />
                  {text}
                </label>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {p.is_flash_sale && (
                <label>
                  <span className={label}>Flash sale ends</span>
                  <input
                    type="datetime-local"
                    className={input}
                    value={toLocalInput(p.flash_sale_end)}
                    onChange={(e) => set("flash_sale_end", fromLocalInput(e.target.value))}
                  />
                </label>
              )}
              <label>
                <span className={label}>Production location</span>
                <input className={input} value={p.production_location} onChange={(e) => set("production_location", e.target.value)} placeholder="e.g. Mbale, Mt. Elgon" />
              </label>
              <label>
                <span className={label}>District</span>
                <select className={input} value={p.district} onChange={(e) => set("district", e.target.value)}>
                  {!UGANDAN_DISTRICTS.includes(p.district) && p.district && <option value={p.district}>{p.district}</option>}
                  {UGANDAN_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className={label}>Rating (0–5)</span>
                <input type="number" min={0} max={5} step={0.1} className={input} value={p.rating} onChange={(e) => set("rating", Math.min(5, Math.max(0, Number(e.target.value))))} />
              </label>
              <label>
                <span className={label}>Review count</span>
                <input type="number" min={0} className={input} value={p.review_count} onChange={(e) => set("review_count", Number(e.target.value))} />
              </label>
              <label>
                <span className={label}>Units sold</span>
                <input type="number" min={0} className={input} value={p.sales_count} onChange={(e) => set("sales_count", Number(e.target.value))} />
              </label>
            </div>
          </div>

          {/* Variants */}
          <div className={section}>
            <h3 className={h3}>Variants (colours, sizes, pack sizes…)</h3>
            {variants.map((v, i) => (
              <div key={v.id || i} className="grid grid-cols-2 sm:grid-cols-7 gap-1.5 items-center">
                <input className={`${input} sm:col-span-1`} value={v.name} placeholder="Name e.g. Size" onChange={(e) => set("variants", variants.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                <select className={input} value={v.type} onChange={(e) => set("variants", variants.map((x, k) => (k === i ? { ...x, type: e.target.value as ProductVariant["type"] } : x)))}>
                  {VARIANT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace("_", " ")}
                    </option>
                  ))}
                </select>
                <input className={input} value={v.value} placeholder="Value e.g. XL" onChange={(e) => set("variants", variants.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} />
                <input type="number" className={input} value={v.price_adjustment_ugx} placeholder="± UGX" title="Price adjustment (UGX)" onChange={(e) => set("variants", variants.map((x, k) => (k === i ? { ...x, price_adjustment_ugx: Number(e.target.value) } : x)))} />
                <input type="number" min={0} className={input} value={v.inventory_quantity} placeholder="Stock" title="Stock" onChange={(e) => set("variants", variants.map((x, k) => (k === i ? { ...x, inventory_quantity: Number(e.target.value) } : x)))} />
                <input className={input} value={v.sku} placeholder="SKU" onChange={(e) => set("variants", variants.map((x, k) => (k === i ? { ...x, sku: e.target.value } : x)))} />
                <button type="button" onClick={() => set("variants", variants.filter((_, k) => k !== i))} className="justify-self-start p-2 text-red-600 hover:bg-red-50 rounded-md" aria-label="Remove variant">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                set("variants", [
                  ...variants,
                  { id: `new-${Date.now()}`, name: "", type: "size", value: "", price_adjustment_ugx: 0, inventory_quantity: 0, sku: "" },
                ])
              }
              className="text-xs font-bold text-emerald-800 flex items-center gap-1"
            >
              <Plus size={14} /> Add variant
            </button>
          </div>

          {/* Specifications */}
          <div className={section}>
            <h3 className={h3}>Specifications</h3>
            {specRows.map((row, i) => (
              <div key={i} className="flex gap-1.5">
                <input className={input} value={row.k} placeholder="e.g. Weight" onChange={(e) => setSpecRows(specRows.map((r, k) => (k === i ? { ...r, k: e.target.value } : r)))} />
                <input className={input} value={row.v} placeholder="e.g. 500g" onChange={(e) => setSpecRows(specRows.map((r, k) => (k === i ? { ...r, v: e.target.value } : r)))} />
                <button type="button" onClick={() => setSpecRows(specRows.filter((_, k) => k !== i))} className="p-2 text-red-600 hover:bg-red-50 rounded-md shrink-0" aria-label="Remove specification">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setSpecRows([...specRows, { k: "", v: "" }])} className="text-xs font-bold text-emerald-800 flex items-center gap-1">
              <Plus size={14} /> Add specification
            </button>
          </div>

          {/* Local names */}
          <div className={section}>
            <h3 className={h3}>Local names (for voice &amp; local-language search)</h3>
            <p className="text-[11px] text-gray-500">What people call this product in each language — separate several words with commas.</p>
            {localRows.map((row, i) => (
              <div key={i} className="flex gap-1.5">
                <select className={`${input} max-w-[150px]`} value={row.lang} onChange={(e) => setLocalRows(localRows.map((r, k) => (k === i ? { ...r, lang: e.target.value } : r)))}>
                  {APP_LANGUAGES.filter((l) => l.code !== "en").map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <input className={input} value={row.words} placeholder="e.g. engatto, silipaasi" onChange={(e) => setLocalRows(localRows.map((r, k) => (k === i ? { ...r, words: e.target.value } : r)))} />
                <button type="button" onClick={() => setLocalRows(localRows.filter((_, k) => k !== i))} className="p-2 text-red-600 hover:bg-red-50 rounded-md shrink-0" aria-label="Remove local name">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setLocalRows([...localRows, { lang: "lg", words: "" }])} className="text-xs font-bold text-emerald-800 flex items-center gap-1">
              <Plus size={14} /> Add local name
            </button>
          </div>
        </div>

        <div className="px-5 py-3 bg-white border-t border-gray-200 sm:rounded-b-2xl flex items-center justify-between gap-3">
          {error ? (
            <p className="text-xs text-red-700 flex items-center gap-1.5 min-w-0">
              <AlertCircle size={14} className="shrink-0" /> <span className="truncate">{error}</span>
            </p>
          ) : (
            <span />
          )}
          <div className="flex gap-2 shrink-0">
            <button type="button" onClick={cancel} className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-lg">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading !== null}
              className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black rounded-lg flex items-center gap-1.5"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              {isNew ? "Create product" : "Save changes"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ───────────────────────────── List ─────────────────────────────

export function ProductManager() {
  const { refresh: refreshShop } = useProducts();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  // Browse by category → subcategory so the right product is easy to find among many
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [subFilter, setSubFilter] = useState<string>("all");
  const [editing, setEditing] = useState<{ product: Product; isNew: boolean } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setProducts(await fetchProducts());
      setError(null);
    } catch (e) {
      setError(friendlySaveError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (statusFilter === "all" || p.status === statusFilter) &&
        (categoryFilter === "all" || p.category_id === categoryFilter) &&
        (subFilter === "all" || p.subcategory_id === subFilter) &&
        (!q || p.name.toLowerCase().includes(q) || (p.manufacturer || "").toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
    );
  }, [products, query, statusFilter, categoryFilter, subFilter]);

  const countIn = (catId: string) => products.filter((p) => p.category_id === catId).length;
  const activeCategory = CATEGORIES.find((c) => c.id === categoryFilter);

  // Group the visible products: category → subcategory
  const groups = useMemo(() => {
    const out: { key: string; title: string; items: Product[] }[] = [];
    for (const cat of CATEGORIES) {
      for (const sub of cat.subcategories) {
        const items = filtered.filter((p) => p.category_id === cat.id && p.subcategory_id === sub.id);
        if (items.length) out.push({ key: sub.id, title: `${cat.name} › ${sub.name}`, items });
      }
      const loose = filtered.filter((p) => p.category_id === cat.id && !cat.subcategories.some((s) => s.id === p.subcategory_id));
      if (loose.length) out.push({ key: `${cat.id}-other`, title: `${cat.name} › Other`, items: loose });
    }
    const uncategorised = filtered.filter((p) => !CATEGORIES.some((c) => c.id === p.category_id));
    if (uncategorised.length) out.push({ key: "none", title: "No category", items: uncategorised });
    return out;
  }, [filtered]);

  const newProductInCategory = () => {
    const base = emptyProduct();
    if (activeCategory) {
      base.category_id = activeCategory.id;
      base.category_name = activeCategory.name;
      const sub = activeCategory.subcategories.find((s) => s.id === subFilter) || activeCategory.subcategories[0];
      base.subcategory_id = sub?.id || "";
      base.subcategory_name = sub?.name;
    }
    setEditing({ product: base, isNew: true });
  };

  const handleSaved = (saved: Product) => {
    setProducts((list) => {
      const i = list.findIndex((p) => p.id === saved.id);
      return i === -1 ? [saved, ...list] : list.map((p) => (p.id === saved.id ? saved : p));
    });
    setEditing(null);
    refreshShop();
  };

  const handleDelete = async (p: Product) => {
    if (!confirm(`Delete “${p.name}” permanently? Its photos will be removed too.`)) return;
    setDeletingId(p.id);
    try {
      await deleteProduct(p);
      setProducts((list) => list.filter((x) => x.id !== p.id));
      refreshShop();
    } catch (e) {
      alert(friendlySaveError(e));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-black text-gray-900">Products ({products.length})</h2>
        <div className="flex items-center gap-2">
          <button onClick={load} className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50" aria-label="Reload products">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
          <button
            onClick={newProductInCategory}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-black flex items-center gap-1.5"
          >
            <Plus size={15} /> Add product
          </button>
        </div>
      </div>

      {/* Categories */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-2">
        <button
          onClick={() => {
            setCategoryFilter("all");
            setSubFilter("all");
          }}
          className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
            categoryFilter === "all" ? "bg-emerald-700 text-white border-emerald-700" : "bg-white text-gray-700 border-gray-300 hover:border-gray-500"
          }`}
        >
          All ({products.length})
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => {
              setCategoryFilter(c.id);
              setSubFilter("all");
            }}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
              categoryFilter === c.id ? "bg-emerald-700 text-white border-emerald-700" : "bg-white text-gray-700 border-gray-300 hover:border-gray-500"
            }`}
          >
            {c.name} ({countIn(c.id)})
          </button>
        ))}
      </div>

      {/* Subcategories of the chosen category */}
      {activeCategory && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-3">
          {[{ id: "all", name: "All subcategories" }, ...activeCategory.subcategories].map((sc) => {
            const n = sc.id === "all" ? countIn(activeCategory.id) : products.filter((p) => p.subcategory_id === sc.id).length;
            return (
              <button
                key={sc.id}
                onClick={() => setSubFilter(sc.id)}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                  subFilter === sc.id ? "bg-gray-900 text-white border-gray-900" : "bg-gray-50 text-gray-700 border-gray-200 hover:border-gray-400"
                }`}
              >
                {sc.name} ({n})
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, manufacturer or SKU" className={`${input} pl-8`} />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${input} sm:w-44`}>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 mb-3">{error}</p>}

      {loading && !products.length ? (
        <div className="flex justify-center py-10 text-gray-400">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-10">No products{query || statusFilter !== "all" || categoryFilter !== "all" ? " in this view" : " yet — add your first one"}.</p>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.key}>
              <h3 className="text-xs font-black text-gray-500 uppercase tracking-wider mb-2">
                {g.title} <span className="text-gray-400">({g.items.length})</span>
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {g.items.map((p) => (
                  <div key={p.id} className="border border-gray-200 rounded-xl overflow-hidden bg-white flex flex-col">
                    {/* Main photo — tap to edit */}
                    <button
                      type="button"
                      onClick={() => setEditing({ product: p, isNew: false })}
                      className="relative aspect-square bg-gray-100 group"
                      aria-label={`Edit ${p.name}`}
                    >
                      {p.images[0]?.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.images[0].image_url} alt={p.name} className="w-full h-full object-cover group-hover:opacity-90" />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center text-gray-400">
                          <ImageIcon size={24} />
                        </span>
                      )}
                      {p.status !== "active" && (
                        <span className="absolute top-1.5 left-1.5 text-[10px] font-black uppercase bg-gray-900/80 text-white px-1.5 py-0.5 rounded">
                          {p.status}
                        </span>
                      )}
                    </button>

                    {/* All photos of this product */}
                    {p.images.length > 1 && (
                      <div className="flex gap-1 px-1.5 pt-1.5 overflow-x-auto no-scrollbar">
                        {p.images.map((img) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={img.id} src={img.image_url} alt="" className="w-8 h-8 rounded object-cover shrink-0 border border-gray-200" />
                        ))}
                      </div>
                    )}

                    <div className="p-2 flex-1 flex flex-col">
                      <p className="text-xs font-bold text-gray-900 line-clamp-2">{p.name}</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {formatUGX(p.price_ugx)} · {p.inventory_quantity} in stock
                      </p>
                      <div className="flex gap-1.5 mt-2">
                        <button
                          onClick={() => setEditing({ product: p, isNew: false })}
                          className="flex-1 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-800 text-[11px] font-bold flex items-center justify-center gap-1"
                        >
                          <Pencil size={13} /> Edit
                        </button>
                        <button
                          onClick={() => handleDelete(p)}
                          disabled={deletingId === p.id}
                          className="p-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-600"
                          aria-label={`Delete ${p.name}`}
                        >
                          {deletingId === p.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {editing && (
        <ProductEditor
          key={editing.product.id || "new"}
          initial={editing.product}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}
