(() => {
  "use strict";
  // 2026年12月12日 21:06:00.000（日本時間）
  const targetTime = Date.UTC(2026, 11, 12, 12, 6, 0, 0);
  const title = document.getElementById("countdown-title");
  const daysElement = document.getElementById("days");
  const hoursElement = document.getElementById("hours");
  const minutesElement = document.getElementById("minutes");
  const secondsElement = document.getElementById("seconds");
  const millisecondsElement = document.getElementById("milliseconds");
  const pad = (value, digits = 2) => String(value).padStart(digits, "0");

  function updateCountdown() {
    const now = Date.now();
    const isPast = now >= targetTime;
    const difference = Math.abs(targetTime - now);
    title.textContent = isPast ? "ニコニコ動画20周年から" : "ニコニコ動画20周年まで";

    const days = Math.floor(difference / 86400000);
    const hours = Math.floor((difference % 86400000) / 3600000);
    const minutes = Math.floor((difference % 3600000) / 60000);
    const seconds = Math.floor((difference % 60000) / 1000);
    const milliseconds = difference % 1000;

    daysElement.textContent = days.toLocaleString("ja-JP");
    hoursElement.textContent = pad(hours);
    minutesElement.textContent = pad(minutes);
    secondsElement.textContent = pad(seconds);
    millisecondsElement.textContent = "." + pad(milliseconds, 3);
  }

  updateCountdown();
  window.setInterval(updateCountdown, 10);
})();