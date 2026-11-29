/* =========================================
   SISTEMA G.E.A
   SOLICITAÇÕES DE ENTRADA

   Fluxo:
   1) O aluno (logado) clica em "Confirmar presença"  -> solicitacao PENDENTE
   2) A secretaria autoriza ou recusa
        - autorizar: a presença vai para "frequencias"
        - recusar:   o aluno vê um aviso para aguardar alguém falar com ele
                     (a secretaria ainda pode autorizar depois)

   REGRA DO ATRASO:
   é atraso quem SOLICITA a partir de (horário de entrada + tolerância),
   ex.: entrada 07:00 + tolerância 60 min = atraso a partir das 08:00:00.
   Conta o horário em que o aluno clicou, e não o da autorização,
   para a demora da secretaria não prejudicar o aluno.
   ========================================= */

const db = require("../config/database");

function falha(res, e) {
    console.error(e);
    res.status(500).json({ mensagem: "Erro ao processar a solicitação." });
}

/* ---------- regras de horário ---------- */

async function lerRegras(conn) {
    const [[cfg]] = await conn.query(
        `SELECT
            TIME_TO_SEC(horario_entrada)      AS entrada,
            tolerancia_minutos                AS tolerancia,
            TIME_TO_SEC(horario_encerramento) AS encerramento,
            TIME_FORMAT(horario_entrada, '%H:%i')      AS entradaTxt,
            TIME_FORMAT(horario_encerramento, '%H:%i') AS encerramentoTxt
         FROM configuracoes_entrada
         WHERE id = 1`
    );
    return cfg || null;
}

// Segundos (desde 00:00) a partir dos quais é atraso.
const limiteAtraso = cfg => Number(cfg.entrada) + Number(cfg.tolerancia) * 60;

// "a partir das 08:00" => 08:00:00 já é atraso (>=)
const classificar = (segundos, cfg) =>
    Number(segundos) >= limiteAtraso(cfg) ? "atrasado" : "presente";

