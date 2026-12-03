/* Aplica el tema (claro/oscuro) antes de pintar la app. Fichero aparte para permitir una CSP sin scripts en línea. */
(function () {
  try {
    var stored = localStorage.getItem('misdecimos_theme_mode');
    var mode = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#000000' : '#F5F5F7');
    }
  } catch (e) {}
})();
