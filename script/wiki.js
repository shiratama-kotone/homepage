var pageList = [];
var pageMap = Object.create(null);
var linkedPages = new Set();
var linkPattern = null;

function normalizePath(path) {
  return String(path || "")
    .replace(/index\.html$/, "")
    .replace(/\.html$/, "")
    .replace(/\/$/, "");
}

function getCurrentPath() {
  return normalizePath(location.pathname);
}

async function loadPages() {
  var response = await fetch("/wiki/pages.json", {
    cache: "no-cache"
  });

  if (!response.ok) {
    throw new Error("Wiki index: HTTP " + response.status);
  }

  var pages = await response.json();

  if (!Array.isArray(pages)) {
    throw new Error("Wiki index must be an array");
  }

  pages.forEach(function(page) {
    if (
      !page ||
      typeof page.title !== "string" ||
      typeof page.url !== "string" ||
      !page.url.startsWith("/wiki/")
    ) return;

    [page.title].concat(
      Array.isArray(page.aliases) ? page.aliases : []
    ).forEach(function(name) {
      if (
        typeof name !== "string" ||
        !name.trim() ||
        Object.prototype.hasOwnProperty.call(pageMap, name)
      ) return;

      pageMap[name] = page.url;
      pageList.push(name);
    });
  });

  pageList.sort(function(a, b) {
    return b.length - a.length || a.localeCompare(b, "ja");
  });

  if (pageList.length) {
    var escaped = pageList.map(escapeRegExp);
    linkPattern = new RegExp(escaped.join("|"), "gu");
  }
}

function escapeRegExp(value) {
  return Array.from(value).map(function(char) {
    return "\\^$.*+?()[]{}|".indexOf(char) !== -1
      ? "\\" + char
      : char;
  }).join("");
}

function isHeading(tag) {
  return /^H[1-6]$/.test(tag);
}

function linkifyTextNode(node) {
  if (!linkPattern || !node.nodeValue) return;

  var value = node.nodeValue;
  linkPattern.lastIndex = 0;

  var fragment = document.createDocumentFragment();
  var last = 0;
  var match;
  var changed = false;
  var currentPath = getCurrentPath();

  while ((match = linkPattern.exec(value)) !== null) {
    var name = match[0];
    var url = pageMap[name];
    var normalized = normalizePath(url);

    var asciiWord = /^[A-Za-z0-9]+$/.test(name);

    var before = match.index > 0
      ? value.charAt(match.index - 1)
      : "";

    var after = match.index + name.length < value.length
      ? value.charAt(match.index + name.length)
      : "";

    if (
      asciiWord &&
      (/[A-Za-z0-9]/.test(before) || /[A-Za-z0-9]/.test(after))
    ) continue;

    if (match.index > last) {
      fragment.appendChild(
        document.createTextNode(value.slice(last, match.index))
      );
    }

    if (
      normalized !== currentPath &&
      !linkedPages.has(normalized)
    ) {
      var anchor = document.createElement("a");
      anchor.href = url;
      anchor.textContent = name;

      fragment.appendChild(anchor);
      linkedPages.add(normalized);
      changed = true;
    } else {
      fragment.appendChild(document.createTextNode(name));
    }

    last = match.index + name.length;
  }

  if (!changed) return;

  if (last < value.length) {
    fragment.appendChild(
      document.createTextNode(value.slice(last))
    );
  }

  node.parentNode.replaceChild(fragment, node);
}

function walk(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    linkifyTextNode(node);
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;

  var tag = node.tagName;

  if (
    tag === "A" ||
    tag === "CODE" ||
    tag === "PRE" ||
    tag === "SCRIPT" ||
    tag === "STYLE" ||
    tag === "TEXTAREA" ||
    tag === "INPUT" ||
    tag === "BUTTON" ||
    node.isContentEditable
  ) return;

  if (
    node.classList.contains("breadcrumb") ||
    isHeading(tag)
  ) return;

  Array.from(node.childNodes).forEach(walk);
}

function autoLink(root) {
  if (!root) return;

  linkedPages.clear();
  walk(root);
}

function installAccordions() {
  document.querySelectorAll(".accordion").forEach(function(accordion) {
    var button = accordion.querySelector(".accordion-button");
    var icon = accordion.querySelector(".accordion-icon");
    var content = accordion.querySelector(".accordion-content");

    if (!button || !icon || !content) return;

    var open = false;

    function update() {
      accordion.classList.toggle("open", open);

      content.style.height = open
        ? content.scrollHeight + "px"
        : "0px";

      button.setAttribute("aria-expanded", String(open));

      icon.innerHTML = open
        ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" aria-hidden="true"><path d="M260-448h440.67v-66.67H260V-448Z"/></svg>'
        : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" aria-hidden="true"><path d="M446.67-280h66.66v-166.67H680v-66.66H513.33V-680h-66.66v166.67H280v66.66h166.67V-280Z"/></svg>';
    }

    button.addEventListener("click", function() {
      open = !open;
      update();
    });

    update();
  });
}

function installWarnings() {
  // Google Material Symbolsを自動読み込み
  if (!document.querySelector("#material-symbols-font")) {
    var link = document.createElement("link");

    link.id = "material-symbols-font";
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,400,1,0&icon_names=warning";

    document.head.appendChild(link);
  }

  // アイコン用CSSを自動追加
  if (!document.querySelector("#material-symbols-style")) {
    var style = document.createElement("style");

    style.id = "material-symbols-style";
    style.textContent = `
      .material-symbols-outlined {
        font-family: "Material Symbols Outlined";
        font-weight: normal;
        font-style: normal;
        font-size: 24px;
        line-height: 1;
        letter-spacing: normal;
        text-transform: none;
        display: inline-block;
        white-space: nowrap;
        word-wrap: normal;
        direction: ltr;
        font-feature-settings: "liga";
        -webkit-font-feature-settings: "liga";
        -webkit-font-smoothing: antialiased;
        flex-shrink: 0;
      }
    `;

    document.head.appendChild(style);
  }

  var markup = {
    "sexual-warning":
      '<span class="material-symbols-outlined" aria-hidden="true">warning</span>' +
      '<div class="sexual-warning-content"><strong>注意</strong>このページには、性的な表現や描写、性的な内容を含む記述があります。閲覧する際はご注意ください。</div>',

    "ai-warning":
      '<span class="material-symbols-outlined" aria-hidden="true">warning</span>' +
      '<div class="ai-warning-content"><strong>AI生成コンテンツに関する注意</strong>このページの文章・画像・その他の内容には、AIによって生成されたもの、またはAI生成の内容を一部に含むものがあります。</div>'
  };

  Object.keys(markup).forEach(function(className) {
    document.querySelectorAll("." + className).forEach(function(element) {
      element.innerHTML = markup[className];
    });
  });
}

window.addEventListener("DOMContentLoaded", async function() {
  try {
    await loadPages();
    autoLink(document.querySelector(".content"));
  } catch (error) {
    console.error("Wiki auto-link failed:", error);
  }

  installAccordions();
  installWarnings();
});