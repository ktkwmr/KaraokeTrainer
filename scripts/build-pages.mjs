#!/usr/bin/env node
// Generates the guide / info pages and the sitemap:
//   public/karaoketrainer/<slug>/index.html     (English)
//   public/karaoketrainer/ja/<slug>/index.html  (Japanese)
//   public/karaoketrainer/sitemap.xml
//
// The sitemap is under /karaoketrainer/ because the domain root belongs to the
// ktkwmr-home Worker (ktkwmr/ktkwmr.com); it is listed in that robots.txt.
//
// Each page is written in scripts/pages/<slug>.mjs, with separate English and
// Japanese text (the articles are written for each language, not translated
// string by string). The shared header, footer, styles, and <head> tags are in
// scripts/pages/layout.mjs.
//
// To add a page: create scripts/pages/<slug>.mjs and add it to PAGES (articles) or
// INFO_PAGES (site information, linked from the bottom line of the footer) below.
//
// Usage: node scripts/build-pages.mjs [--check]
//   --check  do not write; exit 1 if a generated file is out of date.
// Runs automatically before `wrangler deploy` / `wrangler dev` (build.command in wrangler.jsonc).

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage, ORIGIN, APP_PATH, PUBLISHED, pagePath } from "./pages/layout.mjs";

// Articles, in footer order (also listed in index.html: intro.body, and the top page ktkwmr/ktkwmr.com)
const PAGES = ["guide", "find-your-key", "faq"];
// None: About and the privacy policy are ktkwmr.com/about/ and /privacy/ for every app (ktkwmr/ktkwmr.com)
const INFO_PAGES = [];

const CHECK = process.argv.includes("--check");
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));

async function load(slug) {
  const mod = (await import(`./pages/${slug}.mjs`)).default;
  if (mod.slug !== slug) throw new Error(`scripts/pages/${slug}.mjs: slug is "${mod.slug}"`);
  for (const lang of ["en", "ja"]) {
    for (const key of ["title", "description", "nav", "body"]) {
      if (!mod[lang] || !mod[lang][key]) throw new Error(`scripts/pages/${slug}.mjs: ${lang}.${key} is missing`);
    }
  }
  return mod;
}
const pages = [];
for (const slug of PAGES) pages.push(await load(slug));
const infoPages = [];
for (const slug of INFO_PAGES) infoPages.push({ ...(await load(slug)), info: true });

function jsonLdFor(lang, page) {
  const t = page[lang];
  const url = ORIGIN + pagePath(lang, page.slug);
  const author = { "@type": "Person", name: "ktkwmr", url: "https://github.com/ktkwmr" };
  if (page.info) {
    return {
      "@context": "https://schema.org",
      "@type": page.schemaType || "WebPage",
      name: t.heading || t.title,
      description: t.description,
      url,
      inLanguage: lang,
      ...(page.modified ? { dateModified: page.modified } : {}),
      isPartOf: { "@type": "WebSite", name: "Karaoke Trainer", url: ORIGIN + APP_PATH[lang] },
    };
  }
  if (page.faq) {
    return {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      url,
      inLanguage: lang,
      mainEntity: t.faq.map((qa) => ({
        "@type": "Question",
        name: qa.q,
        acceptedAnswer: { "@type": "Answer", text: qa.a.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() },
      })),
    };
  }
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: t.heading || t.title,
    description: t.description,
    url,
    inLanguage: lang,
    datePublished: page.published || PUBLISHED,
    ...(page.modified ? { dateModified: page.modified } : {}),
    author,
    publisher: author,
    image: ORIGIN + "/karaoketrainer/og-image.png",
    isPartOf: { "@type": "WebSite", name: "Karaoke Trainer", url: ORIGIN + APP_PATH[lang] },
  };
}

const outputs = new Map();
for (const page of [...pages, ...infoPages]) {
  for (const lang of ["en", "ja"]) {
    const t = page[lang];
    const body = typeof t.body === "function" ? t.body() : t.body;
    const html = renderPage({ lang, page, pages, body, jsonLd: jsonLdFor(lang, page) });
    outputs.set(PUBLIC + pagePath(lang, page.slug).slice(1) + "index.html", html);
  }
}

// ---------- sitemap.xml ----------
// The date of the last change, for the articles (the app page has none)
const lastmod = (loc) => {
  const page = pages.find((p) => loc.endsWith(`/${p.slug}/`));
  return page ? `    <lastmod>${page.modified}</lastmod>\n` : "";
};
const alternates = (enPath, jaPath) =>
  [
    `    <xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}${enPath}" />`,
    `    <xhtml:link rel="alternate" hreflang="ja" href="${ORIGIN}${jaPath}" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${enPath}" />`,
  ].join("\n");
const urlEntries = [[APP_PATH.en, APP_PATH.ja], ...[...pages, ...infoPages].map((p) => [pagePath("en", p.slug), pagePath("ja", p.slug)])]
  .flatMap(([enPath, jaPath]) =>
    [enPath, jaPath].map((loc) => `  <url>\n    <loc>${ORIGIN}${loc}</loc>\n${lastmod(loc)}${alternates(enPath, jaPath)}\n  </url>`)
  )
  .join("\n");
outputs.set(
  PUBLIC + "karaoketrainer/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generated by scripts/build-pages.mjs. Do not edit. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlEntries}
</urlset>
`
);

// ---------- write ----------
let stale = 0;
for (const [file, content] of outputs) {
  let current = null;
  // Ignore CRLF line endings in a Windows checkout (Git's core.autocrlf); the output is written with LF
  try { current = (await readFile(file, "utf8")).replace(/\r\n/g, "\n"); } catch {}
  if (current === content) continue;
  stale++;
  const rel = file.slice(PUBLIC.length - "public/".length);
  if (CHECK) {
    console.error(`${rel} is out of date.`);
  } else {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
    console.log("Wrote " + rel);
  }
}
if (CHECK && stale) {
  console.error("Run: node scripts/build-pages.mjs");
  process.exit(1);
}
if (!stale) console.log(`Pages and sitemap.xml are up to date (${outputs.size} files).`);
