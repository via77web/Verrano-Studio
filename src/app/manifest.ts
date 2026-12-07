import type { MetadataRoute } from "next";

/** Lets Safari (File → Add to Dock) and Chrome/Edge (Install app) put VERRANO on the Dock as its own window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "VERRANO Studio",
    short_name: "VERRANO",
    description: "AI video studio: plan, generate, edit and export short cinematic videos.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b0c0e",
    theme_color: "#0b0c0e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
