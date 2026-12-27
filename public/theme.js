// Match the validated Zustand preference before React loads, with a read-only legacy fallback.
(() => {
  let theme = 'system';
  try {
    const legacy = localStorage.getItem('flowtory.theme');
    if (legacy === 'light' || legacy === 'dark') theme = legacy;
    try {
      const value = JSON.parse(localStorage.getItem('flowtory.ui.preferences.v1') || 'null');
      const state = value?.state;
      if (value?.version === 1 && Object.keys(value).length === 2 && state &&
          Object.keys(state).length === 2 && typeof state.collapsed === 'boolean' &&
          (state.theme === 'system' || state.theme === 'light' || state.theme === 'dark')) theme = state.theme;
    } catch { /* Malformed current preferences do not erase a valid legacy theme. */ }
  } catch { /* Storage can be unavailable in private or restricted browser contexts. */ }
  const resolved = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.querySelectorAll('link[data-theme-icon]').forEach((icon) => {
    const href = icon.getAttribute(`data-${resolved}-href`);
    if (href) icon.setAttribute('href', href);
  });
  document.documentElement.dataset.theme = resolved;
  document.documentElement.classList.toggle('dark', resolved === 'dark');
})();
