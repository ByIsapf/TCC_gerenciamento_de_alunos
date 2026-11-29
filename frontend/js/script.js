const bg=document.getElementById("background-effects");
if(bg)for(let i=0;i<35;i++){const p=document.createElement("div");p.className="particle";p.style.left=Math.random()*100+"%";p.style.animationDuration=(Math.random()*10+8)+"s";p.style.animationDelay=Math.random()*8+"s";p.style.width=p.style.height=(Math.random()*5+2)+"px";bg.appendChild(p);}

/* =========================================
   AVISO DE LOGIN E BLOQUEIO POR TENTATIVAS
   ========================================= */
let intervaloBloqueioLogin = null;
let fimBloqueioLogin = 0;
function avisoLogin(texto) {
  const aviso = document.getElementById("aviso-login");
  if (!aviso) return;
  aviso.textContent = texto;
  aviso.style.display = texto ? "block" : "none";
}
function mostrarBloqueioLogin(segundos) {
  clearInterval(intervaloBloqueioLogin);
  fimBloqueioLogin = Date.now() + Math.max(1, segundos) * 1000;
  const botao = document.querySelector('#formstudent button[type="submit"]');
  function atualizar() {
    const restante = Math.max(0, Math.ceil((fimBloqueioLogin - Date.now()) / 1000));
    if (!restante) {
      clearInterval(intervaloBloqueioLogin);
      intervaloBloqueioLogin = null;
      fimBloqueioLogin = 0;
      if (botao) botao.disabled = false;
      avisoLogin("");
      return;
    }
    if (botao) botao.disabled = true;
    const minutos = Math.floor(restante / 60);
    const segundosRestantes = String(restante % 60).padStart(2, "0");
    avisoLogin(`🔒 Muitas tentativas incorretas. Tente novamente em ${minutos}:${segundosRestantes}.`);
  }
  atualizar();
  intervaloBloqueioLogin = setInterval(atualizar, 1000);
}

/* =========================================
   CARTÃO "PRESENÇA"
   ========================================= */
const estadoBox = document.getElementById("presenca-estado");
const btnConfirmar = document.getElementById("btn-confirmar");
const INTERVALO_CONSULTA = 3000;      // enquanto espera a resposta da secretaria
let consultaAtiva = false;
let geracaoSessaoAluno = 0;
let temporizadorConsulta = null;

const TONS = {
  neutro: { cor: "#8495a3", borda: "#c7d4de", fundo: "#f7f9fb" },
  ok:     { cor: "#1f6b45", borda: "#9bd3b5", fundo: "#f1faf5" },
  aviso:  { cor: "#7a4f00", borda: "#f0d28a", fundo: "#fff8e6" }
};
function mostrarEstado(icone, texto, tom) {
  if (!estadoBox) return;
  const t = TONS[tom || "neutro"];
  estadoBox.style.color = t.cor;
  estadoBox.style.borderColor = t.borda;
  estadoBox.style.background = t.fundo;
  const i = document.createElement("span");
  i.className = "qr-lock";
  i.textContent = icone;
  const m = document.createElement("span");
  m.textContent = texto;
  m.style.padding = "0 10px";
  m.style.lineHeight = "1.4";
  estadoBox.replaceChildren(i, m);
}
function mostrarBotao(visivel) {
  if (btnConfirmar) btnConfirmar.style.display = visivel ? "block" : "none";
}
function pararConsulta() {
  consultaAtiva = false;
  clearTimeout(temporizadorConsulta);
  temporizadorConsulta = null;
}

// Mostra na tela a situação devolvida pelo servidor.
function aplicarSituacao(d) {
  mostrarBotao(false);
  switch (d.situacao) {
    case "nenhuma":
      mostrarEstado("✓", "Login feito. Clique em confirmar quando estiver na escola.", "neutro");
      mostrarBotao(true);
      pararConsulta();
      break;
    case "pendente":
      mostrarEstado("⏳", "Solicitação enviada. Aguarde a autorização da secretaria.", "neutro");
      continuarConsulta();
      break;
    case "negada":
      mostrarEstado("⚠️", "Aguarde. Alguém da secretaria vai falar com você.", "aviso");
      continuarConsulta();
      break;
    case "autorizada":
      pararConsulta();
      if (d.status === "atrasado") mostrarEstado("⚠️", `Presença registrada com ATRASO às ${d.horario}.`, "aviso");
      else mostrarEstado("✓", `Presença confirmada às ${d.horario}.`, "ok");
      break;
    case "falta":
      pararConsulta();
      mostrarEstado("⚠️", "Há uma falta registrada para você hoje. Procure a secretaria.", "aviso");
      break;
    default:
      mostrarEstado("⚠️", "Situação desconhecida. Atualize a página.", "aviso");
  }
}

function sessaoExpirada() {
  pararConsulta();
  geracaoSessaoAluno++;
  alternarEstadoLogin(false);
  mostrarBotao(false);
  mostrarEstado("🔒", "Sua sessão expirou. Faça login novamente.", "aviso");
}

