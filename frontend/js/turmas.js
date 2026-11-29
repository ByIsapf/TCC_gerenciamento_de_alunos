const $ = id => document.getElementById(id);
async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw Error(data.mensagem || 'Erro na solicitação');
  return data;
}
let turmas = [];
async function carregar() {
  try {
    turmas = await api('/api/turmas');
    const select = $('selectTurma');
    select.replaceChildren(new Option('Selecione uma turma', ''));
    for (const t of turmas) select.add(new Option(`${t.nome} (${t.total_alunos} alunos)`, t.id));
  } catch (e) { $('mensagemTurmas').textContent = e.message; }
}
async function mostrarAlunos() {
  const id = $('selectTurma').value, lista = $('listaAlunos');
  lista.replaceChildren(); $('historicoAluno').hidden = true;
  $('mensagemTurmas').textContent = '';
  $('btnRenomearTurma').hidden = $('btnExcluirTurma').hidden = !id;   // só com turma selecionada
  if (!id) { $('tituloTurma').textContent = 'Selecione uma turma'; $('contadorAlunos').textContent = '0 alunos'; lista.textContent = 'Escolha uma turma para consultar.'; return; }
  const turma = turmas.find(t => String(t.id) === id);
  $('tituloTurma').textContent = turma?.nome || 'Turma';
  try {
    const alunos = await api(`/api/turmas/${id}/alunos`);
    $('contadorAlunos').textContent = `${alunos.length} alunos`;
    if (!alunos.length) { lista.textContent = 'Nenhum aluno vinculado.'; return; }
    for (const a of alunos) {
      const linha = document.createElement('div'); linha.className = 'aluno-linha';
      const nome = document.createElement('span'); nome.className = 'aluno-nome'; nome.textContent = a.nome; const ra = document.createElement('small'); ra.className = 'aluno-ra'; ra.textContent = `RA ${a.ra}`; const identificacao = document.createElement('div'); identificacao.className = 'aluno-identificacao'; identificacao.append(nome, ra);
      const status = document.createElement('span'); status.className = 'aluno-situacao';
      status.textContent = ({sem_registro:'Sem registro hoje',falta:'Falta confirmada',presente:'Presente',atrasado:'Atrasado'})[a.situacao] || a.situacao;
      const historico = document.createElement('button'); historico.type = 'button'; historico.className = 'botao-historico'; historico.textContent = 'Ver histórico';
      historico.addEventListener('click', () => mostrarHistorico(a));
      const mover = document.createElement('button'); mover.type = 'button'; mover.className = 'botao-historico botao-mover'; mover.textContent = 'Mudar de turma'; mover.addEventListener('click', () => abrirMover(a));
      const acoes = document.createElement('div'); acoes.className = 'aluno-acoes'; acoes.append(historico, mover); linha.append(identificacao, status, acoes);
      if (a.situacao === 'sem_registro') {
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'botao-falta'; btn.textContent = 'Registrar falta';
        btn.addEventListener('click', async () => {
          if (!confirm(`Confirmar falta de ${a.nome} na data de hoje?`)) return;
          const justificativa = prompt('Justificativa (opcional, até 500 caracteres):', '');
          if (justificativa === null) return;
          btn.disabled = true;
          try {
            const r = await api(`/api/turmas/alunos/${a.id}/falta`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({justificativa})});
            $('mensagemTurmas').textContent = r.mensagem; await mostrarAlunos();
          } catch(e) { $('mensagemTurmas').textContent = e.message; btn.disabled = false; }
        }); acoes.append(btn);
      }
      if (a.situacao === 'falta') {
        const desfazer = document.createElement('button'); desfazer.type = 'button'; desfazer.className = 'botao-desfazer'; desfazer.textContent = 'Desfazer falta';
        desfazer.addEventListener('click', async () => {
          if (!confirm(`Desfazer a falta de hoje de ${a.nome}?`)) return;
          desfazer.disabled = true;
          try { await api(`/api/turmas/alunos/${a.id}/falta`,{method:'DELETE'}); await mostrarAlunos(); $('mensagemTurmas').textContent = 'Falta desfeita.'; }
          catch(e) { $('mensagemTurmas').textContent = e.message; desfazer.disabled = false; }
        }); acoes.append(desfazer);
      }
      lista.append(linha);
    }
  } catch(e) { $('mensagemTurmas').textContent = e.message; }
}
async function mostrarHistorico(aluno) {
  const painel = $('historicoAluno'), lista = $('listaHistorico'); painel.hidden = false;
  $('tituloHistorico').textContent = `Histórico de ${aluno.nome} — RA ${aluno.ra}`;
  $('resumoHistorico').textContent = 'Carregando...'; lista.replaceChildren();
  try {
    const d = await api(`/api/turmas/alunos/${aluno.id}/historico`);
    $('resumoHistorico').textContent = `Presenças: ${d.presentes} | Atrasos: ${d.atrasados} | Faltas confirmadas: ${d.faltas}` + (d.limitado ? ' (últimos 500 registros)' : '');
    if (!d.registros.length) { lista.textContent = 'Nenhum registro de frequência encontrado.'; return; }
    for (const r of d.registros) {
      const item = document.createElement('p'); item.className = 'historico-registro';
      const [y,m,day] = String(r.data).slice(0,10).split('-');
      item.textContent = `${day}/${m}/${y} — ${r.horario} — ${r.status === 'falta' ? 'Falta confirmada' : r.status}${r.justificativa ? ' — Justificativa: ' + r.justificativa : ''}`;
      lista.append(item);
    }
  } catch(e) { $('resumoHistorico').textContent = e.message; }
}
$('selectTurma').addEventListener('change', mostrarAlunos);
carregar();

