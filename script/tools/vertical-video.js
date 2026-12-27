(() => {
  const $ = id => document.getElementById(id);
  const fileInput = $("vv-file");
  const video = $("vv-source");
  const canvas = $("vv-preview");
  const blurInput = $("vv-blur");
  const zoomInput = $("vv-zoom");
  const blurValue = $("vv-blur-value");
  const zoomValue = $("vv-zoom-value");
  const exportButton = $("vv-export");
  const status = $("vv-status");
  const progress = $("vv-progress");
  const progressText = $("vv-progress-text");
  const loadProgress = $("vv-load-progress");
  const loadText = $("vv-load-text");
  const engineProgress = $("vv-engine-progress");
  const engineText = $("vv-engine-text");
  const sizeLabel = $("vv-size");
  const speedSelect = $("vv-speed");
  const speedNote = $("vv-speed-note");
  const download = $("vv-download");
  const name = $("vv-name");
  const logBox = $("vv-log");
  const logCopy = $("vv-log-copy");
  const logClear = $("vv-log-clear");
  const logLines = [];
  const reportedCores = Math.max(1, Number(navigator.hardwareConcurrency) || 4);
  const threadChoices = [1, 2, 4, 6, 8];
  const fastestThreads = threadChoices.filter(n => n <= reportedCores && n <= 8).pop() || 1;
  speedSelect.value = String(fastestThreads);
  speedNote.textContent = `端末が報告した論理CPU数は${reportedCores}。初期設定は最大${fastestThreads}スレッド（利用可能な最大値）だよ。`;

  function log(message, level = "INFO") {
    const stamp = new Date().toLocaleTimeString("ja-JP", { hour12: false });
    const line = `[${stamp}] [${level}] ${String(message)}`;
    logLines.push(line);
    if (logLines.length > 300) logLines.shift();
    if (logBox) { logBox.textContent = logLines.join("\n"); logBox.scrollTop = logBox.scrollHeight; }
    if (level === "ERROR") console.error(line);
    else if (level === "WARN") console.warn(line);
    else console.info(line);
  }

  logCopy?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(logLines.join("\n")); log("ログをクリップボードへコピーしたよ"); }
    catch (error) { log("ログのコピーに失敗: " + (error?.message || error), "ERROR"); }
  });
  logClear?.addEventListener("click", () => { logLines.length = 0; log("ログを消去したよ"); });
  window.addEventListener("error", event => log(`JavaScriptエラー: ${event.message} (${event.filename}:${event.lineno})`, "ERROR"));
  window.addEventListener("unhandledrejection", event => log("未処理の非同期エラー: " + (event.reason?.message || event.reason), "ERROR"));

  let objectUrl = null;
  let outputUrl = null;
  let animationId = 0;
  let ffmpeg = null;
  let ffmpegMode = null;
  let ffmpegBlobUrls = [];
  let busy = false;
  let currentFile = null;
  let progressStartedAt = 0;
  let progressValue = 0;

  video.style.display = "block";
  video.style.width = "100%";
  video.style.maxHeight = "360px";
  video.style.marginTop = "12px";
  video.hidden = true;

  function draw(target, scale) {
    const w = target.width, h = target.height;
    if (!video.videoWidth || !video.videoHeight) return;
    const context = target.getContext("2d");
    if (!context) throw new Error("Canvas 2Dコンテキストを取得できません");
    const vw = video.videoWidth, vh = video.videoHeight;
    const cover = Math.max(w / vw, h / vh) * scale;
    const bw = vw * cover, bh = vh * cover;
    context.save();
    context.clearRect(0, 0, w, h);
    context.filter = `blur(${Number(blurInput.value) * (w / 1080)}px)`;
    context.drawImage(video, (w - bw) / 2, (h - bh) / 2, bw, bh);
    context.filter = "none";
    context.fillStyle = "rgba(0,0,0,.12)";
    context.fillRect(0, 0, w, h);
    const fgH = w * vh / vw;
    context.drawImage(video, 0, (h - fgH) / 2, w, fgH);
    context.restore();
  }

  function previewFrame() {
    draw(canvas, Number(zoomInput.value) / 100);
    if (!video.paused && !video.ended) animationId = requestAnimationFrame(previewFrame);
  }

  function updateLabels() {
    blurValue.value = blurInput.value + "px";
    zoomValue.value = (Number(zoomInput.value) / 100).toFixed(2).replace(/0+$/, "").replace(/\.$/, "") + "倍";
    if (video.videoWidth) draw(canvas, Number(zoomInput.value) / 100);
  }
  blurInput.addEventListener("input", updateLabels);
  zoomInput.addEventListener("input", updateLabels);
  video.addEventListener("play", () => {
    cancelAnimationFrame(animationId);
    previewFrame();
  });
  video.addEventListener("pause", () => {
    cancelAnimationFrame(animationId);
    draw(canvas, Number(zoomInput.value) / 100);
  });
  video.addEventListener("seeked", () => draw(canvas, Number(zoomInput.value) / 100));

  video.addEventListener("loadstart", () => {
    loadProgress.hidden = false;
    loadProgress.removeAttribute("value");
    loadText.hidden = false;
    loadText.textContent = "動画のプレビューを準備中…";
    status.textContent = "動画ファイルを読み込んでいるよ…";
  });
  video.addEventListener("loadedmetadata", () => {
    const size = getOutputSize();
    sizeLabel.textContent = `自動選択された出力サイズ：${size.width}×${size.height}`;
    status.textContent = `動画情報を読み込んだよ：${video.videoWidth}×${video.videoHeight} / ${formatTime(video.duration)}`;
  });
  video.addEventListener("loadeddata", () => {
    if (!video.videoWidth) return;
    try {
      draw(canvas, Number(zoomInput.value) / 100);
      loadProgress.value = 100;
      loadText.textContent = "プレビュー準備完了";
      setTimeout(() => {
        loadProgress.hidden = true;
        loadText.hidden = true;
      }, 700);
      exportButton.disabled = false;
      status.textContent = "プレビュー準備完了。書き出しできるよ。";
    } catch (error) {
      console.error(error);
      loadProgress.hidden = true;
      loadText.hidden = true;
      status.textContent = "動画は読み込めたけど、プレビューの描画に失敗したよ。";
    }
  });
  video.addEventListener("error", () => {
    loadProgress.hidden = true;
    loadText.hidden = true;
    const reasons = {
      1: "読み込みが中断されたよ。",
      2: "ファイルの読み込み中にエラーが起きたよ。",
      3: "動画のデコードに失敗したよ。映像コーデックが非対応の可能性があるよ。",
      4: "この動画形式またはコーデックはブラウザで再生できないよ。"
    };
    status.textContent = reasons[video.error?.code] || "動画を読み込めなかったよ。";
    exportButton.disabled = true;
  });

  function getOutputSize() {
    const width = Math.max(2, Math.min(1080, Math.floor(video.videoHeight / 2) * 2));
    const height = Math.floor(width * 16 / 9 / 2) * 2;
    return { width, height };
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "--:--";
    const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
    return m + ":" + String(s).padStart(2, "0");
  }

  function makeBlobUrl(blob) {
    return URL.createObjectURL(blob);
  }

  async function toBlobURL(url, mime) {
    const fileName = decodeURIComponent(new URL(url).pathname.split("/").pop() || "engine file");
    engineProgress.hidden = false;
    engineProgress.removeAttribute("value");
    engineText.hidden = false;
    engineText.textContent = "読み込み中：" + fileName;
    log(`取得開始: ${fileName} / ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error("変換エンジンを取得できません: HTTP " + response.status);
    const total = Number(response.headers.get("content-length")) || 0;
    const chunks = [];
    let loaded = 0;
    if (response.body && response.body.getReader) {
      const reader = response.body.getReader();
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        chunks.push(result.value);
        loaded += result.value.byteLength;
        if (total > 0) {
          const percent = Math.min(100, loaded / total * 100);
          engineProgress.value = percent;
          engineText.textContent = "読み込み中：" + fileName + "（" + percent.toFixed(1) + "% / " + (loaded / 1048576).toFixed(1) + " MB / " + (total / 1048576).toFixed(1) + " MB）";
        } else {
          engineProgress.removeAttribute("value");
          engineText.textContent = "読み込み中：" + fileName + "（" + (loaded / 1048576).toFixed(1) + " MB）";
        }
      }
    } else {
      const blob = await response.blob();
      chunks.push(blob);
      loaded = blob.size;
    }
    engineProgress.value = 100;
    log(`取得完了: ${fileName} (${(loaded / 1048576).toFixed(1)} MB)`);
    engineText.textContent = "読み込み完了：" + fileName + "（" + (loaded / 1048576).toFixed(1) + " MB）";
    const blobUrl = makeBlobUrl(new Blob(chunks, { type: mime }));
    ffmpegBlobUrls.push(blobUrl);
    return blobUrl;
  }

  function cleanupEngine() {
    log("変換エンジンを解放中");
    if (ffmpeg) {
      try { ffmpeg.terminate(); } catch (_) {}
      ffmpeg = null;
    }
    ffmpegMode = null;
    ffmpegBlobUrls.forEach(url => URL.revokeObjectURL(url));
    ffmpegBlobUrls = [];
  }

  async function loadEngine(wantThreads) {
    const isolated = window.crossOriginIsolated && typeof SharedArrayBuffer !== "undefined";
    const useMulti = wantThreads > 1 && isolated;
    const actualThreads = useMulti ? wantThreads : 1;
    const mode = useMulti ? "multi" : "single";
    log(`エンジン準備開始: 要求=${wantThreads}スレッド / 実際=${actualThreads}スレッド / mode=${mode} / crossOriginIsolated=${!!window.crossOriginIsolated} / SharedArrayBuffer=${typeof SharedArrayBuffer !== "undefined"}`);
    if (ffmpeg && ffmpeg.loaded && ffmpegMode === mode) return { threads: actualThreads, multi: useMulti };

    cleanupEngine();
    if (!window.FFmpegWASM?.FFmpeg) {
      throw new Error("FFmpegの読み込み用スクリプトが見つからないよ。ページを再読み込みしてね。");
    }
    ffmpeg = new FFmpegWASM.FFmpeg();
    ffmpegMode = mode;
    ffmpeg.on("log", ({ message }) => {
      if (message) log("FFmpeg: " + message, /error|failed/i.test(message) ? "WARN" : "ENGINE");
    });
    ffmpeg.on("progress", ({ progress: ratio }) => {
      if (!busy || !Number.isFinite(ratio)) return;
      const percent = Math.max(0, Math.min(99, ratio * 100));
      progressValue = Math.max(progressValue, percent);
      const elapsed = (performance.now() - progressStartedAt) / 1000;
      const rate = percent > 0 ? percent / Math.max(elapsed, 0.1) : 0;
      const remaining = rate > 0 ? (100 - percent) / rate : 0;
      progress.value = progressValue;
      progressText.textContent = `${Math.floor(progressValue)}%（処理中・残り約${formatTime(remaining)}）`;
    });

    const base = useMulti
      ? "https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.10/dist/umd"
      : "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
    status.textContent = useMulti
      ? "高速変換エンジンを読み込んでいるよ…（初回は少し時間がかかるよ）"
      : "省メモリエンジンを読み込んでいるよ…（初回は少し時間がかかるよ）";

    const config = {
      coreURL: await toBlobURL(base + "/ffmpeg-core.js", "text/javascript"),
      wasmURL: await toBlobURL(base + "/ffmpeg-core.wasm", "application/wasm")
    };
    if (useMulti) {
      config.workerURL = await toBlobURL(base + "/ffmpeg-core.worker.js", "text/javascript");
    }
    engineProgress.hidden = false;
    engineProgress.removeAttribute("value");
    engineText.textContent = "変換エンジンを初期化中…（WASMを起動しています）";
    log("WASM初期化開始");
    let loadTimer;
    try {
      await Promise.race([
        ffmpeg.load(config).then(result => { log("FFmpeg.load() 完了"); return result; }),
        new Promise((_, reject) => {
          loadTimer = setTimeout(() => reject(new Error("エンジン初期化が60秒以内に完了しませんでした")), 60000);
        })
      ]);
    } catch (error) {
      clearTimeout(loadTimer);
      log("エンジン初期化エラー: " + (error?.message || error), "ERROR");
      if (useMulti) {
        log("複数スレッド起動失敗。1スレッド版へフォールバック", "WARN");
        status.textContent = "マルチスレッドの起動に失敗したため、省メモリの1スレッドへ切り替えるよ…";
        engineText.textContent = "複数スレッドを起動できなかったため、1スレッド版を準備中…";
        cleanupEngine();
        return loadEngine(1);
      }
      throw error;
    }
    clearTimeout(loadTimer);
    engineProgress.value = 100;
    log(`エンジン起動成功: ${actualThreads}スレッド`);
    engineText.textContent = "変換エンジンの準備が完了したよ";
    return { threads: actualThreads, multi: useMulti };
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      status.textContent = "動画ファイルを選択してね。";
      return;
    }
    currentFile = file;
    log(`動画選択: ${file.name} (${(file.size / 1048576).toFixed(1)} MB / ${file.type || "MIME不明"})`);
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    video.pause();
    video.src = objectUrl;
    video.hidden = false;
    video.preload = "auto";
    video.load();
    name.textContent = file.name;
    download.hidden = true;
    exportButton.disabled = true;
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      outputUrl = null;
    }
    status.textContent = "動画を読み込み中…";
  });

  speedSelect.addEventListener("change", () => {
    const threads = Number(speedSelect.value);
    speedNote.textContent = threads === 1
      ? "1スレッドで処理するよ。速度は控えめだけど、メモリ使用量を抑えやすいよ。"
      : `${threads}スレッドで処理するよ。速度が上がる場合があるけど、メモリ使用量も増えるよ。`;
  });

  exportButton.addEventListener("click", async () => {
    if (!currentFile || !video.videoWidth || busy) return;
    busy = true;
    log(`変換開始: ${currentFile.name} / 指定スレッド=${speedSelect.value}`);
    exportButton.disabled = true;
    fileInput.disabled = true;
    speedSelect.disabled = true;
    download.hidden = true;
    progress.hidden = false;
    progress.value = 0;
    progressText.hidden = false;
    progressText.textContent = "0%（変換エンジンを準備中）";
    progressValue = 0;
    progressStartedAt = performance.now();

    const selectedThreads = Number(speedSelect.value);
    let mounted = false;
    let inputPath = "/input/" + currentFile.name;
    const outputPath = "/output.mp4";

    try {
      const engine = await loadEngine(selectedThreads);
      if (selectedThreads > 1 && !engine.multi) {
        speedNote.textContent = "この環境ではマルチスレッドを使えないため、1スレッドで処理するよ。";
      } else {
        speedNote.textContent = engine.multi
          ? `マルチスレッド有効：${engine.threads}スレッド`
          : "省メモリモード：1スレッド";
      }

      log("入力動画をFFmpegへ渡す処理を開始");
      status.textContent = "動画ファイルを変換エンジンに渡しているよ…";
      try {
        await ffmpeg.createDir("/input");
        await ffmpeg.mount("WORKERFS", { files: [currentFile] }, "/input");
        mounted = true;
      } catch (mountError) {
        console.warn("WORKERFS mount unavailable; fallback to memory copy", mountError);
        const data = new Uint8Array(await currentFile.arrayBuffer());
        inputPath = "/input.mp4";
        await ffmpeg.writeFile(inputPath, data);
      }

      const { width, height } = getOutputSize();
      const zoom = Number(zoomInput.value) / 100;
      const bgW = Math.ceil(width * zoom / 2) * 2;
      const bgH = Math.ceil(height * zoom / 2) * 2;
      const blur = Number(blurInput.value);
      // Blur the enlarged background at quarter resolution, then upscale it.
      // This cuts the expensive blur workload to roughly 1/16 while keeping
      // the foreground at full output resolution.
      const bgSmallW = Math.max(2, Math.ceil(bgW / 4 / 2) * 2);
      const bgSmallH = Math.max(2, Math.ceil(bgH / 4 / 2) * 2);
      const cropSmallW = Math.max(2, Math.ceil(width / 4 / 2) * 2);
      const cropSmallH = Math.max(2, Math.ceil(height / 4 / 2) * 2);
      const smallBlur = Math.max(1, Math.round(blur / 4));
      const filter = `[0:v]scale=${bgSmallW}:${bgSmallH}:force_original_aspect_ratio=increase,crop=${cropSmallW}:${cropSmallH},boxblur=${smallBlur}:2,scale=${width}:${height}:flags=bilinear[bg];[0:v]scale=${width}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]`;
      const args = [
        "-i", inputPath,
        "-filter_complex", filter,
        "-map", "[v]",
        "-map", "0:a?",
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-crf", "23",
        "-threads:v", String(engine.threads),
        "-filter_complex_threads", String(engine.threads),
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart",
        "-shortest",
        outputPath
      ];

      status.textContent = `変換中… ${width}×${height} / ${engine.threads}スレッド`;
      progressStartedAt = performance.now();
      log(`FFmpeg変換コマンド開始: ${width}x${height} / encoderThreads=${engine.threads} / filterThreads=${engine.threads} / preset=ultrafast`);
      await ffmpeg.exec(args);
      log("FFmpeg変換コマンド完了");
      progress.value = 100;
      progressText.textContent = "100%（書き出し完了・保存データを準備中）";

      const data = await ffmpeg.readFile(outputPath);
      const blob = new Blob([data.buffer], { type: "video/mp4" });
      outputUrl = URL.createObjectURL(blob);
      download.href = outputUrl;
      download.download = (currentFile.name.replace(/\.[^.]+$/, "") || "video") + "-vertical.mp4";
      download.textContent = "変換した動画を保存（" + (blob.size / 1024 / 1024).toFixed(1) + " MB）";
      download.hidden = false;
      log(`変換成功: ${(blob.size / 1048576).toFixed(1)} MB`);
      status.textContent = "変換が完了したよ。下のリンクから保存してね。";
    } catch (error) {
      log("動画変換エラー: " + (error?.stack || error?.message || String(error)), "ERROR");
      console.error("動画変換エラー", error);
      status.textContent = "変換に失敗したよ：" + (error?.message || String(error));
    } finally {
      if (ffmpeg && ffmpeg.loaded) {
        try { await ffmpeg.deleteFile(outputPath); } catch (_) {}
        if (mounted) {
          try { await ffmpeg.unmount("/input"); } catch (_) {}
        } else {
          try { await ffmpeg.deleteFile("/input.mp4"); } catch (_) {}
        }
        try { await ffmpeg.deleteDir("/input"); } catch (_) {}
      }
      log("変換処理の後片付け完了");
      busy = false;
      exportButton.disabled = !currentFile || !video.videoWidth;
      fileInput.disabled = false;
      speedSelect.disabled = false;
    }
  });

  window.addEventListener("beforeunload", () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    cleanupEngine();
  });

  log("ページスクリプト起動完了");
  log(`ブラウザ環境: ${navigator.userAgent}`);
  log(`分離状態: crossOriginIsolated=${!!window.crossOriginIsolated}`);
  log(`CPU情報: hardwareConcurrency=${reportedCores} / 初期スレッド数=${fastestThreads}`);
  updateLabels();
})();