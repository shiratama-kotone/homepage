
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

// ===== 変更設定行 =====

function createChangeRow(type = "bpm", positionType = "bar", position = 5, value1 = 150, value2 = 4) {
  const row = document.createElement("div");
  row.className = "metro-change";

  const kindField = document.createElement("div");
  kindField.className = "metro-field";
  const kindLabel = document.createElement("label");
  kindLabel.textContent = "変更内容";
  const kindSelect = document.createElement("select");
  kindSelect.className = "change-kind";
  [["bpm", "BPM変更"], ["meter", "拍子変更"]].forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    kindSelect.appendChild(option);
  });
  kindSelect.value = type;
  kindField.append(kindLabel, kindSelect);

  const positionField = document.createElement("div");
  positionField.className = "metro-field";
  const positionLabel = document.createElement("label");
  positionLabel.textContent = "指定方法";
  const positionTypeSelect = document.createElement("select");
  positionTypeSelect.className = "change-type";
  [["bar", "小節"], ["beat", "拍"]].forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    positionTypeSelect.appendChild(option);
  });
  positionTypeSelect.value = positionType;
  positionField.append(positionLabel, positionTypeSelect);

  const numberField = document.createElement("div");
  numberField.className = "metro-field";
  const numberLabel = document.createElement("label");
  numberLabel.textContent = "位置";
  const positionInput = document.createElement("input");
  positionInput.type = "number";
  positionInput.className = "change-position";
  positionInput.min = "1";
  positionInput.value = position;
  numberField.append(numberLabel, positionInput);

  const valueField = document.createElement("div");
  valueField.className = "metro-field change-value-field";
  const valueLabel = document.createElement("label");
  valueLabel.textContent = "BPM";
  const valueInput = document.createElement("input");
  valueInput.type = "number";
  valueInput.className = "change-value1";
  valueInput.min = "1";
  valueInput.step = "1";
  valueInput.value = value1;
  valueField.append(valueLabel, valueInput);

  const secondField = document.createElement("div");
  secondField.className = "metro-field change-second-field";
  const secondLabel = document.createElement("label");
  secondLabel.textContent = "分母";
  const secondInput = document.createElement("select");
  secondInput.className = "change-value2";
  [1, 2, 4, 8, 16, 32].forEach(value => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    secondInput.appendChild(option);
  });
  secondInput.value = value2;
  secondField.append(secondLabel, secondInput);

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "remove-change";
  removeButton.textContent = "削除";

  row.append(kindField, positionField, numberField, valueField, secondField, removeButton);
  const updateFields = (resetValue = false) => {
    const isMeter = kindSelect.value === "meter";
    if (isMeter) positionTypeSelect.value = "bar";
    positionTypeSelect.disabled = isMeter;
    valueLabel.textContent = isMeter ? "分子" : "BPM";
    valueInput.max = isMeter ? "32" : "";
    if (resetValue) valueInput.value = isMeter ? "3" : "150";
    valueInput.step = "1";
    secondField.hidden = !isMeter;
    valueInput.min = "1";
  };
  kindSelect.addEventListener("change", () => updateFields(true));
  updateFields();
  return row;
}

changesElement.appendChild(createChangeRow());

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

  if (!Number.isInteger(bpm) || bpm < 1) {
    throw new Error("初期BPMは1以上の整数で指定してね。");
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

  const changes = [];
  for (const [index, row] of [...changesElement.children].entries()) {
    const kind = row.querySelector(".change-kind").value;
    const type = row.querySelector(".change-type").value;
    const position = Number(row.querySelector(".change-position").value);
    const value1 = Number(row.querySelector(".change-value1").value);
    const value2 = Number(row.querySelector(".change-value2").value);
    if (!Number.isInteger(position) || position < 1) throw new Error(`${index + 1}番目の変更位置が不正だよ。`);
    if (!Number.isInteger(value1) || value1 < 1 || (kind === "meter" && value1 > 32)) {
      throw new Error(`${index + 1}番目の値が不正だよ。`);
    }
    if (kind === "bpm" && type === "beat" && position > 1000000) throw new Error("拍の位置が大きすぎるよ。");
    changes.push({ kind, type, position, value1, value2, order: index });
  }

  // 小節位置を、途中の拍子変更を反映した通算拍位置へ変換する。
  let meterNumerator = numerator;
  let meterDenominator = denominator;
  let beatOffset = 0;
  let bar = 1;
  const barOffsets = new Map([[1, 0]]);
  const meterChanges = changes.filter(c => c.kind === "meter" && c.type === "bar").sort((a,b) => a.position-b.position || a.order-b.order);
  for (let guard = 0; bar <= bars && guard < 100000; guard++) {
    for (const c of meterChanges) {
      if (c.position === bar) { meterNumerator = c.value1; meterDenominator = c.value2; }
    }
    if (bar > 1) barOffsets.set(bar, beatOffset);
    beatOffset += meterNumerator;
    bar++;
  }
  const totalBeats = beatOffset;
  for (const c of changes) {
    if (c.type === "bar") {
      if (c.position > bars) throw new Error("変更位置が生成範囲外だよ。");
      c.beat = barOffsets.get(c.position) ?? 0;
    } else {
      if (c.position > totalBeats) throw new Error("拍の変更位置が生成範囲外だよ。");
      c.beat = c.position - 1;
    }
  }
  changes.sort((a,b) => a.beat-b.beat || a.order-b.order);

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
  let currentNumerator = numerator;
  let currentDenominator = settings.denominator;
  let changeIndex = 0;
  let beat = 0;
  let barNumber = 1;

  // 各拍の開始時刻を計算。拍子変更後は新しい小節長を使う。
  while (barNumber <= settings.bars) {
    for (let inBar = 0; inBar < currentNumerator; inBar++) {
      while (changeIndex < changes.length && changes[changeIndex].beat === beat) {
        const change = changes[changeIndex++];
        if (change.kind === "bpm") currentBpm = change.value1;
        else {
          currentNumerator = change.value1;
          currentDenominator = change.value2;
        }
      }
      beatTimes.push({
        time: currentTime,
        frequency: inBar === 0 ? accentFreq : normalFreq
      });
      currentTime += (60 / currentBpm) * (4 / currentDenominator);
      beat++;
      if (currentTime > maxDuration) throw new Error("生成時間が5分を超えているよ。小節数やBPMを調整してね。");
    }
    barNumber++;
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
    beatCount: beatTimes.length,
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
