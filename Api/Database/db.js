const mysql = require("mysql");
const config = require("./constant.json");
const tenant = require("./tenant");

// Environment variables override constant.json (used for the isolated test database)
const base = {
  host: process.env.DB_HOST || config.DB_HOST,
  user: process.env.DB_USER || config.DB_USER,
  password: process.env.DB_PASS !== undefined ? process.env.DB_PASS : config.DB_PASS,
  port: process.env.DB_PORT || config.DB_PORT,
  charset: "utf8mb4",
  queueLimit: 0,
  waitForConnections: true,
};
const MAIN_DB = process.env.DB_DATABASE || config.DB_DATABASE;
tenant.setMainDb(MAIN_DB);

const pool = mysql.createPool({ ...base, database: MAIN_DB, connectionLimit: 100 });
// Startup connectivity check (connection is returned to the pool right away)
pool.getConnection((err, connection) => {
  if (err) {
    console.log("error connecting to db", err.stack);
    process.exit(1);
  }
  connection.release();
  console.log("Connected to db...");
});

// One small pool per workspace database (created on first use)
const pools = new Map([[MAIN_DB, pool]]);
const poolFor = (db) => {
  if (!db || db === MAIN_DB) return pool;
  if (!/^[A-Za-z0-9_]+$/.test(db)) throw new Error("Bad workspace database name");
  let p = pools.get(db);
  if (!p) { p = mysql.createPool({ ...base, database: db, connectionLimit: 10 }); pools.set(db, p); }
  return p;
};

const run = (p, query, arrayParams) => new Promise((resolve, reject) => {
  try {
    p.query(query, arrayParams, (err, data) => {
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

/** Runs a query in the current workspace's database. */
const excuteQuery = (query, arrayParams) => run(poolFor(tenant.current().db), query, arrayParams);
/** Runs a query in the main (GBT + workspace directory) database, whatever the current workspace is. */
const mainQuery = (query, arrayParams) => run(pool, query, arrayParams);
/** No database selected (CREATE DATABASE …). */
let adminPool = null;
const serverQuery = (query, arrayParams) => { adminPool = adminPool || mysql.createPool({ ...base, connectionLimit: 2 }); return run(adminPool, query, arrayParams); };

// `executeQuery` is the correctly spelled alias; `excuteQuery` kept for existing code
module.exports = { excuteQuery, executeQuery: excuteQuery, mainQuery, serverQuery, pool, MAIN_DB };
