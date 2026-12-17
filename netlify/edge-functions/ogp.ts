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

    if (!raw || /^(?:#|mailto:|tel:|javascript:|data:)/i.test(raw)) {
      return match;
    }

    let link: URL;

    try {
      link = new URL(raw, baseUrl);
    } catch {
      return match;
    }

    if (link.origin !== base.origin || !/\.html$/i.test(link.pathname)) {
      return match;
    }

    return `href=${quote}${canonicalizePath(link.pathname)}${link.search}${link.hash}${quote}`;
  });
}

function getTitle(html: string) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1].replace(/<[^>]*>/g, "").trim() || SITE_NAME;
}

function decodeHtmlText(value: string) {
  return value
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function extractParagraphDescription(html: string) {
  let content = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|nav|header|footer|table)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

  const paragraphs = [...content.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)];

  const candidates = paragraphs
    .filter(([, attrs]) => !/class=["'][^"']*(?:date|updated|wiki-info)[^"']*["']/i.test(attrs))
    .map(([, , body]) => decodeHtmlText(
      body
        .replace(/<br\s*\/?\s*>/gi, " ")
        .replace(/<[^>]*>/g, " ")
    )
      .replace(/[\s\u3000]+/g, " ")
      .trim())
    .filter(text => text.length >= 8)
    .filter(text => !text.includes("ツール一覧に戻る"))
    .filter(text => !/^(?:作詞|作曲|編曲|譜面作成|歌|絵)：/.test(text));

  const description = candidates[0];

  if (!description) return "";

  const chars = Array.from(description);

  return chars.length > 160
    ? `${chars.slice(0, 157).join("")}...`
    : description;
}

function getDescription(html: string, pathname: string) {
  const match = html.match(
    /<meta\s+[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i
  );

  const existing = match?.[1]?.trim() || "";

  if (existing && !existing.includes("ここにページの内容")) {
    return existing;
  }

  // トップページとツールページは共通説明
  if (
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname.startsWith("/tools/")
  ) {
    return DEFAULT_DESCRIPTION;
  }

  return extractParagraphDescription(html) || DEFAULT_DESCRIPTION;
}

function setMeta(html: string, key: string, value: string, attr: string) {
  const tag = `<meta ${attr}="${key}" content="${escapeAttr(value)}">`;

  const pattern = new RegExp(
    `<meta\\b(?=[^>]*\\b${attr}=["']${key}["'])[^>]*>`,
    "i"
  );

  if (pattern.test(html)) {
    return html.replace(pattern, tag);
  }

  return html.replace(/<head[^>]*>/i, `$&\n${tag}`);
}

export default async function handler(request: Request, context: any) {
  const response = await context.next();
  const type = response.headers.get("content-type") || "";

  if (!type.includes("text/html")) return response;

  // 元のレスポンスを保持してコピー側を読み取る
  const htmlResponse = response.clone();
  let html = await htmlResponse.text();

  // headが存在しない場合は元のレスポンスを返す
  if (!/<head\b/i.test(html)) return response;

  const requestUrl = new URL(request.url);

  html = normalizeInternalLinks(html, requestUrl.href);

  const title = getTitle(html);
  const description = getDescription(html, requestUrl.pathname);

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