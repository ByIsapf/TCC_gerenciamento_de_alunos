
/* =========================================
   SISTEMA G.E.A
   AVISO DE NOVAS SOLICITAÇÕES (todas as páginas da secretaria)
   - número vermelho ao lado de "Solicitações" no menu
   - número no título da aba do navegador
   - aviso na tela quando chega uma solicitação nova
   ========================================= */

(() => {

    const link = document.querySelector('.menu a[href="solicitacoes.html"]');
    if (!link) return;

    const naPagina = location.pathname.toLowerCase().endsWith("/solicitacoes.html");
    const tituloOriginal = document.title.replace(/^\(\d+\)\s*/, "");

    const css = document.createElement("style");
    css.textContent = `
        .gea-badge { display:inline-flex; align-items:center; justify-content:center; min-width:20px; height:20px; margin-left:8px; padding:0 6px; border-radius:10px; background:#c0392b; color:#fff; font-size:12px; font-weight:700; line-height:1; }
        .gea-badge[hidden] { display:none; }
        .gea-aviso { position:fixed; right:20px; bottom:20px; z-index:9999; display:flex; align-items:center; gap:14px; max-width:340px; padding:14px 16px; border-radius:12px; background:#1d374c; color:#fff; box-shadow:0 12px 30px rgba(29,55,76,.35); font-family:Arial,Helvetica,sans-serif; font-size:14px; }
        .gea-aviso a { color:#fff; font-weight:700; white-space:nowrap; }
    `;
    document.head.appendChild(css);

    const badge = document.createElement("span");
    badge.className = "gea-badge";
    badge.hidden = true;
    link.appendChild(badge);

    let anterior = null;
    let timer = null;
    let temporizadorAviso = null;

    function avisar() {
        document.querySelector(".gea-aviso")?.remove();
        clearTimeout(temporizadorAviso);

        const caixa = document.createElement("div");
        caixa.className = "gea-aviso";
        caixa.setAttribute("role", "status");

        const texto = document.createElement("span");
        texto.textContent = "Nova solicitação de entrada";

        const ver = document.createElement("a");
        ver.href = "solicitacoes.html";
        ver.textContent = "Ver agora";

        caixa.append(texto, ver);
        document.body.appendChild(caixa);
        temporizadorAviso = setTimeout(() => caixa.remove(), 8000);
    }

    async function verificar() {
        try {
            const r = await fetch("/api/solicitacoes/resumo", { cache: "no-store" });
            if (r.status === 401) { clearInterval(timer); return; }
            if (!r.ok) return;

            const { pendentes } = await r.json();

            badge.textContent = pendentes;
            badge.hidden = !pendentes;
            document.title = pendentes ? `(${pendentes}) ${tituloOriginal}` : tituloOriginal;

            if (anterior !== null && pendentes > anterior && !naPagina) avisar();
            anterior = pendentes;
        } catch (_) { /* sem conexão: tenta de novo no próximo ciclo */ }
    }

    verificar();
    timer = setInterval(verificar, 5000);

})();
