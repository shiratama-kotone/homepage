(() => {
  const form = document.getElementById('bmi-form');
  const heightInput = document.getElementById('bmi-height');
  const weightInput = document.getElementById('bmi-weight');
  const result = document.getElementById('bmi-result');
  const value = document.getElementById('bmi-value');
  const error = document.getElementById('bmi-error');
  const tables = [
    document.getElementById('bmi-japan'),
    document.getElementById('bmi-who')
  ];

  function clearHighlights() {
    tables.forEach((table) => {
      table.querySelectorAll('tr').forEach((row) => row.classList.remove('bmi-match'));
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const height = Number(heightInput.value);
    const weight = Number(weightInput.value);

    if (!Number.isFinite(height) || !Number.isFinite(weight) ||
        height <= 0 || weight <= 0 || height > 300 || weight > 1000) {
      result.hidden = true;
      clearHighlights();
      error.textContent = '身長と体重を正しい数値で入力してね。';
      error.hidden = false;
      return;
    }

    const heightMeters = height / 100;
    const bmi = weight / (heightMeters ** 2);
    value.textContent = bmi.toFixed(2);
    tables.forEach((table) => {
      table.querySelectorAll('tr').forEach((row) => {
        const min = Number(row.dataset.min);
        const max = Number(row.dataset.max);
        if (bmi >= min && bmi < max) row.classList.add('bmi-match');
        else row.classList.remove('bmi-match');
      });
    });
    error.hidden = true;
    result.hidden = false;
  });

  form.addEventListener('reset', () => {
    result.hidden = true;
    error.hidden = true;
    clearHighlights();
  });
})();
