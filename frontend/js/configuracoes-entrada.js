
/* =========================================
   SISTEMA G.E.A
   CONFIGURAÇÕES DE ENTRADA DOS ALUNOS
   ========================================= */


/* =========================================
   ELEMENTOS DO FORMULÁRIO
   ========================================= */

const form = document.getElementById("config-form");

const msg = document.getElementById("mensagem");


/* =========================================
   CARREGAR CONFIGURAÇÕES DO SERVIDOR
   ========================================= */

async function carregar() {

    try {

        /* =================================
           CONSULTAR CONFIGURAÇÕES NA API
           ================================= */

        const r = await fetch("/api/configuracoes");

        const d = await r.json();


        /* =================================
           VERIFICAR ERROS DA REQUISIÇÃO
           ================================= */

        if (!r.ok) {

            throw Error(
                d.mensagem || "Falha ao carregar"
            );

        }


        /* =================================
           PREENCHER HORÁRIO DE ENTRADA
           ================================= */

        document.getElementById(
            "entrada"
        ).value = d.horario_entrada;


        /* =================================
           PREENCHER TOLERÂNCIA DE ATRASO
           ================================= */

        document.getElementById(
            "tolerancia"
        ).value = d.tolerancia_minutos;


        /* =================================
           PREENCHER HORÁRIO DE ENCERRAMENTO
           ================================= */

        document.getElementById(
            "encerramento"
        ).value = d.horario_encerramento;

        atualizarPrevia();

    }

    /* =====================================
       TRATAMENTO DE ERROS
       ===================================== */

    catch (e) {

        msg.textContent = e.message;

    }

}


/* =========================================
   SALVAR CONFIGURAÇÕES DE ENTRADA
   ========================================= */

form.addEventListener(
    "submit",
    async e => {

        /* =================================
           IMPEDIR RECARREGAMENTO DA PÁGINA
           ================================= */

        e.preventDefault();


        /* =================================
           EXIBIR MENSAGEM DE CARREGAMENTO
           ================================= */

        msg.textContent = "Salvando...";


        /* =================================
           ENVIAR CONFIGURAÇÕES AO SERVIDOR
           ================================= */

        try {

            const r = await fetch(
                "/api/configuracoes",
                {

                    method: "PUT",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify({

                        /* HORÁRIO DE ENTRADA */

                        horario_entrada:
                            document.getElementById(
                                "entrada"
                            ).value,


                        /* TOLERÂNCIA DE ATRASO */

                        tolerancia_minutos:
                            Number(
                                document.getElementById(
                                    "tolerancia"
                                ).value
                            ),


                        /* HORÁRIO DE ENCERRAMENTO */

                        horario_encerramento:
                            document.getElementById(
                                "encerramento"
                            ).value

                    })

                }
            );


            /* =================================
               RECEBER RESPOSTA DO SERVIDOR
               ================================= */

            const d = await r.json();


            /* =================================
               VERIFICAR ERROS
               ================================= */

            if (!r.ok) {

                throw Error(
                    d.mensagem || "Erro ao salvar"
                );

            }


            /* =================================
               EXIBIR CONFIRMAÇÃO
               ================================= */

            msg.textContent = d.mensagem;

        }

        /* =================================
           TRATAMENTO DE ERROS
           ================================= */

        catch (e) {

            msg.textContent = e.message;

        }

    }
);


/* =========================================
   ENCERRAR SESSÃO DO ADMINISTRADOR
   ========================================= */

document.getElementById("sair").addEventListener(
    "click",
    e => {

        /* =================================
           IMPEDIR NAVEGAÇÃO AUTOMÁTICA
           ================================= */

        e.preventDefault();


        /* =================================
           SOLICITAR LOGOUT AO SERVIDOR
           ================================= */

        fetch("/auth/logout", {

            method: "POST"

        })

        /* =================================
           REDIRECIONAR PARA O LOGIN
           ================================= */

        .finally(() => {

            location.href = "../secretaria/login.html";

        });

    }
);


/* =========================================
   REGRA DO ATRASO: abertura + tolerância
   ========================================= */

function atualizarPrevia() {

    const previa = document.getElementById("previa-atraso");
    const entrada = document.getElementById("entrada").value;
    const tolerancia = Number(document.getElementById("tolerancia").value);

    if (!previa) return;

    if (!/^\d{2}:\d{2}$/.test(entrada) || !Number.isFinite(tolerancia)) {
        previa.textContent = "";
        return;
    }

    const total = Number(entrada.slice(0, 2)) * 60 + Number(entrada.slice(3, 5)) + tolerancia;

    previa.textContent = total >= 24 * 60
        ? "Atenção: o horário de atraso passa da meia-noite."
        : "Será considerado ATRASO quem solicitar a partir das " +
          String(Math.floor(total / 60)).padStart(2, "0") + ":" +
          String(total % 60).padStart(2, "0") + ".";
}

["entrada", "tolerancia"].forEach(id =>
    document.getElementById(id).addEventListener("input", atualizarPrevia)
);


/* =========================================
   INICIALIZAÇÃO DA PÁGINA
   ========================================= */

carregar();
