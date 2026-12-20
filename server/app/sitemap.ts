import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/work", "/academy", "/about", "/contact"].map((p) => ({ url: `${SITE.url}${p}`, changeFrequency: "weekly", priority: p ? 0.7 : 1 }));
}