function formatarHora(segundos) {
    const h = Math.floor(segundos / 3600), m = Math.floor((segundos % 3600) / 60);
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

/* ---------- situação do aluno hoje ---------- */

async function estadoDoAluno(alunoId) {

    const [reg] = await db.query(
        `SELECT status, TIME_FORMAT(horario, '%H:%i') AS horario
         FROM frequencias
         WHERE aluno_id = ? AND data = CURDATE()`,
        [alunoId]
    );

    if (reg.length) {
        return reg[0].status === "falta"
            ? { situacao: "falta" }
            : { situacao: "autorizada", status: reg[0].status, horario: reg[0].horario };
    }

    const [sol] = await db.query(
        `SELECT status, TIME_FORMAT(solicitado_em, '%H:%i') AS solicitadoEm
         FROM solicitacoes_entrada
         WHERE aluno_id = ? AND data = CURDATE()`,
        [alunoId]
    );

    // "autorizada" sem presença gravada (registro removido depois) volta a permitir nova solicitação
    if (sol.length && sol[0].status !== "autorizada") {
        return { situacao: sol[0].status, solicitadoEm: sol[0].solicitadoEm };
    }

    return { situacao: "nenhuma" };
}

/* =========================================
   ALUNO: SOLICITAR ENTRADA
   ========================================= */

async function solicitar(req, res) {
    try {

        // Já pediu, já foi registrado ou tem falta: devolve a situação sem duplicar nada.
        const atual = await estadoDoAluno(req.alunoId);
        if (atual.situacao !== "nenhuma") return res.json(atual);

        const cfg = await lerRegras(db);
        if (!cfg) {
            return res.status(503).json({
                mensagem: "Configuração de entrada não encontrada. Execute a migração do banco."
            });
        }

        const [[agora]] = await db.query("SELECT TIME_TO_SEC(CURTIME()) AS seg");

        if (Number(agora.seg) < Number(cfg.entrada)) {
            return res.status(403).json({
                mensagem: `A confirmação de presença abre às ${cfg.entradaTxt}.`
            });
        }

        if (Number(agora.seg) > Number(cfg.encerramento)) {
            return res.status(403).json({
                mensagem: `O registro de presença foi encerrado às ${cfg.encerramentoTxt}. Procure a secretaria.`
            });
        }

        await db.query(
            `INSERT INTO solicitacoes_entrada (aluno_id, data, solicitado_em)
             VALUES (?, CURDATE(), NOW())
             ON DUPLICATE KEY UPDATE
                status = 'pendente',
                solicitado_em = NOW(),
                respondido_em = NULL,
                respondido_por = NULL`,
            [req.alunoId]
        );

        res.status(201).json(await estadoDoAluno(req.alunoId));

    } catch (e) { falha(res, e); }
}

/* =========================================
   ALUNO: CONSULTAR A PRÓPRIA SITUAÇÃO
   ========================================= */

async function minha(req, res) {
    try { res.json(await estadoDoAluno(req.alunoId)); }
    catch (e) { falha(res, e); }
}

/* =========================================
   SECRETARIA: LISTAR SOLICITAÇÕES DE HOJE
   (pendentes e recusadas)
   ========================================= */

async function listar(req, res) {
    try {

        const cfg = await lerRegras(db);

        const [rows] = await db.query(
            `SELECT
                s.id, a.nome, a.ra, t.nome AS turma, s.status,
                TIME_FORMAT(s.solicitado_em, '%H:%i') AS horario,
                TIME_TO_SEC(TIME(s.solicitado_em))    AS seg,
                TIMESTAMPDIFF(MINUTE, s.solicitado_em, NOW()) AS esperaMin
             FROM solicitacoes_entrada s
             JOIN alunos a ON a.id = s.aluno_id
             LEFT JOIN turmas t ON t.id = a.turma_id
             WHERE s.data = CURDATE()
               AND s.status IN ('pendente', 'negada')
             ORDER BY (s.status = 'pendente') DESC, s.solicitado_em ASC
             LIMIT 200`
        );

        const itens = rows.map(r => ({
            id: r.id,
            nome: r.nome,
            ra: r.ra,
            turma: r.turma,
            status: r.status,
            horario: r.horario,
            esperaMin: Number(r.esperaMin),
            atrasado: cfg ? Number(r.seg) >= limiteAtraso(cfg) : false
        }));

        res.json({
            pendentes: itens.filter(i => i.status === "pendente").length,
            atrasoApartirDe: cfg ? formatarHora(limiteAtraso(cfg)) : null,
            itens
        });

    } catch (e) { falha(res, e); }
}

/* =========================================
   SECRETARIA: CONTAGEM PARA O AVISO NO MENU
   ========================================= */

async function resumo(req, res) {
    try {
        const [[r]] = await db.query(
            `SELECT COUNT(*) AS pendentes
             FROM solicitacoes_entrada
             WHERE data = CURDATE() AND status = 'pendente'`
        );
        res.json({ pendentes: Number(r.pendentes) });
    } catch (e) { falha(res, e); }
}

/* =========================================
   SECRETARIA: AUTORIZAR
   ========================================= */

async function autorizar(req, res) {

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ mensagem: "ID inválido." });
    }

    let conn;

    try {

        conn = await db.getConnection();
        await conn.beginTransaction();

        const [rows] = await conn.query(
            `SELECT
                s.id, s.aluno_id, s.status, a.nome,
                DATE_FORMAT(s.data, '%Y-%m-%d')         AS data,
                TIME_FORMAT(s.solicitado_em, '%H:%i:%s') AS hora,
                TIME_TO_SEC(TIME(s.solicitado_em))       AS seg,
                (s.data = CURDATE())                     AS hoje
             FROM solicitacoes_entrada s
             JOIN alunos a ON a.id = s.aluno_id
             WHERE s.id = ?
             FOR UPDATE`,
            [id]
        );

        if (!rows.length) {
            await conn.rollback();
            return res.status(404).json({ mensagem: "Solicitação não encontrada." });
        }

        const s = rows[0];

        if (!Number(s.hoje)) {
            await conn.rollback();
            return res.status(410).json({ mensagem: "Esta solicitação é de outro dia." });
        }

        if (s.status === "autorizada") {
            await conn.rollback();
            return res.json({ mensagem: `A entrada de ${s.nome} já estava autorizada.` });
        }

        const cfg = await lerRegras(conn);
        if (!cfg) {
            await conn.rollback();
            return res.status(503).json({ mensagem: "Configuração de entrada não encontrada." });
        }

        const status = classificar(s.seg, cfg);

        // Grava a presença com o horário em que o aluno SOLICITOU.
        // Se já existir "falta" lançada hoje, ela é substituída (a secretaria está confirmando a presença);
        // presença/atraso que já existiam são mantidos.
        await conn.query(
            `INSERT INTO frequencias (aluno_id, data, horario, status)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                horario       = IF(status = 'falta', VALUES(horario), horario),
                justificativa = IF(status = 'falta', NULL, justificativa),
                status        = IF(status = 'falta', VALUES(status), status)`,
            [s.aluno_id, s.data, s.hora, status]
        );

        await conn.query(
            `UPDATE solicitacoes_entrada
             SET status = 'autorizada', respondido_em = NOW(), respondido_por = ?
             WHERE id = ?`,
            [req.adminId, id]
        );

        await conn.commit();

        const hhmm = s.hora.slice(0, 5);
        res.json({
            status,
            mensagem: status === "atrasado"
                ? `Entrada de ${s.nome} autorizada com ATRASO (solicitou às ${hhmm}).`
                : `Presença de ${s.nome} registrada (${hhmm}).`
        });

    } catch (e) {
        if (conn) await conn.rollback().catch(() => {});
        falha(res, e);
    } finally {
        if (conn) conn.release();
    }
}

/* =========================================
   SECRETARIA: RECUSAR
   ========================================= */

async function negar(req, res) {

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ mensagem: "ID inválido." });
    }

    try {

        const [r] = await db.query(
            `UPDATE solicitacoes_entrada
             SET status = 'negada', respondido_em = NOW(), respondido_por = ?
             WHERE id = ? AND data = CURDATE() AND status = 'pendente'`,
            [req.adminId, id]
        );

        if (r.affectedRows) {
            return res.json({ mensagem: "Solicitação recusada. O aluno foi orientado a aguardar." });
        }

        const [rows] = await db.query(
            `SELECT status FROM solicitacoes_entrada WHERE id = ?`, [id]
        );

        if (!rows.length) return res.status(404).json({ mensagem: "Solicitação não encontrada." });
        if (rows[0].status === "negada") return res.json({ mensagem: "Solicitação já estava recusada." });
        if (rows[0].status === "autorizada") return res.status(409).json({ mensagem: "Esta solicitação já foi autorizada." });
        res.status(410).json({ mensagem: "Esta solicitação é de outro dia." });

    } catch (e) { falha(res, e); }
}

module.exports = { solicitar, minha, listar, resumo, autorizar, negar };
