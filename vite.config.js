import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Fully static, client-only build — no server/backend required.
// Output lands in dist/ and can be hosted on any static host
// (Netlify, Vercel, GitHub Pages, Cloudflare Pages, S3, etc.)
export default defineConfig({
  plugins: [react()],
  base: "./", // makes the build relocatable to any subpath
});
