const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const ASSET_DIR = path.join(ROOT, "assets");
const OUTPUT = path.join(ASSET_DIR, "manifest.json");

function walk(directory, relative = "") {
  const results = [];

  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    if (item.name.startsWith(".")) continue;

    const absolute = path.join(directory, item.name);
    const rel = relative ? relative + "/" + item.name : item.name;

    if (item.isDirectory()) {
      results.push(...walk(absolute, rel));
    } else if (
      item.isFile() &&
      item.name !== "index.html" &&
      item.name !== "manifest.json"
    ) {
      const stat = fs.statSync(absolute);
      results.push({
        path: "assets/" + rel.split(path.sep).join("/"),
        name: item.name,
        size: stat.size
      });
    }
  }

  return results;
}

const files = walk(ASSET_DIR).sort((a, b) =>
  a.path.localeCompare(b.path, "ja")
);

fs.writeFileSync(
  OUTPUT,
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    count: files.length,
    files
  }, null, 2) + "\n",
  "utf8"
);

console.log("Asset manifest generated: " + files.length + " files.");
