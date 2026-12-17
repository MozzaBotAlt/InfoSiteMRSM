(() => {
  let presses = 0;
  let resetTimer;

  document.addEventListener('keydown', (event) => {
    if (event.key !== '0' || event.target.matches('input, textarea, select, [contenteditable="true"]')) {
      return;
    }

    presses += 1;
    window.clearTimeout(resetTimer);
    if (presses >= 5) {
      localStorage.removeItem('signage_token');
      localStorage.removeItem('signage_folder');
      sessionStorage.removeItem('signage_manager_token');
      sessionStorage.removeItem('signage_manager_folder');
      window.location.replace('/');
      return;
    }
    resetTimer = window.setTimeout(() => {
      presses = 0;
    }, 3000);
  });
})();
