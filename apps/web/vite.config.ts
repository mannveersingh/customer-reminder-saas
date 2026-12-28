import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// With file extension: Vite reads this outside the app build (its future native config loader needs it).
import { HTML_META } from "./src/lib/meta.ts";

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Fills %APP_TITLE%, %APP_NAME%, %APP_DESCRIPTION% and %THEME_COLOR% in index.html from
// src/config.ts and src/index.css. Link previews (WhatsApp, Facebook) read the HTML without
// running JavaScript, so these must be in the file itself.
function htmlMeta(): Plugin {
  const css = readFileSync(new URL("./src/index.css", import.meta.url), "utf8");
  const accent = /--color-accent:\s*(#[0-9a-fA-F]{3,8});/.exec(css)?.[1] ?? "#ffffff";
  const values: Record<string, string> = { ...HTML_META, "%THEME_COLOR%": accent };
  return {
    name: "html-meta",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => html.replace(/%[A-Z_]+%/g, (key) => (key in values ? escapeHtml(values[key]) : key)),
    },
  };
}

export default defineConfig({
  plugins: [htmlMeta(), react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // Libraries change rarely, so phones keep them cached when only our code changes.
        codeSplitting: {
          groups: [
            // Everything the public pages need. react-router uses cookie and set-cookie-parser.
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|cookie|set-cookie-parser)[\\/]/,
              priority: 20,
            },
            // Supabase, Zod and the rest: only the signed-in app loads these.
            // uqr (QR codes) stays out, so it loads only where a QR is shown.
            { name: "vendor", test: /node_modules[\\/](?!uqr[\\/])/, priority: 10 },
          ],
        },
      },
    },
  },
});
