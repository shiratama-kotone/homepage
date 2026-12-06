(() => {
  const form = document.getElementById('bmi-form');
  const heightInput = document.getElementById('bmi-height');
  const weightInput = document.getElementById('bmi-weight');
  const result = document.getElementById('bmi-result');
  const value = document.getElementById('bmi-value');
  const error = document.getElementById('bmi-error');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const height = Number(heightInput.value);
    const weight = Number(weightInput.value);

    if (!Number.isFinite(height) || !Number.isFinite(weight) ||
        height <= 0 || weight <= 0 ||
        height > 300 || weight > 1000) {
      result.hidden = true;
      error.textContent = '身長と体重を正しい数値で入力してね。';
      error.hidden = false;
      return;
    }

    const heightMeters = height / 100;
    const bmi = weight / (heightMeters * heightMeters);
    value.textContent = bmi.toFixed(1);
    error.hidden = true;
    result.hidden = false;
  });

  form.addEventListener('reset', () => {
    result.hidden = true;
    error.hidden = true;
  });
})();
