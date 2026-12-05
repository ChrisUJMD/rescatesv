// Mejoras progresivas mínimas (la app funciona sin JavaScript).
(function () {
  // Animación de contadores de impacto.
  document.querySelectorAll('[data-count]').forEach(function (el) {
    var fin = parseFloat(el.getAttribute('data-count')) || 0;
    var dec = fin % 1 ? 1 : 0;
    var t0 = null;
    function paso(t) {
      if (!t0) t0 = t;
      var p = Math.min((t - t0) / 900, 1);
      el.textContent = (fin * (1 - Math.pow(1 - p, 3))).toLocaleString('es-SV', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (p < 1) requestAnimationFrame(paso);
    }
    if (fin > 0) requestAnimationFrame(paso);
  });
  // Evita doble envío de formularios.
  document.querySelectorAll('form[method="post"]').forEach(function (f) {
    f.addEventListener('submit', function () {
      var b = f.querySelector('button');
      if (b) { setTimeout(function () { b.disabled = true; }, 0); }
    });
  });
  // Oculta el mensaje flash.
  var flash = document.querySelector('.flash');
  if (flash) setTimeout(function () { flash.classList.add('hide'); }, 6000);
})();
