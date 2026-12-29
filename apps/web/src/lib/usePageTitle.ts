import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { SITE_URL } from "../config";
import { PUBLIC_PAGES, pageTitle, type PublicPath } from "./meta";

function tag(selector: string, make: () => HTMLElement) {
  return document.head.querySelector<HTMLElement>(selector) ?? document.head.appendChild(make());
}

// Title, description and canonical link while a page is open inside the app. The first page
// already comes with the right ones in its HTML (lib/head.ts); this follows every move after it.
// `url`: the official address, if it isn't this path on our site.
// Without `description` the page is private or not a page: search engines are told to skip it.
export function usePageHead(title: string, description?: string, url?: string) {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = title;
    const canonical = 'link[rel="canonical"]';
    const robots = 'meta[name="robots"]';
    if (!description) {
      document.head.querySelector(canonical)?.remove();
      tag(robots, () => Object.assign(document.createElement("meta"), { name: "robots" })).setAttribute("content", "noindex");
      return;
    }
    document.head.querySelector(robots)?.remove();
    tag('meta[name="description"]', () => Object.assign(document.createElement("meta"), { name: "description" })).setAttribute("content", description);
    tag(canonical, () => Object.assign(document.createElement("link"), { rel: "canonical" })).setAttribute("href", url ?? SITE_URL + pathname);
  }, [title, description, url, pathname]);
}

export const usePublicPage = (path: PublicPath) => usePageHead(pageTitle(PUBLIC_PAGES[path].title), PUBLIC_PAGES[path].description);
