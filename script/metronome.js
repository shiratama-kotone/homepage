
"use strict";

const $ = id => document.getElementById(id);

const changesElement = $("changes");
const preview = $("preview");
const status = $("status");

let audioUrl = null;

// ===== ステータス =====

function setStatus(message, type = "") {
  status.textContent = message;
  status.className = "metro-status" + (type ? " " + type : "");
}

// ===== BPM変更行 =====

function createChangeRow(type = "bar", position = 5, bpm = 150) {
  const row = document.createElement("div");
  row.className = "metro-change";

  const typeField = document.createElement("div");
  typeField.className = "metro-field";

  const typeLabel = document.createElement("label");
  typeLabel.textContent = "指定方法";

  const typeSelect = document.createElement("select");
  typeSelect.className = "change-type";

  [
    ["bar", "小節"],
    ["beat", "拍"]
  ].forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    typeSelect.appendChild(option);
  });

  typeSelect.value = type;

  typeField.append(typeLabel, typeSelect);

  const positionField = document.createElement("div");
  positionField.className = "metro-field";

  const positionLabel = document.createElement("label");
  positionLabel.textContent = "位置";

  const positionInput = document.createElement("input");
  positionInput.type = "number";
  positionInput.className = "change-position";
  positionInput.min = "1";
  positionInput.value = position;

  positionField.append(positionLabel, positionInput);

  const bpmField = document.createElement("div");
  bpmField.className = "metro-field";

  const bpmLabel = document.createElement("label");
  bpmLabel.textContent = "BPM";

  const bpmInput = document.createElement("input");
  bpmInput.type = "number";
  bpmInput.className = "change-bpm";
  bpmInput.min = "1";
  bpmInput.max = "999";
  bpmInput.value = bpm;

  bpmField.append(bpmLabel, bpmInput);

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "remove-change";
  removeButton.textContent = "削除";

  row.append(
    typeField,
    positionField,
    bpmField,
    removeButton
  );

  return row;
}

$("addChange").addEventListener("click", () => {
  changesElement.appendChild(createChangeRow());
});

changesElement.addEventListener("click", event => {
  const button = event.target.closest(".remove-change");

  if (!button) return;

  button.closest(".metro-change").remove();
});

// ===== 入力値取得 =====

function getSettings() {
  const bpm = Number($("bpm").value);
  const numerator = Number($("numerator").value);
  const denominator = Number($("denominator").value);
  const bars = Number($("bars").value);

  const normalFreq = Number($("normalFreq").value);
  const accentFreq = Number($("accentFreq").value);

  if (!Number.isInteger(bpm) || bpm < 1 || bpm > 999) {
    throw new Error("初期BPMは1～999で指定してね。");
  }

  if (!Number.isInteger(numerator) || numerator < 1 || numerator > 32) {
    throw new Error("拍子の分子は1～32で指定してね。");
  }

  if (!Number.isInteger(bars) || bars < 1 || bars > 1000) {
    throw new Error("小節数は1～1000で指定してね。");
  }

  if (![440, 880].includes(normalFreq) ||
      ![440, 880].includes(accentFreq)) {
    throw new Error("音程の設定が不正だよ。");
  }

  const totalBeats = bars * numerator;

  const changes = [];

  for (const [index, row] of
    [...changesElement.children].entries()) {

    const type = row.querySelector(".change-type").value;
    const position = Number(
      row.querySelector(".change-position").value
    );
    const newBpm = Number(
      row.querySelector(".change-bpm").value
    );

    if (!Number.isInteger(position) || position < 1) {
      throw new Error(`${index + 1}番目の変更位置が不正だよ。`);
    }

    if (!Number.isInteger(newBpm) ||
        newBpm < 1 || newBpm > 999) {
      throw new Error(`${index + 1}番目のBPMは1～999で指定してね。`);
    }

    let beat;

    if (type === "bar") {
      if (position > bars) {
        throw new Error(
          `${index + 1}番目の変更位置が生成範囲外だよ。`
        );
      }

      beat = (position - 1) * numerator;
    } else {
      if (position > totalBeats) {
        throw new Error(
          `${index + 1}番目の変更位置が生成範囲外だよ。`
        );
      }

      beat = position - 1;
    }

    changes.push({
      beat,
      bpm: newBpm,
      order: index
    });
  }

  // 同じ拍に複数の変更がある場合は、
  // 設定欄で後に書かれたものを優先する。
  changes.sort((a, b) =>
    a.beat - b.beat || a.order - b.order
  );

  return {
    bpm,
    numerator,
    denominator,
    bars,
    totalBeats,
    normalFreq,
    accentFreq,
    changes
  };
}

