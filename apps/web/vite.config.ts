import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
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

function originOf(url: string | undefined) {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

// Fills %SUPABASE_ORIGIN% and %API_ORIGIN% in the built _headers (public/_headers, read by
// Cloudflare Pages) with the origins of VITE_SUPABASE_URL and VITE_API_URL. The CSP then
// allows exactly this app's Supabase project and order API, nothing else on those domains.
function securityHeaders(): Plugin {
  let outDir = "";
  let env: Record<string, string> = {};
  return {
    name: "security-headers",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      env = loadEnv(config.mode, config.envDir === false ? config.root : config.envDir, "VITE_");
    },
    writeBundle() {
      const file = path.join(outDir, "_headers");
      if (!existsSync(file)) return;
      const supabase = originOf(env.VITE_SUPABASE_URL);
      const api = originOf(env.VITE_API_URL);
      if (!supabase || !api) {
        const problem = "VITE_SUPABASE_URL or VITE_API_URL is missing or not a URL";
        // On Cloudflare Pages (CF_PAGES=1) a site without them can't log in or take orders: stop the deploy.
        if (process.env.CF_PAGES) this.error(`${problem}. Set both in Pages > Settings > Variables and Secrets.`);
        this.warn(`${problem}: the CSP in _headers falls back to any *.supabase.co and no order API.`);
      }
      const headers = readFileSync(file, "utf8")
        .replaceAll("%SUPABASE_ORIGIN%", supabase ?? "https://*.supabase.co")
        .replaceAll(" %API_ORIGIN%", api ? ` ${api}` : "");
      writeFileSync(file, headers);
    },
  };
}

export default defineConfig({
  plugins: [htmlMeta(), securityHeaders(), react(), tailwindcss()],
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
