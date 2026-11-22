"use client";

// Live map (Leaflet + OpenStreetMap — free, no API key). Markers are drawn with HTML/emoji,
// so no image files are needed. Moving a marker updates it smoothly without redrawing the map.

import React, { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap, Marker } from "leaflet";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  kind: "rider" | "destination";
  label?: string;
}

const KAMPALA: [number, number] = [0.3476, 32.5825];

function markerHtml(kind: MapMarker["kind"], label?: string): string {
  const bg = kind === "rider" ? "#075E54" : "#dc2626";
  const icon = kind === "rider" ? "🏍️" : "📍";
  const tag = label
    ? `<span style="position:absolute;top:40px;left:50%;transform:translateX(-50%);white-space:nowrap;background:#fff;color:#111;font:600 11px system-ui;padding:2px 6px;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.25)">${label.replace(/[<>&"]/g, "")}</span>`
    : "";
  return `<div style="position:relative;width:38px;height:38px;border-radius:50%;background:${bg};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:18px">${icon}${tag}</div>`;
}

export function LiveMap({ markers, className = "", follow = true }: { markers: MapMarker[]; className?: string; follow?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const fittedRef = useRef(false);

  // Create the map once
  useEffect(() => {
    let cancelled = false;
    const markerStore = markersRef.current;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(containerRef.current, { zoomControl: true, attributionControl: true }).setView(KAMPALA, 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap",
      }).addTo(map);
      mapRef.current = map;
      // The map container may have just become visible
      setTimeout(() => map.invalidateSize(), 200);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerStore.clear();
    };
  }, []);

  // Add / move / remove markers whenever they change
  useEffect(() => {
    const tick = setInterval(() => {
      const L = leafletRef.current;
      const map = mapRef.current;
      if (!L || !map) return;
      clearInterval(tick);

      const seen = new Set<string>();
      for (const m of markers) {
        seen.add(m.id);
        const existing = markersRef.current.get(m.id);
        const icon = L.divIcon({ html: markerHtml(m.kind, m.label), className: "", iconSize: [38, 38], iconAnchor: [19, 19] });
        if (existing) {
          existing.setLatLng([m.lat, m.lng]);
          existing.setIcon(icon);
        } else {
          markersRef.current.set(m.id, L.marker([m.lat, m.lng], { icon }).addTo(map));
        }
      }
      markersRef.current.forEach((marker, id) => {
        if (!seen.has(id)) {
          marker.remove();
          markersRef.current.delete(id);
        }
      });

      if (!markers.length) return;
      if (!fittedRef.current || follow) {
        if (markers.length === 1) map.setView([markers[0].lat, markers[0].lng], fittedRef.current ? map.getZoom() : 15, { animate: true });
        else map.fitBounds(L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number])), { padding: [50, 50], maxZoom: 16 });
        fittedRef.current = true;
      }
    }, 50);
    return () => clearInterval(tick);
  }, [markers, follow]);

  return <div ref={containerRef} className={`w-full h-full z-0 ${className}`} />;
}
