(() => {
  const tokenKey = 'infositemrsm_owner_token';
  const ownerLogin = document.getElementById('owner-login');
  const ownerConsole = document.getElementById('owner-console');
  const loginForm = document.getElementById('owner-login-form');
  const loginInput = document.getElementById('owner-code');
  const loginStatus = document.getElementById('owner-login-status');
  const consoleStatus = document.getElementById('console-status');
  const clientForm = document.getElementById('client-register-form');
  const clientKeyInput = document.getElementById('client-key');
  const clientList = document.getElementById('client-list');
  const clientSearch = document.getElementById('client-search');
  const registryUpdated = document.getElementById('registry-updated');
  const auditList = document.getElementById('audit-list');
  const auditLoadMore = document.getElementById('audit-load-more');
  const dialog = document.getElementById('one-time-dialog');
  const oneTimeCode = document.getElementById('one-time-code');
  const oneTimeTitle = document.getElementById('one-time-title');
  const oneTimeDescription = document.getElementById('one-time-description');
  const copyStatus = document.getElementById('copy-status');
  const apiBase = String(window.SIGNAGE_API_BASE || window.location.origin);
  const endpoint = (path) => new URL(`api/${path}`, `${apiBase.replace(/\/+$/, '')}/`);
  let masterCodeRotated = false;
  let auditCursor = null;

  function setStatus(element, message, state = '') {
    element.textContent = message;
    element.dataset.state = state;
  }

  function showConsole() {
    ownerLogin.hidden = true;
    ownerConsole.hidden = false;
  }

  function showLogin(message = '') {
    ownerConsole.hidden = true;
    ownerLogin.hidden = false;
    setStatus(loginStatus, message);
  }

  function signOut(message = '') {
    sessionStorage.removeItem(tokenKey);
    showLogin(message);
  }

  async function apiRequest(path, options = {}) {
    const token = sessionStorage.getItem(tokenKey);
    const headers = {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    };
    const response = await fetch(endpoint(path), {
      ...options,
      headers,
      cache: 'no-store'
    });
    const result = await response.json();
    if (response.status === 401 && token) {
      signOut('Your owner session expired. Sign in again.');
    }
    if (!response.ok) {
      throw new Error(result.error || `Request failed with status ${response.status}.`);
    }
    return result;
  }

  function showOneTimeCode(code, title, description, replacesOwnerCode = false) {
    masterCodeRotated = replacesOwnerCode;
    oneTimeTitle.textContent = title;
    oneTimeDescription.textContent = description;
    oneTimeCode.textContent = code;
    setStatus(copyStatus, '');
    dialog.showModal();
  }

  async function loadClients() {
    const result = await apiRequest('admin/clients');
    const clients = result.clients;
    document.getElementById('metric-total').textContent = String(clients.length);
    document.getElementById('metric-active').textContent = String(
      clients.filter((client) => client.status === 'active').length
    );
    document.getElementById('metric-devices').textContent = String(
      clients.reduce((sum, client) => sum + Number(client.live_devices || 0), 0)
    );
    document.getElementById('metric-attention').textContent = String(
      clients.filter((client) => client.status !== 'active').length
    );
    clientList.replaceChildren();
    for (const client of clients) {
      const row = document.createElement('tr');
      row.dataset.search = `${client.client_key} ${client.folder_path} ${client.status}`.toLowerCase();
      const identity = document.createElement('td');
      const name = document.createElement('strong');
      name.textContent = client.client_key;
      const path = document.createElement('span');
      path.className = 'table-subtitle';
      path.textContent = client.folder_path;
      identity.append(name, path);

      const state = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge badge-${client.status}`;
      badge.textContent = client.status;
      state.appendChild(badge);

      const devices = document.createElement('td');
      devices.textContent = String(client.live_devices || 0);

      const actions = document.createElement('td');
      actions.className = 'actions';
      const rotateButton = document.createElement('button');
      rotateButton.className = 'secondary compact';
      rotateButton.type = 'button';
      rotateButton.dataset.action = 'rotate';
      rotateButton.dataset.clientKey = client.client_key;
      rotateButton.textContent = 'Rotate code';
      actions.appendChild(rotateButton);

      const statusButton = document.createElement('button');
      statusButton.className = 'secondary compact';
      statusButton.type = 'button';
      statusButton.dataset.action = 'status';
      statusButton.dataset.clientKey = client.client_key;
      statusButton.dataset.nextStatus = client.status === 'active' ? 'suspended' : 'active';
      statusButton.textContent = client.status === 'active' ? 'Suspend' : 'Restore';
      actions.appendChild(statusButton);

      if (client.status !== 'terminated') {
        const terminateButton = document.createElement('button');
        terminateButton.className = 'warning compact';
        terminateButton.type = 'button';
        terminateButton.dataset.action = 'status';
        terminateButton.dataset.clientKey = client.client_key;
        terminateButton.dataset.nextStatus = 'terminated';
        terminateButton.textContent = 'Terminate';
        actions.appendChild(terminateButton);
      }

      const deleteButton = document.createElement('button');
      deleteButton.className = 'danger compact';
      deleteButton.type = 'button';
      deleteButton.dataset.action = 'delete';
      deleteButton.dataset.clientKey = client.client_key;
      deleteButton.textContent = 'Delete permanently';
      actions.appendChild(deleteButton);
      row.append(identity, state, devices, actions);
      clientList.appendChild(row);
    }

    if (!clients.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 4;
      cell.className = 'muted';
      row.dataset.emptyState = 'true';
      cell.textContent = 'No clients registered.';
      row.appendChild(cell);
      clientList.appendChild(row);
    }
    const refreshedAt = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date());
    registryUpdated.textContent = `Updated ${refreshedAt} - refreshes every 30 seconds.`;
    filterClients();
  }

  function filterClients() {
    const query = clientSearch.value.trim().toLowerCase();
    const rows = [...clientList.querySelectorAll('tr[data-search]')];
    let visibleRows = 0;
    for (const row of rows) {
      row.hidden = !row.dataset.search.includes(query);
      if (!row.hidden) visibleRows += 1;
    }

    clientList.querySelector('#client-no-matches')?.remove();
    if (rows.length && visibleRows === 0) {
      const row = document.createElement('tr');
      row.id = 'client-no-matches';
      const cell = document.createElement('td');
      cell.colSpan = 4;
      cell.className = 'muted';
      cell.textContent = 'No clients match this search.';
      row.appendChild(cell);
      clientList.appendChild(row);
    }
  }

  async function loadAudit(append = false) {
    const query = new URLSearchParams({ limit: '50' });
    if (append && auditCursor) query.set('before', auditCursor);
    const result = await apiRequest(`admin/audit?${query.toString()}`);
    if (!append) {
      auditList.replaceChildren();
      auditCursor = null;
    }
    for (const entry of result.entries) {
      const item = document.createElement('li');
      const date = new Date(entry.created_at);
      const timestamp = Number.isFinite(date.getTime())
        ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
        : 'Unknown time';
      const actor = entry.actor_type === 'owner'
        ? 'Owner team'
        : `Client manager (${entry.actor_client_key})`;
      const subject = entry.subject_client_key ? ` - ${entry.subject_client_key}` : '';
      const details = entry.details && Object.keys(entry.details).length
        ? ` - ${JSON.stringify(entry.details)}`
        : '';
      item.textContent = `${timestamp} | ${actor} | ${entry.action}${subject}${details}`;
      auditList.appendChild(item);
    }
    auditCursor = result.nextBefore;
    auditLoadMore.hidden = !auditCursor;
    if (!append && !result.entries.length) {
      const item = document.createElement('li');
      item.className = 'muted';
      item.textContent = 'No audit events yet.';
      auditList.appendChild(item);
    }
  }

  async function refreshConsole() {
    await Promise.all([loadClients(), loadAudit()]);
    setStatus(consoleStatus, '');
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = loginInput.value.trim();
    loginInput.value = '';
    setStatus(loginStatus, 'Signing in...');
    try {
      const result = await apiRequest('admin/auth-code', {
        method: 'POST',
        body: JSON.stringify({ code })
      });
      if (!result.token) {
        throw new Error('Owner sign-in returned no session token.');
      }
      sessionStorage.setItem(tokenKey, result.token);
      showConsole();
    } catch (error) {
      setStatus(loginStatus, error.message, 'error');
      return;
    }
    try {
      await refreshConsole();
    } catch (error) {
      setStatus(consoleStatus, error.message, 'error');
    }
  });

  clientForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const clientKey = clientKeyInput.value.trim().toLowerCase();
    setStatus(consoleStatus, 'Registering client...');
    try {
      const result = await apiRequest('admin/clients', {
        method: 'POST',
        body: JSON.stringify({ clientKey })
      });
      clientKeyInput.value = '';
      showOneTimeCode(
        result.accessCode,
        `Access code for ${result.clientKey}`,
        'Share this code securely with the client manager. It is not stored or shown again.'
      );
      await refreshConsole();
      setStatus(consoleStatus, 'Client registered.', 'success');
    } catch (error) {
      setStatus(consoleStatus, error.message, 'error');
    }
  });

  clientList.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !clientList.contains(button)) return;
    const { action, clientKey, nextStatus } = button.dataset;
    button.disabled = true;
    try {
      if (action === 'rotate') {
        const result = await apiRequest(`admin/clients/${encodeURIComponent(clientKey)}/access-code`, {
          method: 'PUT'
        });
        showOneTimeCode(
          result.accessCode,
          `New access code for ${clientKey}`,
          'This code replaces the previous code and signs out existing client sessions.'
        );
      } else if (action === 'status') {
        await apiRequest(`admin/clients/${encodeURIComponent(clientKey)}/status`, {
          method: 'PUT',
          body: JSON.stringify({ status: nextStatus })
        });
      } else if (action === 'delete') {
        const confirmation = window.prompt(
          `Permanently delete ${clientKey} and its content? Enter the exact client key to confirm.`
        );
        if (confirmation !== clientKey) return;
        await apiRequest(`admin/clients/${encodeURIComponent(clientKey)}`, {
          method: 'DELETE',
          body: JSON.stringify({ confirmClientKey: confirmation })
        });
      }
      await refreshConsole();
    } catch (error) {
      setStatus(consoleStatus, error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  clientSearch.addEventListener('input', filterClients);

  document.getElementById('rotate-master-code').addEventListener('click', async () => {
    if (!window.confirm('Generate a new owner master code? All owner sessions will end immediately.')) {
      return;
    }
    try {
      const result = await apiRequest('admin/master-code', { method: 'PUT' });
      showOneTimeCode(
        result.accessCode,
        'New owner master code',
        'Save this code securely. Your current owner session will be ended when you close this dialog.',
        true
      );
    } catch (error) {
      setStatus(consoleStatus, error.message, 'error');
    }
  });

  document.getElementById('owner-signout').addEventListener('click', () => {
    signOut('You have signed out.');
  });

  auditLoadMore.addEventListener('click', async () => {
    auditLoadMore.disabled = true;
    try {
      await loadAudit(true);
    } catch (error) {
      setStatus(consoleStatus, error.message, 'error');
    } finally {
      auditLoadMore.disabled = false;
    }
  });

  document.getElementById('audit-refresh').addEventListener('click', async () => {
    try {
      await loadAudit();
    } catch (error) {
      setStatus(consoleStatus, error.message, 'error');
    }
  });

  document.getElementById('copy-code').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(oneTimeCode.textContent);
      setStatus(copyStatus, 'Code copied.', 'success');
    } catch (error) {
      setStatus(copyStatus, 'Clipboard access was denied. Select and copy the code manually.', 'error');
    }
  });

  document.getElementById('close-code').addEventListener('click', () => {
    oneTimeCode.textContent = '';
  });

  dialog.addEventListener('close', () => {
    oneTimeCode.textContent = '';
    if (masterCodeRotated) {
      signOut('Owner code rotated. Sign in again using the new code.');
      masterCodeRotated = false;
    }
  });

  window.addEventListener('DOMContentLoaded', async () => {
    if (!sessionStorage.getItem(tokenKey)) {
      showLogin();
      return;
    }
    showConsole();
    try {
      await refreshConsole();
    } catch (error) {
      setStatus(consoleStatus, error.message, 'error');
    }
  }, { once: true });

  window.setInterval(() => {
    if (!ownerConsole.hidden && sessionStorage.getItem(tokenKey)) {
      void loadClients().catch((error) => setStatus(consoleStatus, error.message, 'error'));
    }
  }, 30000);
})();
