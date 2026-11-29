const mysql = require("mysql2/promise");
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const connection = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT
});

// Fuso horário usado pelo MySQL em NOW(), CURDATE() e CURTIME().
// Define o horário de Brasília (-03:00) por padrão, mesmo que o servidor do banco
// esteja em UTC (comum em hospedagem). Pode ser alterado com DB_TIMEZONE no .env.
const fuso = process.env.DB_TIMEZONE || "-03:00";
if (/^[+-](0\d|1[0-4]):[0-5]\d$/.test(fuso)) {
    connection.pool.on("connection", (conn) => {
        conn.query(`SET time_zone = '${fuso}'`, (erro) => {
            if (erro) console.error("Não foi possível definir o fuso horário:", erro.message);
        });
    });
} else {
    console.error(`DB_TIMEZONE inválido ("${fuso}"). Use o formato -03:00.`);
}

module.exports = connection;
