import { SoundTouchNode, processOffline } from "https://esm.sh/@soundtouchjs/audio-worklet@2.1.1";

(() => {
  const $ = (id) => document.getElementById(id);
  const fileInput = $("key-file");
  const slider = $("key-slider");
  const valueLabel = $("key-value");
  const noteLabel = $("key-note");
  const playButton = $("key-play");
  const pauseButton = $("key-pause");
  const stopButton = $("key-stop");
  const seek = $("key-seek");
  const exportButton = $("key-export");
  const progress = $("key-progress");
  const status = $("key-status");
  const download = $("key-download");
  const processorUrl = "/assets/soundtouch-processor.js";

  function setProgress(percent, message) {
    progress.hidden = false;
    progress.max = 100;
    progress.value = Math.max(0, Math.min(100, percent));
    if (message) status.textContent = message;
  }

  let audioBuffer = null;
  let sourceFile = null;
  let audioContext = null;
  let shifter = null;
  let source = null;
  let gain = null;
  let semitones = 0;
  let startedAt = 0;
  let offset = 0;
  let playing = false;
  let animationFrame = 0;
  let activeUrl = null;

  const formatTime = (seconds) => {
    if (!Number.isFinite(seconds)) return "0:00";
    const s = Math.max(0, Math.floor(seconds));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

  const getShiftName = (amount) => amount === 0 ? "原曲のまま" : (amount > 0 ? "+" : "") + amount + " 半音";

  function clearDownload() {
    download.hidden = true;
    if (activeUrl) {
      URL.revokeObjectURL(activeUrl);
      activeUrl = null;
    }
  }

  function updateShift() {
    semitones = Number(slider.value);
    valueLabel.textContent = semitones > 0 ? "+" + semitones : semitones < 0 ? String(semitones) : "±0";
    if (shifter && audioContext) shifter.pitchSemitones.setTargetAtTime(semitones, audioContext.currentTime, 0.03);
    noteLabel.textContent = getShiftName(semitones);
    $("key-down").disabled = !audioBuffer || semitones <= -12;
    $("key-up").disabled = !audioBuffer || semitones >= 12;
    $("key-reset").disabled = !audioBuffer || semitones === 0;
    clearDownload();
    status.textContent = "";
  }

  function stopSource() {
    if (source) {
      try { source.stop(); } catch (_) {}
      try { source.disconnect(); } catch (_) {}
      source = null;
    }
  }

  function updateSeek() {
    if (!audioBuffer) return;
    const current = playing ? offset + (audioContext.currentTime - startedAt) : offset;
    const clamped = Math.min(current, audioBuffer.duration);
    $("key-current").textContent = formatTime(clamped);
    seek.value = String(Math.round((clamped / audioBuffer.duration) * 1000));
    if (playing && clamped >= audioBuffer.duration) {
      playing = false;
      offset = 0;
      stopSource();
      playButton.disabled = false;
      pauseButton.disabled = true;
      $("key-current").textContent = formatTime(audioBuffer.duration);
      seek.value = "1000";
      cancelAnimationFrame(animationFrame);
      return;
    }
    if (playing) animationFrame = requestAnimationFrame(updateSeek);
  }

  async function ensureAudio() {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      await SoundTouchNode.register(audioContext, processorUrl);
      shifter = new SoundTouchNode({ context: audioContext });
      gain = audioContext.createGain();
      gain.gain.value = 1;
      shifter.connect(gain);
      gain.connect(audioContext.destination);
      shifter.pitchSemitones.value = semitones;
    }
    if (audioContext.state === "suspended") await audioContext.resume();
  }

  function startAt(position) {
    stopSource();
    source = audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(shifter);
    source.onended = () => {
      if (playing && offset + (audioContext.currentTime - startedAt) >= audioBuffer.duration - 0.08) {
        playing = false;
        offset = 0;
        playButton.disabled = false;
        pauseButton.disabled = true;
        seek.value = "0";
        $("key-current").textContent = "0:00";
        cancelAnimationFrame(animationFrame);
      }
    };
    offset = position;
    startedAt = audioContext.currentTime;
    playing = true;
    source.start(0, position);
    playButton.disabled = true;
    pauseButton.disabled = false;
    stopButton.disabled = false;
    updateSeek();
  }

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    clearDownload();
    fileInput.disabled = true;
    setProgress(0, "音声ファイルを読み込み中… 0%");
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 65);
            setProgress(percent, "音声ファイルを読み込み中… " + Math.round((event.loaded / event.total) * 100) + "%");
          }
        };
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error("ファイルを読み込めなかったよ"));
        reader.readAsArrayBuffer(file);
      });
      setProgress(70, "音声データを解析中…");
      const decodeContext = new (window.AudioContext || window.webkitAudioContext)();
      const decoded = await decodeContext.decodeAudioData(data);
      setProgress(95, "音声データを準備中…");
      await decodeContext.close();
      stopSource();
      playing = false;
      offset = 0;
      cancelAnimationFrame(animationFrame);
      if (audioContext) {
        try { await audioContext.close(); } catch (_) {}
      }
      audioContext = null;
      shifter = null;
      gain = null;
      audioBuffer = decoded;
      sourceFile = file;
      semitones = 0;
      slider.value = "0";
      slider.disabled = false;
      updateShift();
      $("key-file-name").textContent = file.name;
      $("key-duration").textContent = formatTime(audioBuffer.duration);
      $("key-total").textContent = formatTime(audioBuffer.duration);
      $("key-current").textContent = "0:00";
      seek.value = "0";
      seek.disabled = false;
      playButton.disabled = false;
      pauseButton.disabled = true;
      stopButton.disabled = false;
      exportButton.disabled = false;
      progress.value = 100;
      status.textContent = "読み込み完了！キーを変更して試聴できるよ。";
      window.setTimeout(() => { progress.hidden = true; progress.value = 0; }, 900);
    } catch (error) {
      audioBuffer = null;
      sourceFile = null;
      progress.hidden = true;
      status.textContent = "この音声ファイルを読み込めなかったよ。別の形式のファイルを試してみてね。";
      console.error(error);
    } finally {
      fileInput.disabled = false;
    }
  });

  slider.addEventListener("input", updateShift);
  $("key-down").addEventListener("click", () => { slider.value = String(Math.max(-12, semitones - 1)); updateShift(); });
  $("key-up").addEventListener("click", () => { slider.value = String(Math.min(12, semitones + 1)); updateShift(); });
  $("key-reset").addEventListener("click", () => { slider.value = "0"; updateShift(); });

  playButton.addEventListener("click", async () => {
    if (!audioBuffer) return;
    try {
      status.textContent = "再生準備中…";
      await ensureAudio();
      startAt(offset >= audioBuffer.duration ? 0 : offset);
      status.textContent = "";
    } catch (error) {
      console.error(error);
      status.textContent = "再生を開始できなかったよ。ブラウザを再読み込みして試してみてね。";
    }
  });

  pauseButton.addEventListener("click", () => {
    if (!playing || !audioContext) return;
    offset = Math.min(audioBuffer.duration, offset + (audioContext.currentTime - startedAt));
    playing = false;
    stopSource();
    cancelAnimationFrame(animationFrame);
    playButton.disabled = false;
    pauseButton.disabled = true;
    updateSeek();
  });

  stopButton.addEventListener("click", () => {
    if (!audioBuffer) return;
    playing = false;
    offset = 0;
    stopSource();
    cancelAnimationFrame(animationFrame);
    playButton.disabled = false;
    pauseButton.disabled = true;
    $("key-current").textContent = "0:00";
    seek.value = "0";
  });

  seek.addEventListener("input", () => {
    if (!audioBuffer) return;
    const next = (Number(seek.value) / 1000) * audioBuffer.duration;
    if (playing) startAt(next);
    else {
      offset = next;
      $("key-current").textContent = formatTime(next);
    }
  });

  function encodeWav(buffer) {
    const channels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const frames = buffer.length;
    const blockAlign = channels * 2;
    const dataSize = frames * blockAlign;
    const output = new ArrayBuffer(44 + dataSize);
    const view = new DataView(output);
    const writeString = (at, string) => {
      for (let i = 0; i < string.length; i++) view.setUint8(at + i, string.charCodeAt(i));
    };
    writeString(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeString(36, "data");
    view.setUint32(40, dataSize, true);
    const channelData = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i));
    let at = 44;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < channels; c++) {
        const sample = Math.max(-1, Math.min(1, channelData[c][i]));
        view.setInt16(at, sample < 0 ? sample * 32768 : sample * 32767, true);
        at += 2;
      }
    }
    return new Blob([output], { type: "audio/wav" });
  }

  function outputDetails(file) {
    const name = file.name || "audio";
    const dot = name.lastIndexOf(".");
    const ext = (dot > 0 ? name.slice(dot + 1) : "wav").toLowerCase();
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const supported = {
      wav: { format: "wav", mime: "audio/wav" },
      mp3: { format: "mp3", mime: "audio/mpeg", options: { bitrate: 192 } },
      m4a: { format: "m4a", mime: "audio/mp4", nativeAac: true, options: { bitrate: 192 } },
      mp4: { format: "mp4", mime: "audio/mp4", nativeAac: true, options: { bitrate: 192 } },
      aac: { format: "aac", mime: "audio/aac", nativeAac: true, options: { bitrate: 192 } },
      ogg: { format: "ogg", mime: "audio/ogg", options: { quality: 5 } },
      flac: { format: "flac", mime: "audio/flac" },
      opus: { format: "opus", mime: "audio/ogg", options: { bitrate: 160 } },
      webm: { format: "webm", mime: "audio/webm", options: { bitrate: 160 } }
    };
    if (!supported[ext]) throw new Error("この拡張子の書き出しには対応していないよ: ." + ext);
    return { ext, stem, ...supported[ext] };
  }

  async function encodeNativeAac(buffer, details) {
    if (!window.AudioEncoder || !window.AudioData || typeof window.AudioEncoder.isConfigSupported !== "function") {
      throw new Error("このブラウザはAACエンコードに対応していないよ。別の形式で試してね。");
    }
    const sampleRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    const frequencyIndex = sampleRates.indexOf(buffer.sampleRate);
    const channelCount = buffer.numberOfChannels;
    if (frequencyIndex < 0 || channelCount < 1 || channelCount > 2) {
      throw new Error("AACは対応するサンプルレートのモノラル・ステレオ音源に限られるよ。");
    }

    const config = {
      codec: "mp4a.40.2",
      sampleRate: buffer.sampleRate,
      numberOfChannels: channelCount,
      bitrate: 192000
    };
    const support = await window.AudioEncoder.isConfigSupported(config);
    if (!support.supported) {
      throw new Error("このブラウザではAACエンコードに対応していないよ。別の形式で試してね。");
    }

    setProgress(62, "ブラウザ内のAACエンコーダーを準備中…");
    const packets = [];
    let audioSpecificConfig = null;
    let encoderError = null;
    const encoder = new window.AudioEncoder({
      output(chunk, metadata) {
        const description = metadata && metadata.decoderConfig && metadata.decoderConfig.description;
        if (description && !audioSpecificConfig) {
          audioSpecificConfig = description instanceof ArrayBuffer
            ? new Uint8Array(description)
            : new Uint8Array(description.buffer, description.byteOffset, description.byteLength);
        }
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        packets.push(bytes);
      },
      error(error) {
        encoderError = error;
      }
    });

    try {
      encoder.configure(support.config || config);
      const chunkSize = 4096;
      for (let start = 0; start < buffer.length; start += chunkSize) {
        const end = Math.min(buffer.length, start + chunkSize);
        const frameCount = end - start;
        const planar = new Float32Array(frameCount * channelCount);
        for (let channel = 0; channel < channelCount; channel++) {
          planar.set(buffer.getChannelData(channel).subarray(start, end), channel * frameCount);
        }
        const audioData = new window.AudioData({
          format: "f32-planar",
          sampleRate: buffer.sampleRate,
          numberOfFrames: frameCount,
          numberOfChannels: channelCount,
          timestamp: Math.round(start * 1000000 / buffer.sampleRate),
          data: planar
        });
        encoder.encode(audioData);
        audioData.close();

        if (encoder.encodeQueueSize > 8) {
          await new Promise((resolve) => {
            const onDequeue = () => {
              encoder.removeEventListener("dequeue", onDequeue);
              resolve();
            };
            encoder.addEventListener("dequeue", onDequeue, { once: true });
            if (encoder.encodeQueueSize <= 8) {
              encoder.removeEventListener("dequeue", onDequeue);
              resolve();
            }
          });
        }
        const ratio = end / buffer.length;
        setProgress(68 + Math.round(ratio * 29), "AACエンコード中… " + Math.round(ratio * 100) + "%");
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }

      await encoder.flush();
      if (encoderError) throw encoderError;
      encoder.close();
      if (!packets.length) throw new Error("AACの音声データを生成できなかったよ。");

      if (!audioSpecificConfig) {
        audioSpecificConfig = new Uint8Array([
          (2 << 3) | (frequencyIndex >> 1),
          ((frequencyIndex & 1) << 7) | (channelCount << 3)
        ]);
      }

      let output;
      if (details.ext === "aac") {
        const parts = [];
        let total = 0;
        for (const packet of packets) {
          const frameLength = packet.length + 7;
          if (frameLength > 8191) throw new Error("AACフレームが大きすぎるよ。");
          const header = new Uint8Array(7);
          header[0] = 0xff;
          header[1] = 0xf1;
          header[2] = (1 << 6) | (frequencyIndex << 2) | (channelCount >> 2);
          header[3] = ((channelCount & 3) << 6) | (frameLength >> 11);
          header[4] = (frameLength >> 3) & 0xff;
          header[5] = ((frameLength & 7) << 5) | 0x1f;
          header[6] = 0xfc;
          parts.push(header, packet);
          total += header.length + packet.length;
        }
        output = new Uint8Array(total);
        let offset = 0;
        for (const part of parts) {
          output.set(part, offset);
          offset += part.length;
        }
      } else {
        setProgress(98, "M4A/MP4コンテナを組み立て中…");
        const { mux } = await import("https://cdn.jsdelivr.net/npm/@audio/encode-mp4@1.2.1/mux/+esm");
        output = mux({
          codec: "aac",
          sampleRate: buffer.sampleRate,
          channels: channelCount,
          samples: packets,
          config: audioSpecificConfig,
          durations: 1024,
          priming: 2112
        }, { brand: details.ext === "mp4" ? "isom" : "M4A " });
      }
      return new Blob([output], { type: details.mime });
    } finally {
      try { encoder.close(); } catch (_) {}
    }
  }

  async function encodeWithLibrary(buffer, details) {
    const moduleUrls = {
      mp3: "https://cdn.jsdelivr.net/npm/@audio/encode-mp3@2.0.1/+esm",
      ogg: "https://cdn.jsdelivr.net/npm/@audio/encode-ogg@1.3.1/+esm",
      flac: "https://cdn.jsdelivr.net/npm/@audio/encode-flac@1.4.3/+esm",
      opus: "https://cdn.jsdelivr.net/npm/@audio/encode-opus@1.3.2/+esm",
      webm: "https://cdn.jsdelivr.net/npm/@audio/encode-webm@1.3.1/+esm"
    };
    if (details.nativeAac) return encodeNativeAac(buffer, details);

    setProgress(60, "形式別エンコーダーを読み込み中…");
    const { default: createEncoder } = await import(moduleUrls[details.format]);
    const encoder = await createEncoder({
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      ...details.options
    });
    const channels = Array.from(
      { length: buffer.numberOfChannels },
      (_, index) => buffer.getChannelData(index)
    );
    const chunks = [];
    const chunkSize = 16384;
    let totalBytes = 0;

    try {
      for (let start = 0; start < buffer.length; start += chunkSize) {
        const end = Math.min(buffer.length, start + chunkSize);
        const pcm = channels.map((channel) => channel.subarray(start, end));
        const part = await encoder.encode(pcm);
        if (part && part.length) {
          chunks.push(part);
          totalBytes += part.length;
        }
        const ratio = end / buffer.length;
        setProgress(68 + Math.round(ratio * 29), "形式変換中… " + Math.round(ratio * 100) + "%");
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }

      const tail = await encoder.flush();
      if (tail && tail.length) {
        chunks.push(tail);
        totalBytes += tail.length;
      }
      const output = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        output.set(chunk, offset);
        offset += chunk.length;
      }
      const header = typeof encoder.head === "function" ? encoder.head() : null;
      if (header && header.length && header.length <= output.length) output.set(header, 0);
      setProgress(99, "書き出しファイルを仕上げ中…");
      return new Blob([output], { type: details.mime });
    } finally {
      if (typeof encoder.free === "function") {
        try { encoder.free(); } catch (_) {}
      }
    }
  }

  exportButton.addEventListener("click", async () => {
    if (!audioBuffer || !sourceFile) return;
    exportButton.disabled = true;
    progress.hidden = false;
    progress.removeAttribute("value");
    clearDownload();
    try {
      const details = outputDetails(sourceFile);
      setProgress(5, "音程を加工中…（曲の長さによって時間がかかるよ）");
      // processOffline は進捗イベントを提供しないため、この区間は不定進捗で表示する。
      progress.removeAttribute("value");
      const rendered = await processOffline({
        input: audioBuffer,
        processorUrl,
        pitchSemitones: semitones
      });

      let finalBlob;
      if (details.ext === "wav") {
        setProgress(95, "WAVファイルを組み立て中…");
        finalBlob = encodeWav(rendered);
      } else {
        finalBlob = await encodeWithLibrary(rendered, details);
      }

      activeUrl = URL.createObjectURL(finalBlob);
      download.href = activeUrl;
      download.download = details.stem + "-keychanged." + details.ext;
      download.textContent = "変換した ." + details.ext + " をダウンロード";
      download.hidden = false;
      status.textContent = "書き出し完了！ 元と同じ ." + details.ext + " の拡張子で保存できるよ。";
      setProgress(100, status.textContent);
    } catch (error) {
      console.error(error);
      status.textContent = error && error.message ? "書き出しに失敗したよ: " + error.message : "書き出しに失敗したよ。別の形式の音源でも試してみてね。";
    } finally {
      exportButton.disabled = false;
      if (status.textContent.startsWith("書き出し完了")) {
        window.setTimeout(() => { progress.hidden = true; progress.value = 0; }, 1200);
      } else {
        progress.hidden = true;
        progress.value = 0;
      }
    }
  });

  window.addEventListener("beforeunload", () => {
    if (activeUrl) URL.revokeObjectURL(activeUrl);
  });
})();
