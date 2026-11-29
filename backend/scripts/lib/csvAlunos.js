/* =========================================
   SISTEMA G.E.A
   FUNÇÕES DE LEITURA DA PLANILHA DE ALUNOS (CSV)
   Sem dependências externas.
   ========================================= */

const crypto = require("crypto");

// Remove acentos e deixa minúsculo: usado para comparar nomes de turma ("1º A" == "1º a").
function semAcento(texto) {
    return String(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// Lê os bytes do arquivo como UTF-8. Se não for UTF-8, avisa em vez de gravar nomes com acento quebrado.
function decodificar(buffer) {
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^\uFEFF/, "");
    } catch {
        throw new Error(
            "O arquivo não está em UTF-8 e os acentos seriam gravados errado.\n" +
            'No Excel: Arquivo > Salvar como > "CSV UTF-8 (delimitado por vírgulas)".'
        );
    }
}

// Quebra o texto em linhas e colunas. Aceita ; , ou TAB como separador e campos entre aspas.
function parseCsv(texto) {
    const primeira = texto.split(/\r?\n/, 1)[0] || "";
    const contagem = { ";": 0, ",": 0, "\t": 0 };
    for (const c of primeira) if (c in contagem) contagem[c]++;
    const sep = Object.keys(contagem).sort((a, b) => contagem[b] - contagem[a])[0];

    const linhas = [];
    let campo = "", linha = [], aspas = false, numeroLinha = 1, inicioLinha = 1;
    const fecharCampo = () => { linha.push(campo); campo = ""; };
    const fecharLinha = () => {
        fecharCampo();
        if (linha.some(c => c.trim() !== "")) linhas.push({ n: inicioLinha, campos: linha });
        linha = []; inicioLinha = numeroLinha;
    };

    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (aspas) {
            if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
            else if (c === '"') aspas = false;
            else { if (c === "\n") numeroLinha++; campo += c; }
        } else if (c === '"') aspas = true;
        else if (c === sep) fecharCampo();
        else if (c === "\r") { /* ignora */ }
        else if (c === "\n") { numeroLinha++; fecharLinha(); }
        else campo += c;
    }
    fecharLinha();
    return linhas;
}

// Gera senha aleatória de 8 caracteres, sem letras/números que se confundem (0 O 1 l I).
function gerarSenha() {
    const alfabeto = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 8; i++) s += alfabeto[crypto.randomInt(alfabeto.length)];
    return s;
}

// Valida a planilha inteira. Cabeçalho obrigatório: ra;nome   Opcionais: turma;senha
function lerAlunos(texto) {
    const linhas = parseCsv(texto);
    const erros = [];
    if (!linhas.length) return { alunos: [], erros: ["O arquivo está vazio."] };

    const cab = linhas[0].campos.map(c => semAcento(c));
    const col = { ra: cab.indexOf("ra"), nome: cab.indexOf("nome"), turma: cab.indexOf("turma"), senha: cab.indexOf("senha") };
    if (col.ra < 0 || col.nome < 0) {
        return { alunos: [], erros: ['A primeira linha deve ter os títulos das colunas, com pelo menos "ra" e "nome" (opcionais: "turma" e "senha").'] };
    }

    const alunos = [];
    const vistos = new Map();
    for (const { n, campos } of linhas.slice(1)) {
        const pega = (i) => (i >= 0 && campos[i] !== undefined ? campos[i].trim() : "");
        const ra = pega(col.ra), nome = pega(col.nome).replace(/\s+/g, " "), turma = pega(col.turma).replace(/\s+/g, " "), senha = pega(col.senha);
        const problemas = [];

        if (!/^[0-9]{4,20}$/.test(ra)) problemas.push("RA deve ter de 4 a 20 números (sem pontos, traços ou letras)");
        if (nome.length < 2 || nome.length > 100) problemas.push("nome deve ter de 2 a 100 caracteres");
        if (turma.length > 100) problemas.push("nome da turma passa de 100 caracteres");
        if (senha && (senha.length < 8 || senha.length > 72)) problemas.push("senha deve ter de 8 a 72 caracteres (ou deixe em branco para gerar)");
        if (/^[0-9]{4,20}$/.test(ra)) {
            if (vistos.has(ra)) problemas.push(`RA repetido (já aparece na linha ${vistos.get(ra)})`);
            else vistos.set(ra, n);
        }

        if (problemas.length) erros.push(`Linha ${n}: ${problemas.join("; ")}.`);
        else alunos.push({ linha: n, ra, nome, turma, senha });
    }
    if (!alunos.length && !erros.length) erros.push("Nenhum aluno encontrado depois da primeira linha.");
    return { alunos, erros };
}

module.exports = { decodificar, parseCsv, lerAlunos, gerarSenha, semAcento };
