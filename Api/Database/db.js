const mysql = require("mysql");
const config = require("./constant.json");
const pool = mysql.createPool({
  host: config.DB_HOST,
  user: config.DB_USER,
  password: config.DB_PASS,
  port: config.DB_PORT,
  database: config.DB_DATABASE,
  charset: "utf8mb4",
  connectionLimit: 100,
  queueLimit: 0,
  waitForConnections: true,
});
// Startup connectivity check (connection is returned to the pool right away)
pool.getConnection((err, connection) => {
  if (err) {
    console.log("error connecting to db", err.stack);
    process.exit(1);
  }
  connection.release();
  console.log("Connected to db...");
});

const excuteQuery = (query, arrayParams) => {
  return new Promise((resolve, reject) => {
    try {
      pool.query(query, arrayParams, (err, data) => {
        if (err) {
          console.error("DB query error:", err.code, err.sqlMessage || err.message);
          return reject(err);
        }
        resolve(data);
      });
    } catch (err) {
      reject(err);
    }
  });
};

// `executeQuery` is the correctly spelled alias; `excuteQuery` kept for existing code
module.exports = { excuteQuery, executeQuery: excuteQuery, pool };