function continuarConsulta() {
  if (temporizadorConsulta) return;
  consultaAtiva = true;
  const geracao = geracaoSessaoAluno;
  temporizadorConsulta = setTimeout(() => {
    temporizadorConsulta = null;
    if (consultaAtiva && geracao === geracaoSessaoAluno) consultarSituacao();
  }, INTERVALO_CONSULTA);
}

async function consultarSituacao() {
  const geracao = geracaoSessaoAluno;
  try {
    const resp = await fetch("/solicitacoes/minha", { cache: "no-store", credentials: "same-origin" });
    if (resp.status === 401) { if (geracao === geracaoSessaoAluno) sessaoExpirada(); return false; }
    const d = await resp.json();
    if (geracao !== geracaoSessaoAluno) return false;
    if (!resp.ok) throw new Error(d.mensagem || "Falha ao consultar.");
    aplicarSituacao(d);
    return true;
  } catch (err) {
    // Falha de rede: mantém a tela e tenta de novo.
    if (geracao === geracaoSessaoAluno && consultaAtiva) continuarConsulta();
    return false;
  }
}

/* CONFIRMAR PRESENÇA = enviar a solicitação para a secretaria */
btnConfirmar?.addEventListener("click", async () => {
  const geracao = geracaoSessaoAluno;
  btnConfirmar.disabled = true;
  try {
    const resp = await fetch("/solicitacoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: "{}"
    });
    if (resp.status === 401) { sessaoExpirada(); return; }
    const d = await resp.json();
    if (geracao !== geracaoSessaoAluno) return;
    if (!resp.ok) throw new Error(d.mensagem || "Não foi possível enviar a solicitação.");
    aplicarSituacao(d);
  } catch (err) {
    mostrarEstado("⚠️", err.message || "Não foi possível enviar a solicitação.", "aviso");
    mostrarBotao(true);
  } finally {
    btnConfirmar.disabled = false;
  }
});

/* =========================================
   LOGIN / SAIR
   ========================================= */
function alternarEstadoLogin(logado){
  const form=document.getElementById("formstudent");
  const botaoSair=document.getElementById("btn-logout-aluno");
  const ra=document.getElementById("ra");
  const senha=document.getElementById("password");
  if(form)form.querySelectorAll('input').forEach(el=>el.disabled=logado);
  const botaoEntrar=form?.querySelector('button[type="submit"]');
  if(botaoEntrar)botaoEntrar.style.display=logado?'none':'';
  if(botaoSair){botaoSair.hidden=!logado;botaoSair.style.display=logado?'block':'none';}
  if(!logado){if(ra)ra.value='';if(senha)senha.value='';}
}
async function sairDaContaAluno(){
  // Invalida consultas pendentes antes de chamar o servidor.
  pararConsulta();
  geracaoSessaoAluno++;
  const botaoSair=document.getElementById("btn-logout-aluno");
  if(botaoSair)botaoSair.disabled=true;
  try{
    const resp=await fetch('/alunos/logout',{method:'POST',credentials:'same-origin'});
    if(!resp.ok)throw new Error('Não foi possível encerrar a sessão. Tente novamente.');
    mostrarBotao(false);
    mostrarEstado("🔒","Aguardando login","neutro");
    alternarEstadoLogin(false);
    avisoLogin('Você saiu da sua conta com segurança.');
  }catch(erro){
    avisoLogin(erro.message||'Falha ao sair. Tente novamente.');
  }finally{if(botaoSair)botaoSair.disabled=false;}
}
document.getElementById('btn-logout-aluno')?.addEventListener('click',sairDaContaAluno);

document.getElementById("formstudent")?.addEventListener("submit",async e=>{
  e.preventDefault();
  if (fimBloqueioLogin > Date.now()) return;
  const ra=document.getElementById("ra").value.trim(),senha=document.getElementById("password").value;
  const botao=document.querySelector('#formstudent button[type="submit"]');
  if (botao) botao.disabled=true;
  try{
    avisoLogin("");
    const resp=await fetch("/alunos/login",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({ra,senha})});
    const d=await resp.json();
    if(resp.status===429){
      const cabecalho=Number(resp.headers.get("Retry-After"));
      const segundos=Number.isFinite(cabecalho)&&cabecalho>0?cabecalho:900;
      mostrarBloqueioLogin(segundos);
      return;
    }
    if(!resp.ok)throw Error(d.mensagem||"Falha no login.");
    avisoLogin("");
    geracaoSessaoAluno++;
    alternarEstadoLogin(true);
    await consultarSituacao();
  }catch(err){avisoLogin(err.message||"Falha no login.");}
  finally{if(botao && fimBloqueioLogin<=Date.now())botao.disabled=false;}
});

// Reconstitui a interface quando a página é atualizada com sessão ainda válida.
(async function restaurarSessaoAluno(){
  try{
    const resp=await fetch('/solicitacoes/minha',{cache:'no-store',credentials:'same-origin'});
    if(resp.ok){
      geracaoSessaoAluno++;
      alternarEstadoLogin(true);
      aplicarSituacao(await resp.json());
    }
  }catch(_){/* A tela de login continua disponível se o servidor estiver indisponível. */}
})();
