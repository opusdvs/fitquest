// This is a classic, render-blocking script, independent of the React bundle.
// Resolve the preference before the first stylesheet can paint the document.
(() => {
  let preference = 'system'
  try {
    const saved = window.localStorage.getItem('fitquest.theme')
    if (saved === 'light' || saved === 'dark') preference = saved
  } catch {
    // The system preference remains usable without local storage.
  }
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  document.documentElement.dataset.themeMode = preference
  document.documentElement.dataset.theme = preference === 'system'
    ? systemDark ? 'dark' : 'light'
    : preference
})()
