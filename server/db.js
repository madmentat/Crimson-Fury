'use strict';
/* Crimson Fury online — доступ к MySQL (MariaDB на 192.168.88.202). */
const mysql = require('mysql2/promise');
const cfg = require('./config.json');

const pool = mysql.createPool(cfg.db);

async function q(sql, params) {
  const [rows] = await pool.query(sql, params);
  return rows;
}
async function one(sql, params) {
  const rows = await q(sql, params);
  return rows.length ? rows[0] : null;
}
async function exec(sql, params) {
  const [res] = await pool.query(sql, params);
  return res;
}

async function ping() {
  const row = await one('SELECT 1 AS ok');
  return !!(row && row.ok);
}

module.exports = { pool, q, one, exec, ping };