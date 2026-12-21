// Thin wrapper over the Postgres pool. Always pass values through `params`.
import { pool } from "./pool.js";

export async function query(sql, params = []) {
    const res = await pool.query(sql, params);
    return res.rows;
}
