// Limitador de tentativas de login (guardado em memória; zera quando o servidor reinicia).
//
// Conta apenas FALHAS, em janelas de 15 minutos, com dois contadores:
//   1) por IP + conta (RA ou e-mail): MAX_POR_CONTA falhas bloqueiam aquela conta naquele IP.
//   2) por IP (teto geral):           MAX_POR_IP falhas bloqueiam todo o IP.
//
// Por que dois? Na rede da escola todos os alunos saem pelo MESMO IP. Se o limite fosse
// só por IP, poucos erros de digitação bloqueariam a escola inteira. Assim, quem erra a
// senha só bloqueia a si mesmo; o teto por IP continua barrando um robô testando muitos RAs.
//
// Uso: limitarLogin("aluno", "ra")  |  limitarLogin("admin", "email")
// (o 2º argumento é o nome do campo do corpo da requisição que identifica a conta)
// Em hospedagem com vários servidores, trocar o Map por um armazenamento compartilhado.
const JANELA = 15 * 60 * 1000;
const MAX_POR_CONTA = Number(process.env.LOGIN_MAX_CONTA) || 8;
const MAX_POR_IP = Number(process.env.LOGIN_MAX_IP) || 200;
const LIMITE_ENTRADAS = 50000; // evita crescimento ilimitado da memória

const falhas = new Map(); // chave -> { total, expira }

function ativo(chave, agora) {
  const d = falhas.get(chave);
  if (!d) return null;
  if (d.expira <= agora) { falhas.delete(chave); return null; }
  return d;
}

function somar(chave) {
  const agora = Date.now();
  const d = ativo(chave, agora);
  if (d) d.total++;
  else if (falhas.size < LIMITE_ENTRADAS) falhas.set(chave, { total: 1, expira: agora + JANELA });
}

function limitarLogin(tipo, campo) {
  return (req, res, next) => {
    const agora = Date.now();
    const bruto = campo ? req.body?.[campo] : "";
    const id = typeof bruto === "string" ? bruto.trim().toLowerCase().slice(0, 190) : "";
    const chaveIp = `${tipo}:ip:${req.ip}`;
    const chaveConta = `${tipo}:conta:${req.ip}:${id}`;

    const porIp = ativo(chaveIp, agora);
    const porConta = ativo(chaveConta, agora);
    const bloqueios = [];
    if (porIp && porIp.total >= MAX_POR_IP) bloqueios.push(porIp.expira);
    if (porConta && porConta.total >= MAX_POR_CONTA) bloqueios.push(porConta.expira);

    if (bloqueios.length) {
      const segundos = Math.ceil((Math.max(...bloqueios) - agora) / 1000);
      res.setHeader("Retry-After", String(segundos));
      return res.status(429).json({
        mensagem: `Muitas tentativas. Aguarde ${Math.ceil(segundos / 60)} minuto(s) antes de tentar novamente.`
      });
    }

    res.locals.registrarFalhaLogin = () => { somar(chaveIp); somar(chaveConta); };
    res.locals.limparFalhasLogin = () => { falhas.delete(chaveConta); };
    next();
  };
}

setInterval(() => {
  const agora = Date.now();
  for (const [k, v] of falhas) if (v.expira <= agora) falhas.delete(k);
}, JANELA).unref();

module.exports = limitarLogin;
