
const SITE_NAME = "透明なセカイ";
const DEFAULT_DESCRIPTION = "ここにはなんもないかもだし、あるかも\nこのサイトを見てみればわかる…のかな";
const OG_IMAGE = "https://homepage.shiratama-kotone.jp/og-image.png";

function escapeAttr(value: string) {
  return value.replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
}

function canonicalizePath(pathname: string) {
  if (/\/index\.html$/i.test(pathname)) {
    return pathname.replace(/index\.html$/i, "");
  }
  return pathname.replace(/\.html$/i, "");
}

function normalizeInternalLinks(html: string, baseUrl: string) {
  const base = new URL(baseUrl);
  return html.replace(/\bhref\s*=\s*(["'])(.*?)\1/gi, (match, quote, value) => {
    const raw = value.trim();
    if (!raw || /^(?:#|mailto:|tel:|javascript:|data:)/i.test(raw)) return match;

    let link: URL;
    try {
      link = new URL(raw, baseUrl);
    } catch {
      return match;
    }

    if (link.origin !== base.origin || !/\.html$/i.test(link.pathname)) return match;
    return `href=${quote}${canonicalizePath(link.pathname)}${link.search}${link.hash}${quote}`;
  });
}

function getTitle(html: string) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1].replace(/<[^>]*>/g, "").trim() || SITE_NAME;
}

function getDescription(html: string) {
  const match = html.match(
    /<meta\s+[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i
  );
  return match?.[1] || DEFAULT_DESCRIPTION;
}

function setMeta(html: string, key: string, value: string, attr: string) {
  const tag = `<meta ${attr}="${key}" content="${escapeAttr(value)}">`;
  const pattern = new RegExp(
    `<meta\\b(?=[^>]*\\b${attr}=["']${key}["'])[^>]*>`, "i"
  );

  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace(/<head[^>]*>/i, `$&\n${tag}`);
}

export default async function handler(request: Request, context: any) {
  const response = await context.next();
  const type = response.headers.get("content-type") || "";

  if (!type.includes("text/html")) return response;

  let html = await response.text();
  if (!/<head\b/i.test(html)) return response;

  const requestUrl = new URL(request.url);
  html = normalizeInternalLinks(html, requestUrl.href);

  const title = getTitle(html);
  const description = getDescription(html);
  const canonicalUrl = new URL(requestUrl.href);
  canonicalUrl.pathname = canonicalizePath(canonicalUrl.pathname);
  canonicalUrl.search = "";
  canonicalUrl.hash = "";
  const url = canonicalUrl.href;

  const tags = [
    ["og:type", "website", "property"],
    ["og:title", title, "property"],
    ["og:description", description, "property"],
    ["og:url", url, "property"],
    ["og:image", OG_IMAGE, "property"],
    ["og:site_name", SITE_NAME, "property"],
    ["twitter:card", "summary_large_image", "name"],
    ["twitter:title", title, "name"],
    ["twitter:description", description, "name"],
    ["twitter:image", OG_IMAGE, "name"]
  ];

  for (const [key, value, attr] of tags) {
    html = setMeta(html, key, value, attr);
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");

  return new Response(html, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export const config = {
  path: "/*",
  method: ["GET"],
  excludedPath: [
    "/style/*",
    "/script/*",
    "/assets/*",
    "/*.css",
    "/*.js",
    "/*.png",
    "/*.jpg",
    "/*.jpeg",
    "/*.gif",
    "/*.webp",
    "/*.svg",
    "/*.ico"
  ]
};