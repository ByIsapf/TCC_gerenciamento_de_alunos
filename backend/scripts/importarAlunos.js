/* =========================================
   SISTEMA G.E.A
   CADASTRO EM MASSA DE ALUNOS A PARTIR DE UMA PLANILHA (CSV)

   Uso:
     node backend/scripts/importarAlunos.js backend/scripts/dados/alunos.csv --teste   (só confere, não grava nada)
     node backend/scripts/importarAlunos.js backend/scripts/dados/alunos.csv           (cadastra de verdade)

   Colunas: ra;nome;turma;senha   (turma e senha são opcionais)
   - Sem senha na planilha, o sistema gera uma senha aleatória para o aluno.
   - Turmas que ainda não existem são criadas.
   - RAs que já estão cadastrados são pulados (e avisados).
   - Se QUALQUER linha tiver erro, nada é gravado.
   ========================================= */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const fs = require("fs");
const path = require("path");
const bcrypt = require("bcrypt");
const db = require("../config/database");
const { decodificar, lerAlunos, gerarSenha, semAcento } = require("./lib/csvAlunos");

const args = process.argv.slice(2);
const teste = args.includes("--teste");
const arquivo = args.find(a => !a.startsWith("--"));

function sair(msg) { console.error("\n" + msg + "\n"); process.exitCode = 1; }

async function principal() {

    if (!arquivo) {
        return sair("Informe o arquivo.\nEx.: node backend/scripts/importarAlunos.js backend/scripts/dados/alunos.csv --teste");
    }
    if (!fs.existsSync(arquivo)) return sair(`Arquivo não encontrado: ${arquivo}`);

    /* ---------- 1) ler e conferir a planilha ---------- */
    const { alunos, erros } = lerAlunos(decodificar(fs.readFileSync(arquivo)));

    if (erros.length) {
        console.error(`\nA planilha tem ${erros.length} problema(s). NADA foi gravado.\n`);
        erros.slice(0, 50).forEach(e => console.error("  - " + e));
        if (erros.length > 50) console.error(`  ... e mais ${erros.length - 50}.`);
        return sair("Corrija a planilha e rode de novo.");
    }

    /* ---------- 2) comparar com o banco ---------- */
    const [raRows] = await db.query("SELECT ra FROM alunos");
    const existentes = new Set(raRows.map(r => r.ra));
    const novos = alunos.filter(a => !existentes.has(a.ra));
    const pulados = alunos.length - novos.length;

    const [turmaRows] = await db.query("SELECT id, nome FROM turmas");
    const mapaTurmas = new Map(turmaRows.map(t => [semAcento(t.nome), t.id]));
    const turmasNovas = new Map(); // chave -> nome como veio na planilha
    for (const a of novos) {
        if (a.turma && !mapaTurmas.has(semAcento(a.turma)) && !turmasNovas.has(semAcento(a.turma))) {
            turmasNovas.set(semAcento(a.turma), a.turma);
        }
    }
    const comSenhaDaPlanilha = novos.filter(a => a.senha).length;

    console.log("\n=========== RESUMO ===========");
    console.log(`Alunos na planilha:            ${alunos.length}`);
    console.log(`Já cadastrados (serão pulados): ${pulados}`);
    console.log(`A cadastrar:                    ${novos.length}`);
    console.log(`  com senha da planilha:        ${comSenhaDaPlanilha}`);
    console.log(`  com senha gerada:             ${novos.length - comSenhaDaPlanilha}`);
    console.log(`  sem turma:                    ${novos.filter(a => !a.turma).length}`);
    console.log(`Turmas que serão CRIADAS (${turmasNovas.size}): ${[...turmasNovas.values()].join(" | ") || "nenhuma"}`);
    console.log("Confira a lista de turmas acima: um erro de digitação (ex.: \"1A\" e \"1 A\") cria turmas diferentes.");

    if (teste) return console.log("\nModo --teste: nada foi gravado. Se estiver tudo certo, rode sem o --teste.\n");
    if (!novos.length) return console.log("\nNada novo para cadastrar.\n");

    /* ---------- 3) gerar as senhas (hash) ---------- */
    console.log("\nGerando senhas protegidas (pode levar alguns minutos)...");
    const prontos = [];
    for (let i = 0; i < novos.length; i += 4) {
        const grupo = novos.slice(i, i + 4);
        const hashes = await Promise.all(grupo.map(a => {
            a.senhaInicial = a.senha || gerarSenha();
            return bcrypt.hash(a.senhaInicial, 12);
        }));
        grupo.forEach((a, j) => prontos.push({ ...a, hash: hashes[j] }));
        if (prontos.length % 100 < 4) console.log(`  ${prontos.length}/${novos.length}`);
    }

    /* ---------- 4) salvar o arquivo com as senhas ANTES de gravar no banco ---------- */
    const pasta = path.join(__dirname, "saida");
    fs.mkdirSync(pasta, { recursive: true });
    const agora = new Date();
    const p2 = n => String(n).padStart(2, "0");
    const carimbo = `${agora.getFullYear()}-${p2(agora.getMonth() + 1)}-${p2(agora.getDate())}_${p2(agora.getHours())}${p2(agora.getMinutes())}`;
    const arquivoSenhas = path.join(pasta, `senhas_${carimbo}.csv`);
    const celula = v => `"${String(v).replace(/"/g, '""')}"`;
    fs.writeFileSync(
        arquivoSenhas,
        "\uFEFF" + ["ra;nome;turma;senha_inicial", ...prontos.map(a => [a.ra, a.nome, a.turma, a.senhaInicial].map(celula).join(";"))].join("\r\n"),
        { encoding: "utf8", mode: 0o600 }
    );

    /* ---------- 5) gravar tudo de uma vez (ou nada) ---------- */
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        for (const [chave, nome] of turmasNovas) {
            const [r] = await conn.query("INSERT INTO turmas (nome) VALUES (?)", [nome]);
            mapaTurmas.set(chave, r.insertId);
        }

        for (let i = 0; i < prontos.length; i += 200) {
            const lote = prontos.slice(i, i + 200).map(a => [
                a.ra, a.nome, a.hash, a.turma ? mapaTurmas.get(semAcento(a.turma)) : null
            ]);
            await conn.query("INSERT INTO alunos (ra, nome, senha, turma_id) VALUES ?", [lote]);
        }

        await conn.commit();
    } catch (e) {
        await conn.rollback();
        fs.unlinkSync(arquivoSenhas);
        throw e;
    } finally {
        conn.release();
    }

    console.log(`\nPronto! ${prontos.length} aluno(s) cadastrado(s).`);
    console.log(`Senhas iniciais salvas em: ${arquivoSenhas}`);
    console.log("Entregue à secretaria, guarde em local seguro e apague o arquivo depois. NÃO envie para o GitHub.\n");
}

principal()
    .catch(e => {
        console.error(e.code === "ER_DUP_ENTRY" ? "\nUm RA ou uma turma já existe (cadastro simultâneo?). Nada foi gravado.\n" : e);
        process.exitCode = 1;
    })
    .finally(() => db.end());
