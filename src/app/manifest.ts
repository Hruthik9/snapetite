import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/home",
    name: "Snapetite — Calorie & Nutrition Tracker",
    short_name: "Snapetite",
    description: "Scan barcodes, labels and meals. Your personal food memory.",
    start_url: "/home?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f7f8",
    theme_color: "#000000",
    categories: ["health", "food", "fitness", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Scan food", url: "/scan", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Describe a meal", url: "/describe", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Log water", url: "/quick-log?term=water", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Diary", url: "/diary", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
