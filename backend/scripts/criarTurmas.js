/* =========================================
   SISTEMA G.E.A
   CRIAR TURMAS PELO TERMINAL
   Uso: node backend/scripts/criarTurmas.js "1º A" "1º B" "2º A"
   - Turmas que já existem são puladas (sem erro).
   - Maiúsculas e acentos não contam: "1º a" e "1º A" são a mesma turma.
   ========================================= */

require("dotenv").config({
    path: require("path").join(__dirname, "../.env")
});

const db = require("../config/database");

const semAcento = t =>
    String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

(async () => {

    const nomes = [...new Set(
        process.argv.slice(2)
            .map(n => n.replace(/\s+/g, " ").trim())
            .filter(Boolean)
    )];

    // Mesma regra da tela da secretaria: de 2 a 100 caracteres
    const invalidos = nomes.filter(n => n.length < 2 || n.length > 100);

    if (!nomes.length || invalidos.length) {
        console.error(
            invalidos.length
                ? `Nome inválido (use de 2 a 100 caracteres): ${invalidos.join(" | ")}`
                : 'Uso: node backend/scripts/criarTurmas.js "1º A" "1º B" "2º A"'
        );
        process.exitCode = 1;
        return;
    }

    const [existentes] = await db.query("SELECT nome FROM turmas");
    const jaTem = new Set(existentes.map(t => semAcento(t.nome)));

    let criadas = 0;

    for (const nome of nomes) {

        if (jaTem.has(semAcento(nome))) {
            console.log(`Já existe:  ${nome}`);
            continue;
        }

        await db.query("INSERT INTO turmas (nome) VALUES (?)", [nome]);
        jaTem.add(semAcento(nome));
        criadas++;
        console.log(`Criada:     ${nome}`);

    }

    console.log(`\n${criadas} turma(s) criada(s).\n`);

})()
.catch(e => {
    console.error(e);
    process.exitCode = 1;
})
.finally(() => db.end());
