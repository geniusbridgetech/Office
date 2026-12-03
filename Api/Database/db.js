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

// One small pool per workspace database, created on first use and closed after 5 idle minutes,
// so many workspaces don't use up the database server's connection limit
const WS_CONNECTIONS = Number(process.env.DB_WORKSPACE_CONNECTIONS || 3);
const IDLE_MS = 5 * 60 * 1000;
const pools = new Map(); // db → { pool, used }
const poolFor = (db) => {
  if (!db || db === MAIN_DB) return pool;
  if (!/^[A-Za-z0-9_]+$/.test(db)) throw new Error("Bad workspace database name");
  let p = pools.get(db);
  if (!p) { p = { pool: mysql.createPool({ ...base, database: db, connectionLimit: WS_CONNECTIONS }) }; pools.set(db, p); }
  p.used = Date.now();
  return p.pool;
};
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [db, p] of pools) if (now - p.used > IDLE_MS) { pools.delete(db); p.pool.end(() => { }); }
}, 60 * 1000);
sweep.unref?.();

/**
 * The mysql library turns an object value into `key` = value pairs (so `WHERE id = ?` with {id: 1} would match
 * every row). Query values may only be plain values, dates, buffers, or flat lists of them (for IN (?)).
 */
const plain = (v) => v === null || v === undefined || ["string", "number", "boolean", "bigint"].includes(typeof v) || v instanceof Date || Buffer.isBuffer(v);
// NaN / Infinity (a missing or non-numeric id after parseInt) would become broken SQL: treat them as "no value"
const fix = (v) => (typeof v === "number" && !Number.isFinite(v) ? null : v);
const checkParams = (params) => {
  if (params === undefined || params === null) return params;
  const list = Array.isArray(params) ? params : [params];
  const out = list.map((v) => {
    if (plain(v)) return fix(v);
    if (Array.isArray(v) && v.every(plain)) return v.map(fix);
    const e = new Error("A value in the request has the wrong type");
    e.code = "BAD_PARAM";
    e.statusCode = 400;
    throw e;
  });
  return Array.isArray(params) ? out : out[0];
};

const run = (p, query, arrayParams) => new Promise((resolve, reject) => {
  try {
    const params = checkParams(arrayParams);
    p.query(query, params, (err, data) => {
      if (err) {
        // Keep logs small: a huge value in a request must not end up megabytes deep in the server log
        if (err.sql) err.sql = String(err.sql).slice(0, 300);
        if (err.sqlMessage) err.sqlMessage = String(err.sqlMessage).slice(0, 300);
        if (err.message) err.message = String(err.message).slice(0, 400);
        // "Column / index already exists" is expected: on start-up each module adds its newer columns and
        // ignores this answer when they are already there. Not an error, so it stays out of the log.
        const alreadyThere = err.code === "ER_DUP_FIELDNAME" || err.code === "ER_DUP_KEYNAME";
        if (!alreadyThere) console.error("DB query error:", err.code, err.sqlMessage || err.message);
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
