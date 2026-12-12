const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const ROOT = __dirname;
const ASSET_DIR = path.join(ROOT, "assets");
const OUTPUT = path.join(ASSET_DIR, "manifest.json");
const REDIRECTS_OUTPUT = path.join(ROOT, "_redirects");
const THUMB_DIR = path.join(ASSET_DIR, "thumbnails");
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "bmp"]);

let sharp;
try { sharp = require("sharp"); } catch { sharp = null; }

async function walk(directory, relative = "") {
  const results = [];

  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    if (item.name.startsWith(".")) continue;

    const absolute = path.join(directory, item.name);
    const rel = relative ? relative + "/" + item.name : item.name;

    if (item.isDirectory()) {
      if (item.name !== "thumbnails") {
        results.push(...await walk(absolute, rel));
      }
      continue;
    }

    if (!item.isFile() || item.name === "index.html" || item.name === "manifest.json") {
      continue;
    }

    const stat = fs.statSync(absolute);
    const entry = {
      path: "assets/" + rel.split(path.sep).join("/"),
      name: item.name,
      size: stat.size
    };
    const ext = path.extname(item.name).slice(1).toLowerCase();

    if (IMAGE_EXT.has(ext)) {
      const key = crypto.createHash("sha1").update(entry.path).update(fs.readFileSync(absolute)).digest("hex");
      const thumbName = key + ".webp";
      const thumbPath = path.join(THUMB_DIR, thumbName);

      try {
        if (sharp) {
          await sharp(absolute, { animated: false, limitInputPixels: 100000000 })
            .rotate()
            .resize({
              width: 360,
              height: 260,
              fit: "inside",
              withoutEnlargement: true
            })
            .webp({ quality: 42, effort: 4 })
            .toFile(thumbPath);
        } else {
          execFileSync("cwebp", ["-quiet", "-resize", "360", "260", "-q", "42", absolute, "-o", thumbPath]);
        }
        entry.thumbnail = "assets/thumbnails/" + thumbName;
      } catch (error) {
        console.warn("Thumbnail skipped: " + entry.path + " (" + error.message + ")");
      }
    }

    results.push(entry);
  }

  return results;
}

async function main() {
  fs.rmSync(THUMB_DIR, { recursive: true, force: true });
  fs.mkdirSync(THUMB_DIR, { recursive: true });

  const files = (await walk(ASSET_DIR)).sort((a, b) =>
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

  const folders = new Set();
  for (const file of files) {
    const parts = file.path.split("/");
    for (let i = 1; i < parts.length - 1; i++) {
      folders.add("/assets/" + parts.slice(1, i + 1).join("/") + "/");
    }
  }

  const redirects = [...folders].sort().map(folder =>
    folder + " /assets/index.html 200!"
  );
  fs.writeFileSync(REDIRECTS_OUTPUT, redirects.join("\n") + "\n", "utf8");

  const thumbnails = files.filter(file => file.thumbnail).length;
  console.log("Asset manifest generated: " + files.length + " files, " + thumbnails + " thumbnails, " + redirects.length + " folder routes.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
