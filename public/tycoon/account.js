const ROOT = '/api/tycoon/account';

async function request(path, options = {}) {
  const response = await fetch(ROOT + path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Connexion au compte impossible (' + response.status + ').');
  return result;
}

export const me = () => request('/me');
export const list = () => request('/list');
export const register = (username, password) => request('/register', { method: 'POST', body: JSON.stringify({ username, password }) });
export const login = (username, password) => request('/login', { method: 'POST', body: JSON.stringify({ username, password }) });
export const logout = () => request('/logout', { method: 'POST' });
export const load = () => request('/save');
export const save = (state) => request('/save', { method: 'POST', body: JSON.stringify({ save: state }) });
export const obbyLeaderboard = () => request('/obby-leaderboard');
