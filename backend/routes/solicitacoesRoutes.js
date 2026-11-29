/* =========================================
   SISTEMA G.E.A
   ROTAS DE SOLICITAÇÃO DE ENTRADA
   ========================================= */

const express = require("express");
const c = require("../controllers/solicitacoesController");

/* ALUNO (exige login do aluno: montado com alunoAuth no server.js) */
const aluno = express.Router();
aluno.post("/", c.solicitar);
aluno.get("/minha", c.minha);

/* SECRETARIA (exige login da secretaria: montado com proteger no server.js) */
const admin = express.Router();
admin.get("/", c.listar);
admin.get("/resumo", c.resumo);
admin.post("/:id/autorizar", c.autorizar);
admin.post("/:id/negar", c.negar);

module.exports = { aluno, admin };