/* ==========================================================
   JANELAS "NOVO ALUNO" E "NOVA TURMA"
   Reaproveitam api(), carregar() e mostrarAlunos() acima.
   ========================================================== */
const dlgAluno = $('dlgAluno'), dlgTurma = $('dlgTurma');
const postJson = (url, corpo) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });

function preencherTurmas(select, selecionada) {
  select.replaceChildren(new Option('Selecione a turma', ''));
  for (const t of turmas) select.add(new Option(t.nome, t.id));
  select.value = selecionada || '';
}

// --- Novo aluno: a turma escolhida aqui é a turma em que o aluno entra ---
$('btnNovoAluno').addEventListener('click', () => {
  if (!turmas.length) { $('mensagemTurmas').textContent = 'Crie uma turma antes de cadastrar alunos.'; return; }
  $('formNovoAluno').reset(); $('msgNovoAluno').textContent = '';
  preencherTurmas($('novoAlunoTurma'), $('selectTurma').value); // já vem na turma que está aberta
  dlgAluno.showModal(); $('novoAlunoNome').focus();
});
$('cancelarNovoAluno').addEventListener('click', () => dlgAluno.close());
$('formNovoAluno').addEventListener('submit', async e => {
  e.preventDefault();
  const botao = $('salvarNovoAluno'), msg = $('msgNovoAluno'), turmaId = $('novoAlunoTurma').value;
  if (!turmaId) { msg.textContent = 'Selecione a turma.'; return; }
  botao.disabled = true; msg.textContent = 'Cadastrando...';
  try {
    const d = await postJson('/api/alunos-admin', {
      nome: $('novoAlunoNome').value.trim(), ra: $('novoAlunoRa').value.trim(),
      senha: $('novoAlunoSenha').value, turma_id: turmaId
    });
    dlgAluno.close();
    await carregar();                      // atualiza as contagens do seletor
    $('selectTurma').value = turmaId;      // abre a turma escolhida
    await mostrarAlunos();                 // o aluno novo já aparece nela
    $('mensagemTurmas').textContent = d.mensagem;
  } catch (err) { msg.textContent = err.message; }
  finally { botao.disabled = false; }
});

