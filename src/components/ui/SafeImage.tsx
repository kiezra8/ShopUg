"use client";

// Image that falls back to a neutral placeholder (no stock photo) when there is no URL
// or the file can't be loaded — so the app never needs a hard-coded fallback image.

import React, { useEffect, useState } from "react";
import Image, { ImageProps } from "next/image";
import { ImageIcon } from "lucide-react";

type SafeImageProps = Omit<ImageProps, "src"> & { src?: string | null; placeholderClassName?: string };

export const SafeImage: React.FC<SafeImageProps> = ({ src, alt, placeholderClassName = "", ...rest }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt || "No photo"}
        className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-emerald-50 to-gray-100 text-emerald-700/40 ${placeholderClassName}`}
      >
        <ImageIcon size={28} strokeWidth={1.5} />
      </div>
    );
  }
  return <Image src={src} alt={alt} onError={() => setFailed(true)} {...rest} />;
};
