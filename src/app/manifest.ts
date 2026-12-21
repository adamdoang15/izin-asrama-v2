import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Izin Asrama",
    short_name: "Izin Asrama",
    description: "Pengajuan dan persetujuan izin keluar lingkungan asrama",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7f4",
    theme_color: "#2f6f63",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
