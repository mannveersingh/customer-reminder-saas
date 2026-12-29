import { Hono } from "hono";
import { callFunction } from "../lib/supabase";
import type { AppEnv } from "../types";

// The shop links for the site's sitemap.xml. Links only: no names, numbers or ids. Shops that
// switched "Google par dikhao" off are not in it.
export const publicShops = new Hono<AppEnv>();

publicShops.get("/sitemap", async (c) => {
  const { data, error } = await callFunction<string[]>(c.env, "sitemap_shops", {});
  if (error) return c.json({ error: "Please try again." }, 502);
  c.header("Cache-Control", "public, max-age=3600");
  return c.json({ slugs: data });
});
