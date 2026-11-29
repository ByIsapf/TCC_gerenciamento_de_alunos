
/* =========================================
   SISTEMA G.E.A
   TELA DE SOLICITAÇÕES DE ENTRADA (SECRETARIA)
   Atualiza sozinha a cada 4 segundos.
   ========================================= */

(() => {

    const $ = id => document.getElementById(id);
    const msg = $("status");

    let ultimo = "";
    let ocupado = false;

    function el(tag, classe, texto) {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto !== undefined) e.textContent = texto;
        return e;
    }

    function quando(it) {
        if (it.status !== "pendente") return `Solicitou às ${it.horario}`;
        return it.esperaMin < 1
            ? `Solicitou às ${it.horario} • agora mesmo`
            : `Solicitou às ${it.horario} • há ${it.esperaMin} min`;
    }

    function cartao(it) {

        const c = el("article", "solic-card" + (it.atrasado ? " atrasado" : ""));

        const info = el("div", "solic-info");
        info.append(
            el("strong", "", it.nome),
            el("span", "", `RA ${it.ra} • ${it.turma || "Sem turma"}`),
            el("span", "", quando(it))
        );
        if (it.atrasado) {
            info.append(el("span", "solic-etiqueta", "Será registrado como ATRASO"));
        }

        const acoes = el("div", "solic-acoes");

        const autorizar = el("button", "btn-autorizar", "Autorizar");
        autorizar.type = "button";
        autorizar.addEventListener("click", () => responder(it.id, "autorizar"));
        acoes.append(autorizar);

        if (it.status === "pendente") {
            const recusar = el("button", "btn-recusar", "Recusar");
            recusar.type = "button";
            recusar.addEventListener("click", () => responder(it.id, "negar"));
            acoes.append(recusar);
        }

        c.append(info, acoes);
        return c;
    }

    function desenhar(d) {

        const pendentes = d.itens.filter(i => i.status === "pendente");
        const recusadas = d.itens.filter(i => i.status === "negada");

        $("contador").textContent = pendentes.length;
        $("lista-pendentes").replaceChildren(...pendentes.map(cartao));
        $("vazio").hidden = pendentes.length > 0;

        $("lista-recusadas").replaceChildren(...recusadas.map(cartao));
        $("painel-recusadas").hidden = recusadas.length === 0;

        $("regra-atraso").textContent = d.atrasoApartirDe
            ? `Quem solicitar a partir das ${d.atrasoApartirDe} é registrado como atraso.`
            : "As novas solicitações aparecem aqui sozinhas.";
    }

    async function carregar(forcar) {
        try {
            const r = await fetch("/api/solicitacoes", { cache: "no-store" });

            if (r.status === 401) {
                location.href = "../secretaria/login.html";
                return;
            }

            const d = await r.json();
            if (!r.ok) throw new Error(d.mensagem || "Falha ao carregar.");

            const chave = JSON.stringify(d);
            if (!forcar && chave === ultimo) return;   // nada mudou: não redesenha
            ultimo = chave;
            desenhar(d);

        } catch (e) {
            msg.textContent = "Não foi possível atualizar a lista. Verifique a conexão.";
        }
    }

    async function responder(id, acao) {

        if (ocupado) return;
        ocupado = true;
        document.querySelectorAll(".solic-card button").forEach(b => { b.disabled = true; });

        try {
            const r = await fetch(`/api/solicitacoes/${id}/${acao}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: "{}"
            });
            const d = await r.json().catch(() => ({}));
            msg.textContent = d.mensagem || (r.ok ? "Feito." : "Não foi possível concluir.");
        } catch (e) {
            msg.textContent = "Sem conexão com o servidor.";
        } finally {
            ocupado = false;
            await carregar(true);
        }
    }

    /* SAIR */
    $("sair").addEventListener("click", e => {
        e.preventDefault();
        fetch("/auth/logout", { method: "POST" })
            .finally(() => { location.href = "../secretaria/login.html"; });
    });

    carregar(true);
    setInterval(carregar, 4000);

})();
