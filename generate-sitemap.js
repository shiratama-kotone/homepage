const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const BASE_URL = "https://homepage.shiratama-kotone.jp";
const ROOT_DIR = __dirname;
const OUTPUT = path.join(ROOT_DIR, "sitemap.xml");

// Utilities, templates, and error pages are not search landing pages.
const EXCLUDED_FILES = new Set([
  "404.html",
  "500.html",
  "admin.html",
  "blocked-page.html",
  "maintenance.html",
  "template.html",
  "google30e02b3b38cb5a35.html",
  "wiki/search.html",
  "game/quiz/create.html"
]);

const EXCLUDED_DIRECTORIES = ["wiki/template/"];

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

function canonicalPath(relative) {
  if (relative === "index.html") return "/";
  if (relative.endsWith("/index.html")) {
    return "/" + relative.slice(0, -"index.html".length);
  }
  return "/" + relative.replace(/\.html$/i, "");
}

function encodePath(value) {
  return value.split("/").map(segment => segment ? encodeURIComponent(segment) : "").join("/");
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
  const tag = '<link rel="canonical" href="' + canonicalUrl + '">';
  const withoutOld = html.replace(
    /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>\s*/gi,
    ""
  );

  if (!/<\/head\s*>/i.test(withoutOld)) return null;
  return withoutOld.replace(/<\/head\s*>/i, "  " + tag + "\n</head>");
}

function setNoIndex(html) {
  const tag = '<meta name="robots" content="noindex,follow">';
  const withoutOld = html.replace(
    /<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*>\s*/gi,
    ""
  );

  if (!/<\/head\s*>/i.test(withoutOld)) return null;
  return withoutOld.replace(/<\/head\s*>/i, "  " + tag + "\n</head>");
}

const trackedFiles = getTrackedFiles();
const files = getHtmlFiles(ROOT_DIR).filter(file => {
  if (!trackedFiles) return true;
  const relative = toPosix(path.relative(ROOT_DIR, file));
  return trackedFiles.has(relative);
});

const sitemapUrls = [];
let canonicalized = 0;
let noindexed = 0;
let skipped = 0;

for (const file of files) {
  const relative = toPosix(path.relative(ROOT_DIR, file));
  const originalHtml = fs.readFileSync(file, "utf8");

  if (isExcluded(relative)) {
    const withoutCanonical = originalHtml.replace(
      /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>\s*/gi,
      ""
    );
    const updated = setNoIndex(withoutCanonical);
    if (updated !== null && updated !== originalHtml) {
      fs.writeFileSync(file, updated, "utf8");
      noindexed++;
    }
    continue;
  }

  if (!/<head\b/i.test(originalHtml) || !/<\/head\s*>/i.test(originalHtml)) {
    skipped++;
    console.warn("Skipped (no complete head): " + relative);
    continue;
  }

  const canonicalUrl = BASE_URL + encodePath(canonicalPath(relative));
  const updated = setCanonical(originalHtml, canonicalUrl);

  if (updated === null) {
    skipped++;
    console.warn("Skipped (canonical insertion failed): " + relative);
    continue;
  }

  if (updated !== originalHtml) {
    fs.writeFileSync(file, updated, "utf8");
    canonicalized++;
  }

  sitemapUrls.push(canonicalUrl);
}

const uniqueUrls = [...new Set(sitemapUrls)].sort();
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  uniqueUrls.map(url => "  <url>\n    <loc>" + escapeXml(url) + "</loc>\n  </url>").join("\n") +
  "\n</urlset>\n";

fs.writeFileSync(OUTPUT, sitemap, "utf8");

console.log("SEO files updated: " + canonicalized + " canonical tags, " + noindexed + " noindex tags.");
console.log("Sitemap generated: " + uniqueUrls.length + " unique URLs.");
if (skipped) console.warn("Skipped HTML files: " + skipped);
