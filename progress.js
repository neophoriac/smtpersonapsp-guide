export function trackWalk(guide, signal) {
  const keys = 'persona:ulus10432:visiting-maki:v1:';
  const checks = [...guide.querySelectorAll('[data-progress]')];
  let stored = true;
  function refresh() {
    const count = checks.filter(check => check.checked).length;
    guide.querySelector('#progress-note').textContent = count + ' of ' + checks.length +
      ' steps complete. ' + (stored ? 'Checks are saved in this browser.' : 'Browser storage is unavailable. Checks last until reload.');
  }
  for (const check of checks) {
    const key = keys + check.dataset.progress;
    try { check.checked = localStorage.getItem(key) === '1'; } catch { stored = false; }
    check.addEventListener('change', () => {
      try { localStorage.setItem(key, check.checked ? '1' : '0'); } catch { stored = false; }
      refresh();
    }, {signal});
  }
  refresh();
}
