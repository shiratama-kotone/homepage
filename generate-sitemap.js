const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const BASE_URL = "https://homepage.shiratama-kotone.jp";
const ROOT_DIR = __dirname;
const OUTPUT = path.join(ROOT_DIR, "sitemap.xml");

// These files are utilities, templates, or error pages, not search landing pages.
const EXCLUDED_FILES = new Set([
  "404.html",
  "500.html",
  "admin.html",
  "blocked-page.html",
  "maintenance.html",
  "template.html",
  "google30e02b3b38cb5a35.html",
  "wiki/search.html"
]);

const EXCLUDED_DIRECTORIES = [
  "wiki/template/"
];

function toPosix(value) {
  return value.split(path.sep).join("/");
}

function isExcluded(relative) {
  const normalized = relative.toLowerCase();
  return EXCLUDED_FILES.has(normalized) ||
    normalized.endsWith("/template.html") ||
    EXCLUDED_DIRECTORIES.some(directory => normalized.startsWith(directory));
}

function getTrackedFiles() {
  try {
    return new Set(
      execFileSync("git", ["ls-files"], {
        cwd: ROOT_DIR,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"]
      }).split("\n").filter(Boolean)
    );
  } catch {
    return null;
  }
}

function getHtmlFiles(dir) {
  const results = [];

  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.name === ".git" || item.name === "node_modules") continue;

    const fullPath = path.join(dir, item.name);

    if (item.isDirectory()) {
      results.push(...getHtmlFiles(fullPath));
    } else if (item.isFile() && item.name.toLowerCase().endsWith(".html")) {
      results.push(fullPath);
    }
  }

  return results;
}

function encodePath(relative) {
  return relative.split("/").map(encodeURIComponent).join("/");
}

function canonicalPath(relative) {
  if (relative === "index.html") return "/";
  if (relative.endsWith("/index.html")) {
    return "/" + relative.slice(0, -"index.html".length);
  }
  return "/" + relative;
}

function normalizeInternalLinks(html, availableHtmlFiles) {
  return html.replace(
    /\bhref\s*=\s*(["'])(\/[^"'<>]*)\1/gi,
    (match, quote, value) => {
      const suffixIndex = value.search(/[?#]/);
      const pathname = suffixIndex === -1 ? value : value.slice(0, suffixIndex);
      const suffix = suffixIndex === -1 ? "" : value.slice(suffixIndex);

      let decodedPath;
      try {
        decodedPath = decodeURIComponent(pathname);
      } catch {
        return match;
      }

      let canonical = pathname;

      if (decodedPath === "/index.html") {
        canonical = "/";
      } else if (decodedPath.endsWith("/index.html")) {
        canonical = pathname.slice(0, pathname.lastIndexOf("/index.html") + 1);
      } else if (!decodedPath.endsWith(".html")) {
        const base = decodedPath.replace(/\/+$/, "");
        if (!base) return match;

        const directoryIndex = base.slice(1) + "/index.html";
        const htmlFile = base.slice(1) + ".html";

        if (availableHtmlFiles.has(directoryIndex)) {
          canonical = pathname.replace(/\/+$/, "") + "/";
        } else if (availableHtmlFiles.has(htmlFile)) {
          canonical = pathname.replace(/\/+$/, "") + ".html";
        }
      }

      return canonical === pathname
        ? match
        : "href=" + quote + canonical + suffix + quote;
    }
  );
}

function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function setCanonical(html, canonicalUrl) {
  const tag = `<link rel="canonical" href="${canonicalUrl}">`;
  let updated = html.replace(
    /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>\s*/gi,
    ""
  );

  if (!/<\/head\s*>/i.test(updated)) return null;
  return updated.replace(/<\/head\s*>/i, `  ${tag}\n</head>`);
}

function setNoIndex(html) {
  const tag = '<meta name="robots" content="noindex,follow">';
  let updated = html.replace(
    /<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*>\s*/gi,
    ""
  );

  if (!/<\/head\s*>/i.test(updated)) return null;
  return updated.replace(/<\/head\s*>/i, `  ${tag}\n</head>`);
}

const trackedFiles = getTrackedFiles();
const files = getHtmlFiles(ROOT_DIR).filter(file => {
  if (!trackedFiles) return true;
  const relative = toPosix(path.relative(ROOT_DIR, file));
  return trackedFiles.has(relative);
});
const availableHtmlFiles = new Set(
  files.map(file => toPosix(path.relative(ROOT_DIR, file)))
);
const sitemapUrls = [];
let canonicalized = 0;
let noindexed = 0;
let skipped = 0;

for (const file of files) {
  const relative = toPosix(path.relative(ROOT_DIR, file));
  const originalHtml = fs.readFileSync(file, "utf8");
  let html = normalizeInternalLinks(originalHtml, availableHtmlFiles);

  if (isExcluded(relative)) {
    const withoutCanonical = html.replace(
      /<link rel="canonical" href="[^"]+">\n?/g,
      ""
    );
    const updated = setNoIndex(withoutCanonical);
    if (updated !== null && updated !== originalHtml) {
      fs.writeFileSync(file, updated, "utf8");
      noindexed++;
    }
    continue;
  }

  if (!/<head\b/i.test(html) || !/<\/head\s*>/i.test(html)) {
    skipped++;
    console.warn(`Skipped (no complete head): ${relative}`);
    continue;
  }

  const pathPart = canonicalPath(relative);
  const canonicalUrl = BASE_URL + encodePath(pathPart);
  const updated = setCanonical(html, canonicalUrl);

  if (updated === null) {
    skipped++;
    console.warn(`Skipped (canonical insertion failed): ${relative}`);
    continue;
  }

  if (updated !== originalHtml) {
    fs.writeFileSync(file, updated, "utf8");
    canonicalized++;
  }

  sitemapUrls.push(canonicalUrl);
}

const uniqueUrls = [...new Set(sitemapUrls)].sort();
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${uniqueUrls.map(url => `  <url>\n    <loc>${escapeXml(url)}</loc>\n  </url>`).join("\n")}
</urlset>
`;

fs.writeFileSync(OUTPUT, sitemap, "utf8");

console.log(`SEO files updated: ${canonicalized} canonical tags, ${noindexed} noindex tags.`);
console.log(`Sitemap generated: ${uniqueUrls.length} unique URLs.`);
if (skipped) console.warn(`Skipped HTML files: ${skipped}`);
