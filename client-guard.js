(() => {
  const tokenKey = 'signage_token';
  const folderKey = 'signage_folder';
  const script = document.currentScript;
  const clientKey = script?.dataset.clientKey;
  const expectedFolder = `/clients/${clientKey}/`;
  const apiBase = window.SIGNAGE_API_BASE || window.location.origin;
  const apiUrl = (path) => new URL(
    `${apiBase.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
  );
  document.documentElement.style.visibility = 'hidden';

  function returnToGateway(clearSession) {
    if (clearSession) {
      localStorage.removeItem(tokenKey);
      localStorage.removeItem(folderKey);
    }
    window.location.replace('/');
  }

  const token = localStorage.getItem(tokenKey);
  const folder = localStorage.getItem(folderKey);
  if (!clientKey || !token || folder !== expectedFolder) {
    returnToGateway(true);
    return;
  }

  fetch(apiUrl('/api/session'), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store'
  }).then(async (response) => {
    if (!response.ok) {
      returnToGateway(response.status === 401);
      return;
    }
    const session = await response.json();
    if (session.clientKey !== clientKey || session.folderPath !== expectedFolder) {
      returnToGateway(true);
      return;
    }
    document.documentElement.style.visibility = '';
  }).catch((error) => {
    console.error('Client access could not be validated.', error);
    returnToGateway(false);
  });
})();
