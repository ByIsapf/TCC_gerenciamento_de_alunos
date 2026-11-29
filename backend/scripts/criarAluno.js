/* =========================================
   SISTEMA G.E.A
   CADASTRO DE ALUNO PELO TERMINAL (uso em testes)
   Uso: node scripts/criarAluno.js RA "Nome do Aluno" senha [turma_id]
   ========================================= */

require("dotenv").config({
    path: require("path").join(__dirname, "../.env")
});

const bcrypt = require("bcrypt");
const db = require("../config/database");

(async () => {

    const [ra, nome, senha, turmaId] = process.argv.slice(2);

    const turma = turmaId === undefined ? null : Number(turmaId);

    // Mesmas regras do cadastro feito pela secretaria (alunosAdminRoutes.js)
    if (
        !/^[0-9]{4,20}$/.test(ra || "") ||
        !nome || nome.trim().length < 2 || nome.trim().length > 100 ||
        !senha || senha.length < 8 || senha.length > 72 ||
        (turma !== null && (!Number.isInteger(turma) || turma < 1))
    ) {
        console.error(
            'Uso: node scripts/criarAluno.js RA "Nome do Aluno" senha [turma_id]\n' +
            "RA: 4 a 20 números | senha: 8 a 72 caracteres"
        );
        process.exitCode = 1;
        return;
    }

    await db.query(
        `INSERT INTO alunos (ra, nome, senha, turma_id)
         VALUES (?, ?, ?, ?)`,
        [ra, nome.trim(), await bcrypt.hash(senha, 12), turma]
    );

    console.log("Aluno cadastrado.");

})()
.catch(e => {
    console.error(
        e.code === "ER_DUP_ENTRY" ? "Esse RA já está cadastrado." : e
    );
    process.exitCode = 1;
})
.finally(() => db.end());
