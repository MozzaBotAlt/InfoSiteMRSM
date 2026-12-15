const TOKEN_KEY = 'signage_token';
const FOLDER_KEY = 'signage_folder';
const form = document.getElementById('access-form');
const codeInput = document.getElementById('access-code');
const connectButton = document.getElementById('connect-button');
const status = document.getElementById('gateway-status');
const apiBase = window.SIGNAGE_API_BASE || window.location.origin;
const apiUrl = (path) => new URL(
  `${apiBase.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
    console.error('Service worker registration failed.', error);
  });
}

async function validateSavedSession() {
  const token = localStorage.getItem(TOKEN_KEY);
  const folder = localStorage.getItem(FOLDER_KEY);
  if (!token || !folder) return;

  try {
    const response = await fetch(apiUrl('/api/session'), {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store'
    });
    if (response.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(FOLDER_KEY);
      return;
    }
    if (!response.ok) throw new Error(`Session validation failed: HTTP ${response.status}`);

    const session = await response.json();
    if (session.folderPath !== folder || !/^\/clients\/[a-z0-9-]+\/$/.test(folder)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(FOLDER_KEY);
      return;
    }
    window.location.replace(folder);
  } catch (error) {
    console.error('Saved signage session could not be validated.', error);
    status.textContent = 'Could not reconnect. Check the network and enter the code again.';
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  connectButton.disabled = true;
  status.textContent = 'Connecting…';
  status.dataset.state = '';

  try {
    const response = await fetch(apiUrl('/api/auth-code'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ code: codeInput.value.trim() })
    });
    const result = await response.json();
    if (!response.ok) {
      status.textContent = result.error || 'Unable to connect this display.';
      return;
    }

    localStorage.setItem(TOKEN_KEY, result.token);
    localStorage.setItem(FOLDER_KEY, result.folderPath);
    status.dataset.state = 'success';
    status.textContent = 'Connected. Opening your display…';
    window.location.replace(result.folderPath);
  } catch (error) {
    console.error('Access-code request failed.', error);
    status.textContent = 'Unable to connect. Check the network and try again.';
  } finally {
    connectButton.disabled = false;
  }
});

void validateSavedSession();
