const express = require("express");
const cors = require("cors");

require("dotenv").config({ path: require("path").join(__dirname, ".env") });

const db = require("./config/database");
const alunoRoutes = require("./routes/alunoRoutes");
const solicitacoesRoutes = require("./routes/solicitacoesRoutes");
const alunoAuth = require("./middleware/alunoAuth");
const dashboardRoutes = require("./routes/dashboardRoutes");
const authRoutes = require("./routes/authroutes");
const proteger = require("./middleware/authmiddleware");
const protegerAlteracoesAdmin = require("./middleware/protegerAlteracoesAdmin");

const app = express();

// Atrás de proxy/hospedagem (HTTPS terminado no proxy), defina TRUST_PROXY=1 no .env.
// Sem isso, req.ip e req.secure ficam errados (limite de login e checagem de origem).
if (process.env.TRUST_PROXY) {
    app.set("trust proxy", /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
}
const turmasRoutes = require("./routes/turmasRoutes");

// Frontend e API usam a mesma origem; não liberar CORS indiscriminadamente.
app.disable("x-powered-by");
app.use((req,res,next)=>{
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Frame-Options","DENY");
    if(req.path.startsWith("/gestao/") || req.path.startsWith("/api/") || req.path.startsWith("/solicitacoes") || req.path.startsWith("/auth/") || req.path.startsWith("/alunos/")) res.setHeader("Cache-Control","no-store");
    next();
});
app.use(express.json({limit:"16kb"}));
// Verifica origem em requisições que modificam dados; navegadores enviam Origin em fetch POST/PUT/DELETE.
app.use((req,res,next)=>{
    if(!["POST","PUT","PATCH","DELETE"].includes(req.method))return next();
    const origem=req.get("Origin");
    if(!origem)return next(); // Clientes não navegadores podem não enviar Origin; cookies SameSite reduzem CSRF.
    const host=req.get("Host");
    try {if(new URL(origem).host===host)return next();}catch(_){}
    return res.status(403).json({mensagem:"Origem da requisição não autorizada."});
});

// Permite acessar os arquivos do frontend pelo servidor
app.get("/gestao/:pagina", async (req,res,next)=>{
    // toLowerCase: no Windows o disco não diferencia maiúsculas; sem isso /gestao/DASHBOARD.html escapava da proteção.
    const pagina=req.params.pagina.toLowerCase();
    if(!["dashboard.html","solicitacoes.html","turmas.html","faltas.html","configuracoes.html"].includes(pagina))return next();
    proteger(req,res,()=>res.sendFile(require("path").join(__dirname,"../frontend/gestao",pagina)));
});
// Qualquer outro arquivo dentro de /gestao também exige login.
app.use("/gestao", proteger);
app.use(express.static(require("path").join(__dirname, "../frontend")));

// Rotas
app.use("/alunos", alunoRoutes);
app.use("/solicitacoes", alunoAuth, solicitacoesRoutes.aluno);
app.use("/dashboard", proteger, dashboardRoutes);
app.use("/api/solicitacoes", proteger, protegerAlteracoesAdmin, solicitacoesRoutes.admin);
app.use("/api/turmas", proteger, protegerAlteracoesAdmin, turmasRoutes);
app.use("/api/alunos-admin", proteger, protegerAlteracoesAdmin, require("./routes/alunosAdminRoutes"));
app.use("/api/configuracoes", proteger, protegerAlteracoesAdmin, require("./routes/configuracoesRoutes"));
app.use("/auth", authRoutes);

// Rota para testar a conexão com o banco
app.get("/teste-db", proteger, async (req, res) => {
    try {
        const [resultado] = await db.query("SELECT 1 AS ok, @@session.time_zone AS fuso, DATE_FORMAT(NOW(), '%d/%m/%Y %H:%i:%s') AS agora");

        res.json({
            mensagem: "Conexão com o banco funcionando!",
            resultado
        });

    } catch (erro) {
        console.error("Erro ao conectar com o banco:", erro);

        res.status(500).json({
            mensagem: "Erro ao conectar com o banco."
        });
    }
});

// Limpeza periódica (a cada hora) de sessões vencidas.
async function limparVencidos() {
    try {
        await db.query("DELETE FROM sessoes_admin WHERE expiracao < NOW()");
        await db.query("DELETE FROM sessoes_aluno WHERE expiracao < NOW()");
    } catch (erro) {
        console.error("Falha na limpeza de sessões vencidas:", erro.message);
    }
}
limparVencidos();
setInterval(limparVencidos, 60 * 60 * 1000).unref();

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor G.E.A rodando na porta ${PORT}`);
});