(function () {
  let guardado = null;
  try {
    guardado = localStorage.getItem('almacenity.tema');
  } catch {
    guardado = null;
  }
  const oscuro =
    guardado === 'oscuro' ||
    (guardado !== 'claro' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (oscuro) {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.querySelector('meta[name="theme-color"]').setAttribute('content', '#1a222d');
  }
})();