// --- Nova turma / Renomear turma (mesma janela) ---
let turmaEmEdicao = null;   // null = criando uma turma nova; senão, o id da turma que está sendo renomeada
function abrirDialogTurma(id) {
  turmaEmEdicao = id || null;
  $('formNovaTurma').reset(); $('msgNovaTurma').textContent = '';
  $('tituloDlgTurma').textContent = id ? 'Renomear turma' : 'Nova turma';
  $('salvarNovaTurma').textContent = id ? 'Salvar nome' : 'Criar turma';
  if (id) $('novaTurmaNome').value = turmas.find(t => String(t.id) === String(id))?.nome || '';
  dlgTurma.showModal(); $('novaTurmaNome').focus();
}
$('btnNovaTurma').addEventListener('click', () => abrirDialogTurma(null));
$('btnRenomearTurma').addEventListener('click', () => abrirDialogTurma($('selectTurma').value));
$('cancelarNovaTurma').addEventListener('click', () => dlgTurma.close());
$('formNovaTurma').addEventListener('submit', async e => {
  e.preventDefault();
  const botao = $('salvarNovaTurma'), msg = $('msgNovaTurma'), nome = $('novaTurmaNome').value.trim();
  const editando = turmaEmEdicao;
  botao.disabled = true; msg.textContent = editando ? 'Salvando...' : 'Criando...';
  try {
    if (editando) {
      await api(`/api/turmas/${editando}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome }) });
      dlgTurma.close();
      await carregar();
      $('selectTurma').value = editando;   // continua na mesma turma, já com o nome novo
      await mostrarAlunos();
      $('mensagemTurmas').textContent = 'Turma renomeada.';
    } else {
      await postJson('/api/turmas', { nome });
      dlgTurma.close();
      await carregar();
      const criada = turmas.find(t => t.nome.toLowerCase() === nome.toLowerCase());
      if (criada) { $('selectTurma').value = criada.id; await mostrarAlunos(); }
      $('mensagemTurmas').textContent = 'Turma criada.';
    }
  } catch (err) { msg.textContent = err.message; }
  finally { botao.disabled = false; }
});

// --- Excluir turma (só se estiver vazia; o servidor confere) ---
$('btnExcluirTurma').addEventListener('click', async () => {
  const id = $('selectTurma').value;
  if (!id) return;
  const turma = turmas.find(t => String(t.id) === id);
  if (!confirm(`Excluir a turma "${turma?.nome}"? Só é possível se ela estiver vazia.`)) return;
  try {
    await api(`/api/turmas/${id}`, { method: 'DELETE' });
    await carregar();
    $('selectTurma').value = '';
    await mostrarAlunos();
    $('mensagemTurmas').textContent = 'Turma excluída.';
  } catch (err) { $('mensagemTurmas').textContent = err.message; }
});

// --- Mudar um aluno de turma (ou deixá-lo sem turma) ---
const dlgMover = $('dlgMover');
let alunoEmMovimento = null;
function abrirMover(aluno) {
  alunoEmMovimento = aluno;
  $('nomeAlunoMover').textContent = `${aluno.nome} — RA ${aluno.ra}`;
  const sel = $('moverTurma');
  sel.replaceChildren(new Option('Sem turma', ''));
  for (const t of turmas) sel.add(new Option(t.nome, t.id));
  sel.value = $('selectTurma').value;      // começa na turma atual
  $('msgMover').textContent = '';
  dlgMover.showModal();
}
$('cancelarMover').addEventListener('click', () => dlgMover.close());
$('formMover').addEventListener('submit', async e => {
  e.preventDefault();
  const botao = $('salvarMover'), msg = $('msgMover');
  const destino = $('moverTurma').value, atual = $('selectTurma').value;
  if (destino === atual) { msg.textContent = 'O aluno já está nesta turma.'; return; }
  botao.disabled = true; msg.textContent = 'Salvando...';
  try {
    await api(`/api/turmas/alunos/${alunoEmMovimento.id}/turma`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turma_id: destino || null })
    });
    dlgMover.close();
    await carregar();
    $('selectTurma').value = atual;       // fica na turma que estava aberta (o aluno sai da lista)
    await mostrarAlunos();
    const nomeDestino = turmas.find(t => String(t.id) === destino)?.nome;
    $('mensagemTurmas').textContent = destino
      ? `${alunoEmMovimento.nome} agora está na turma ${nomeDestino}.`
      : `${alunoEmMovimento.nome} ficou sem turma.`;
  } catch (err) { msg.textContent = err.message; }
  finally { botao.disabled = false; }
});
