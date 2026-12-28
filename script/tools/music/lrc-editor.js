"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const state = { lines: [], audioUrl: null, fileName: "lyrics.lrc", activeIndex: -1 };
  const lineList = $("line-list");
  const previewList = $("preview-list");
  const audio = $("audio-player");

  const clampTime = value => Math.max(0, Number.isFinite(value) ? value : 0);
  function parseTime(value) {
    const match = String(value).trim().match(/^(\d{1,}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
    if (!match) return null;
    const fraction = (match[3] || "0").padEnd(2, "0").slice(0, 3);
    return Number(match[1]) * 60 + Number(match[2]) + Number(fraction) / (fraction.length === 3 ? 1000 : 100);
  }
  function formatTime(seconds) {
    const centiseconds = Math.round(clampTime(seconds) * 100);
    const minutes = Math.floor(centiseconds / 6000);
    const secs = Math.floor(centiseconds % 6000 / 100);
    const fraction = centiseconds % 100;
    return String(minutes).padStart(2, "0") + ":" + String(secs).padStart(2, "0") + "." + String(fraction).padStart(2, "0");
  }
  function parseLrc(text) {
    const meta = { ti: "", ar: "", al: "", by: "", offset: "0" };
    const lines = [];
    const timePattern = /\[(\d{1,}:\d{1,2}(?:[.,]\d{1,3})?)\]/g;
    for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const tags = [...raw.matchAll(timePattern)];
      const content = raw.replace(timePattern, "").trim();
      if (!tags.length) {
        const m = raw.match(/^\[(ti|ar|al|by|offset):\s*(.*?)\s*\]$/i);
        if (m) meta[m[1].toLowerCase()] = m[2];
        continue;
      }
      for (const tag of tags) {
        const time = parseTime(tag[1]);
        if (time !== null) lines.push({ time, text: content });
      }
    }
    lines.sort((a, b) => a.time - b.time);
    return { meta, lines };
  }
  function getMeta() {
    return {
      ti: $("meta-ti").value,
      ar: $("meta-ar").value,
      al: $("meta-al").value,
      by: $("meta-by").value,
      offset: $("meta-offset").value || "0"
    };
  }
  function setMeta(meta) {
    for (const key of ["ti", "ar", "al", "by", "offset"]) $("meta-" + key).value = meta[key] ?? (key === "offset" ? "0" : "");
  }
  function sortLines() {
    state.lines.sort((a, b) => a.time - b.time || a.order - b.order);
  }
  let orderCounter = 0;
  function renderLines() {
    sortLines();
    lineList.replaceChildren();
    previewList.replaceChildren();
    state.lines.forEach((line, index) => {
      const row = document.createElement("div");
      row.className = "lrc-line";
      const time = document.createElement("input");
      time.className = "lrc-time";
      time.type = "text";
      time.inputMode = "decimal";
      time.setAttribute("aria-label", "時刻 " + (index + 1));
      time.value = formatTime(line.time);
      time.addEventListener("change", () => {
        const parsed = parseTime(time.value);
        if (parsed === null) { time.value = formatTime(line.time); return; }
        line.time = parsed;
        renderLines();
      });
      const lyric = document.createElement("input");
      lyric.type = "text";
      lyric.value = line.text;
      lyric.placeholder = "歌詞を入力";
      lyric.setAttribute("aria-label", "歌詞 " + (index + 1));
      lyric.addEventListener("input", () => { line.text = lyric.value; renderPreviewOnly(); });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.title = "この行を削除";
      remove.setAttribute("aria-label", "この行を削除");
      remove.addEventListener("click", () => { state.lines.splice(state.lines.indexOf(line), 1); renderLines(); });
      row.append(time, lyric, remove);
      lineList.appendChild(row);

      const preview = document.createElement("div");
      preview.className = "lrc-preview-row";
      const stamp = document.createElement("time");
      stamp.textContent = formatTime(line.time);
      const text = document.createElement("span");
      text.textContent = line.text || "（歌詞なし）";
      preview.append(stamp, text);
      preview.addEventListener("click", () => {
        if (audio.src) { audio.currentTime = line.time; audio.play().catch(() => {}); }
      });
      preview.dataset.index = String(index);
      previewList.appendChild(preview);
    });
    updateSync();
  }
  function renderPreviewOnly() {
    [...previewList.children].forEach((el, index) => {
      const text = el.querySelector("span");
      if (text) text.textContent = state.lines[index]?.text || "（歌詞なし）";
    });
    updateSync();
  }
  function updateSync() {
    const now = audio.currentTime || 0;
    $("current-time").textContent = formatTime(now);
    const offset = Number($("meta-offset").value) || 0;
    const adjusted = now * 1000 - offset;
    let active = -1;
    for (let i = 0; i < state.lines.length; i++) {
      if (state.lines[i].time * 1000 <= adjusted) active = i;
      else break;
    }
    state.activeIndex = active;
    $("current-lyric").textContent = active >= 0 ? (state.lines[active].text || " ") : "ここに再生中の歌詞が表示されるよ。";
    [...previewList.children].forEach((el, index) => {
      el.classList.toggle("active", index === active);
      if (index === active && el.parentElement === previewList) {
        const top = el.offsetTop - previewList.offsetTop;
        if (top < previewList.scrollTop || top + el.offsetHeight > previewList.scrollTop + previewList.clientHeight) previewList.scrollTop = top - previewList.clientHeight / 2;
      }
    });
    [...lineList.children].forEach((el, index) => el.classList.toggle("active", index === active));
  }
  function exportLrc() {
    const meta = getMeta();
    const header = ["ti", "ar", "al", "by"].filter(k => meta[k]).map(k => "[" + k + ":" + meta[k] + "]");
    header.push("[offset:" + (Number(meta.offset) || 0) + "]");
    const body = [...state.lines].sort((a, b) => a.time - b.time || a.order - b.order).map(line => "[" + formatTime(line.time) + "]" + line.text);
    return [...header, ...body].join("\r\n") + "\r\n";
  }
  $("lrc-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = parseLrc(await file.text());
      setMeta(parsed.meta);
      state.lines = parsed.lines.map(line => ({ ...line, order: orderCounter++ }));
      state.fileName = file.name.replace(/\.[^.]+$/, "") + ".lrc";
      renderLines();
      $("file-status").textContent = file.name + " を読み込んだよ。 " + state.lines.length + " 行";
    } catch (error) {
      $("file-status").textContent = "読み込みに失敗したよ: " + error.message;
    }
    event.target.value = "";
  });
  $("audio-file").addEventListener("change", event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = URL.createObjectURL(file);
    audio.src = state.audioUrl;
    $("play-pause").disabled = false;
    $("stop-audio").disabled = false;
    $("add-at-playback").disabled = false;
    $("file-status").textContent = file.name + " を音源として読み込んだよ。";
    event.target.value = "";
  });
  $("new-file").addEventListener("click", () => {
    state.lines = [];
    setMeta({ offset: "0" });
    state.fileName = "lyrics.lrc";
    renderLines();
    $("file-status").textContent = "新しいLRCを作成中。";
  });
  function addLineAtCurrentTime() {
    const line = { time: audio.currentTime || 0, text: "", order: orderCounter++ };
    state.lines.push(line);
    renderLines();
    const index = state.lines.indexOf(line);
    const lyricInput = lineList.querySelectorAll(".lrc-line input")[index * 2 + 1];
    lyricInput?.focus();
    lyricInput?.scrollIntoView({ behavior: "smooth", block: "center" });
    $("file-status").textContent = formatTime(line.time) + " に歌詞行を追加したよ。歌詞を入力してね。";
  }
  $("add-bulk-lyrics").addEventListener("click", () => {
    const input = $("bulk-lyrics");
    const remaining = input.value.split(/\r?\n/);
    const nextIndex = remaining.findIndex(text => text.trim().length > 0);
    if (nextIndex === -1) {
      $("file-status").textContent = "先に歌詞を入力してね。";
      input.focus();
      return;
    }
    const text = remaining[nextIndex].trim();
    input.value = remaining.slice(nextIndex + 1).join("\n");
    const line = { time: audio.currentTime || 0, text, order: orderCounter++ };
    state.lines.push(line);
    renderLines();
    $("file-status").textContent = formatTime(line.time) + " に1行追加したよ。入力欄から追加した歌詞は消したよ。";
    $("add-bulk-lyrics").focus();
  });
  $("add-line").addEventListener("click", addLineAtCurrentTime);
  $("add-at-current").addEventListener("click", addLineAtCurrentTime);
  $("add-at-playback").addEventListener("click", addLineAtCurrentTime);
  $("save-file").addEventListener("click", () => {
    const blob = new Blob(["\uFEFF", exportLrc()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = state.fileName || "lyrics.lrc";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $("file-status").textContent = "LRCを書き出したよ。";
  });
  $("apply-shift").addEventListener("click", () => {
    const shift = Number($("shift-ms").value);
    if (!Number.isFinite(shift)) return;
    state.lines.forEach(line => line.time = clampTime(line.time + shift / 1000));
    renderLines();
    $("file-status").textContent = shift + " ms分、全行の時刻を調整したよ。";
  });
  $("play-pause").addEventListener("click", () => {
    if (audio.paused) audio.play().catch(error => $("file-status").textContent = "再生できなかったよ: " + error.message);
    else audio.pause();
  });
  $("stop-audio").addEventListener("click", () => { audio.pause(); audio.currentTime = 0; updateSync(); });
  let syncFrame = 0;
  function syncPlaybackFrame() {
    updateSync();
    if (!audio.paused && !audio.ended) syncFrame = requestAnimationFrame(syncPlaybackFrame);
  }
  audio.addEventListener("play", () => {
    $("play-pause").textContent = "一時停止";
    cancelAnimationFrame(syncFrame);
    syncFrame = requestAnimationFrame(syncPlaybackFrame);
  });
  audio.addEventListener("pause", () => {
    $("play-pause").textContent = "再生";
    cancelAnimationFrame(syncFrame);
    updateSync();
  });
  audio.addEventListener("timeupdate", updateSync);
  audio.addEventListener("seeked", updateSync);
  $("meta-offset").addEventListener("input", updateSync);
  window.addEventListener("beforeunload", () => { if (state.audioUrl) URL.revokeObjectURL(state.audioUrl); });
  renderLines();
})();