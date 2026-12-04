// ShopUg — the brand name, each letter in the Uganda flag colours (black, yellow, red, repeating
// like the flag's stripes). Yellow letters get a thin dark outline so they stay readable on white.

import React from "react";

const FLAG = ["#000000", "#FCDC04", "#D90000"] as const;

export function BrandWordmark({ className = "" }: { className?: string }) {
  return (
    <span translate="no" aria-label="ShopUg" className={`font-extrabold tracking-tight leading-none whitespace-nowrap ${className}`}>
      {"ShopUg".split("").map((ch, i) => {
        const color = FLAG[i % 3];
        return (
          <span
            key={i}
            aria-hidden="true"
            style={{
              color,
              textShadow: color === "#FCDC04" ? "0 0 1px #000, 0 0 1px #000" : undefined,
            }}
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
}
