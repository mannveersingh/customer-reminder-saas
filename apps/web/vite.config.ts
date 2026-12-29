import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build, defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// With file extension: Vite reads these outside the app build (its future native config loader needs it).
import { APP_NAME } from "./src/config.ts";
import type { EdgeConfig } from "./src/edge/worker.ts";
import { escapeHtml, withHead } from "./src/lib/head.ts";
import { PUBLIC_PAGES, publicHead, robotsTxt, webManifest, type PublicPath } from "./src/lib/meta.ts";

const css = readFileSync(new URL("./src/index.css", import.meta.url), "utf8");
const ACCENT = /--color-accent:\s*(#[0-9a-fA-F]{3,8});/.exec(css)?.[1] ?? "#ffffff";

// Fills in the app's name, colour, title and link-preview tags in index.html from
// src/config.ts, src/index.css and src/lib/meta.ts. Link previews (WhatsApp, Facebook) read the
// HTML without running JavaScript, so these must be in the file itself. After the build, every
// other public page gets its own copy of index.html with its own tags: /pricing is pricing.html.
function publicPages(): Plugin {
  return {
    name: "public-pages",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => withHead(html.replaceAll("%APP_NAME%", escapeHtml(APP_NAME)).replaceAll("%THEME_COLOR%", ACCENT), publicHead("/")),
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: JSON.stringify(webManifest(ACCENT)) });
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt() });
    },
    writeBundle(options) {
      const html = readFileSync(path.join(options.dir!, "index.html"), "utf8");
      for (const page of Object.keys(PUBLIC_PAGES) as PublicPath[]) {
        if (page !== "/") writeFileSync(path.join(options.dir!, `${page.slice(1)}.html`), withHead(html, publicHead(page)));
      }
    },
  };
}

// sw.js: src/sw/sw.js with the list of files that the dashboard needs, and a version made from
// their names and the page. A new build gives a new version, so phones notice the update.
function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    writeBundle(options, bundle) {
      const needed = new Set<string>();
      const add = (name: string) => {
        const chunk = bundle[name];
        if (!chunk || needed.has(name)) return;
        needed.add(name);
        if (chunk.type !== "chunk") return;
        chunk.viteMetadata?.importedCss.forEach((file) => needed.add(file));
        chunk.imports.forEach(add);
      };
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === "chunk" && (chunk.isEntry || chunk.facadeModuleId?.endsWith("/src/AppRoutes.tsx"))) add(chunk.fileName);
      }
      const files = [...needed].sort().map((name) => `/${name}`);
      const page = readFileSync(path.join(options.dir!, "index.html"), "utf8");
      const source = readFileSync(new URL("./src/sw/sw.js", import.meta.url), "utf8");
      const version = createHash("sha256").update([...files, page, source].join("\n")).digest("hex").slice(0, 12);
      writeFileSync(path.join(options.dir!, "sw.js"), source.replace("__VERSION__", version).replace('["__FILES__"]', JSON.stringify([...files, "/favicon.svg", "/icon-192.png"])));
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

// The headers that _headers gives to one path: the rule for every page, then its own rule.
function headersFor(text: string, rule: string): Record<string, string> {
  const found: Record<string, string> = {};
  let current = "";
  for (const line of text.split("\n")) {
    if (/^\//.test(line)) current = line.trim();
    const header = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (header && (current === "/*" || current === rule)) found[header[1]] = header[2];
  }
  return found;
}

// Fills %SUPABASE_ORIGIN% and %API_ORIGIN% in the built _headers (public/_headers, read by
// Cloudflare Pages) with the origins of VITE_SUPABASE_URL and VITE_API_URL. The CSP then
// allows exactly this app's Supabase project and order API, nothing else on those domains.
// Then builds src/edge/worker.ts with those same headers: Pages doesn't add _headers to answers
// that a worker makes.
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
    async writeBundle() {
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

      const config: EdgeConfig = {
        supabaseUrl: supabase ?? "",
        anonKey: env.VITE_SUPABASE_ANON_KEY ?? "",
        apiUrl: (env.VITE_API_URL ?? "").replace(/\/+$/, ""),
        siteKey: env.VITE_TURNSTILE_SITE_KEY ?? "",
        headers: headersFor(headers, "/s/*"),
      };
      await build({
        configFile: false,
        logLevel: "warn",
        publicDir: false,
        define: { __EDGE_CONFIG__: JSON.stringify(config), "import.meta.env": "{}" },
        build: {
          outDir,
          emptyOutDir: false,
          target: "es2022",
          lib: { entry: path.resolve(import.meta.dirname, "src/edge/worker.ts"), formats: ["es"], fileName: () => "_worker.js" },
        },
      });
      // Only these addresses use up the free daily worker requests.
      writeFileSync(path.join(outDir, "_routes.json"), JSON.stringify({ version: 1, include: ["/s/*", "/sitemap.xml", "/security-check"], exclude: [] }));
    },
  };
}

export default defineConfig({
  plugins: [publicPages(), serviceWorker(), securityHeaders(), react(), tailwindcss()],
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
            { name: "vendor", test: /node_modules[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
});
