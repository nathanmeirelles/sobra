// Sobra v2.4: anti-clickjacking. frame-ancestors não vale em <meta>; então, dentro de um iframe de outro site, o app
// fica escondido (CSS de html[data-em-frame]), não inicia (js/app.js confere a marca) e mostra só o aviso.
// Carregado primeiro, no <head>, antes de qualquer outro script.
"use strict";
(function () {
  var emFrame;
  try { emFrame = window.top !== window.self; } catch (e) { emFrame = true; } // top de outra origem pode lançar
  if (!emFrame) return;
  document.documentElement.setAttribute("data-em-frame", "");
  var avisar = function () {
    if (document.getElementById("em-frame")) return;
    var p = document.createElement("p");
    p.id = "em-frame";
    p.textContent = "Abra o Sobra diretamente em nathanmeirelles.github.io/sobra";
    document.body.appendChild(p);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", avisar, { once: true });
  else avisar();
})();
