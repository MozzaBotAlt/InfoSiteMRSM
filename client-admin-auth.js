(() => {
  const body = document.body;
  if (!body.classList.contains('admin-page')) {
    return;
  }

  const clientKey = body.dataset.clientKey;
  const expectedFolder = `/clients/${clientKey}/`;
  const tokenKey = 'signage_manager_token';
  const folderKey = 'signage_manager_folder';
  const login = document.getElementById('manager-login');
  const shell = document.getElementById('admin-shell');
  const form = document.getElementById('manager-login-form');
  const codeInput = document.getElementById('manager-code');
  const status = document.getElementById('manager-login-status');
  const apiBase = String(window.SIGNAGE_API_BASE || window.location.origin);
  const endpoint = (path) => new URL(`api/${path}`, `${apiBase.replace(/\/+$/, '')}/`);

  function setStatus(message, state = '') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function showManagerPage() {
    login.hidden = true;
    shell.hidden = false;
    window.SIGNAGE_MANAGER_READY = true;
    window.dispatchEvent(new Event('signage-manager-authenticated'));
  }

  function showLogin(message = '') {
    shell.hidden = true;
    login.hidden = false;
    setStatus(message);
  }

  async function validateSavedSession() {
    const token = sessionStorage.getItem(tokenKey);
    const folder = sessionStorage.getItem(folderKey);
    if (!token || folder !== expectedFolder) {
      showLogin();
      return;
    }

    try {
      const response = await fetch(endpoint('session'), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store'
      });
      if (!response.ok) {
        if (response.status === 401) {
          sessionStorage.removeItem(tokenKey);
          sessionStorage.removeItem(folderKey);
        }
        showLogin(response.status === 401
          ? 'Your manager session expired. Sign in again.'
          : 'Manager access could not be verified.');
        return;
      }

      const session = await response.json();
      if (
        session.clientKey !== clientKey ||
        session.folderPath !== expectedFolder ||
        session.role !== 'manager'
      ) {
        sessionStorage.removeItem(tokenKey);
        sessionStorage.removeItem(folderKey);
        showLogin('This session does not have manager access for this client.');
        return;
      }
      showManagerPage();
    } catch (error) {
      console.error('Client manager session could not be verified.', error);
      showLogin('Backend connection failed. Check your connection and sign in again.');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = codeInput.value.trim();
    codeInput.value = '';
    setStatus('Signing in...');
    try {
      const response = await fetch(endpoint('manager/auth-code'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code })
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'Manager sign-in failed.');
      }
      if (result.clientKey !== clientKey || result.folderPath !== expectedFolder) {
        throw new Error('This access code belongs to a different client.');
      }
      sessionStorage.setItem(tokenKey, result.token);
      sessionStorage.setItem(folderKey, result.folderPath);
      setStatus('');
      showManagerPage();
    } catch (error) {
      setStatus(error.message, 'error');
    }
  });

  document.querySelector('[data-manager-signout]')?.addEventListener('click', () => {
    sessionStorage.removeItem(tokenKey);
    sessionStorage.removeItem(folderKey);
    window.location.reload();
  });

  window.addEventListener('DOMContentLoaded', () => {
    void validateSavedSession();
  }, { once: true });
})();