// ===== メトロノーム生成 =====

function generateSamples(settings) {
  const {
    bpm: initialBpm,
    numerator,
    totalBeats,
    normalFreq,
    accentFreq,
    changes
  } = settings;

  const sampleRate = 44100;
  const clickDuration = 0.06;
  const maxDuration = 300;

  const beatTimes = [];

  let currentTime = 0;
  let currentBpm = initialBpm;
  let changeIndex = 0;

  // 各拍の開始時刻を計算
  for (let beat = 0; beat < totalBeats; beat++) {

    while (
      changeIndex < changes.length &&
      changes[changeIndex].beat === beat
    ) {
      currentBpm = changes[changeIndex].bpm;
      changeIndex++;
    }

    beatTimes.push({
      time: currentTime,
      frequency: beat % numerator === 0
        ? accentFreq
        : normalFreq
    });

    currentTime += 60 / currentBpm;

    if (currentTime > maxDuration) {
      throw new Error(
        "生成時間が5分を超えているよ。小節数やBPMを調整してね。"
      );
    }
  }

  const duration = currentTime + clickDuration + 0.05;
  const totalSamples = Math.ceil(duration * sampleRate);

  const samples = new Float32Array(totalSamples);

  // 各拍に正弦波を配置
  for (const beat of beatTimes) {
    const start = Math.round(beat.time * sampleRate);
    const length = Math.min(
      Math.ceil(clickDuration * sampleRate),
      totalSamples - start
    );

    const angularFrequency =
      2 * Math.PI * beat.frequency;

    for (let i = 0; i < length; i++) {
      const time = i / sampleRate;

      // 短い減衰音
      const envelope = Math.exp(-time * 65);

      const value =
        Math.sin(angularFrequency * time) *
        envelope *
        0.7;

      samples[start + i] += value;
    }
  }

  // クリッピング防止
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.max(-1, Math.min(1, samples[i]));
  }

  return {
    samples,
    sampleRate,
    duration,
    beatCount: totalBeats,
    beatTimes
  };
}

// ===== WAV変換 =====

function encodeWav(samples, sampleRate) {
  const channels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;

  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  function writeString(offset, value) {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  }

  // RIFFヘッダー
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");

  // fmtチャンク
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);

  view.setUint32(
    28,
    sampleRate * channels * bytesPerSample,
    true
  );

  view.setUint16(
    32,
    channels * bytesPerSample,
    true
  );

  view.setUint16(34, bitsPerSample, true);

  // dataチャンク
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;

  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));

    const value = sample < 0
      ? sample * 32768
      : sample * 32767;

    view.setInt16(offset, value, true);
    offset += 2;
  }

  return new Blob([buffer], {
    type: "audio/wav"
  });
}

// ===== 音源生成処理 =====

async function generateAudio() {
  const generateButton = $("generate");
  const downloadButton = $("download");
  const stopButton = $("stop");

  generateButton.disabled = true;
  downloadButton.disabled = true;

  setStatus("音源を生成しているよ...");

  await new Promise(resolve => setTimeout(resolve, 30));

  try {
    const settings = getSettings();

    const result = generateSamples(settings);

    const wav = encodeWav(
      result.samples,
      result.sampleRate
    );

    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }

    audioUrl = URL.createObjectURL(wav);

    preview.src = audioUrl;
    preview.hidden = false;
    preview.load();

    downloadButton.disabled = false;
    stopButton.disabled = false;

    setStatus(
      `生成完了！ ${settings.bars}小節 / ` +
      `${result.beatCount}拍 / ` +
      `${result.duration.toFixed(2)}秒 / ` +
      `${(wav.size / 1024 / 1024).toFixed(2)}MB`,
      "success"
    );

  } catch (error) {
    setStatus(error.message, "error");
  } finally {
    generateButton.disabled = false;
  }
}

$("generate").addEventListener("click", generateAudio);

// ===== 再生停止 =====

$("stop").addEventListener("click", () => {
  preview.pause();
  preview.currentTime = 0;
});

// ===== ダウンロード =====

$("download").addEventListener("click", () => {
  if (!audioUrl) return;

  const link = document.createElement("a");

  link.href = audioUrl;
  link.download = "metronome.wav";

  document.body.appendChild(link);
  link.click();
  link.remove();
});

// ===== 初期化 =====

window.addEventListener("beforeunload", () => {
  if (audioUrl) {
    URL.revokeObjectURL(audioUrl);
  }
});
