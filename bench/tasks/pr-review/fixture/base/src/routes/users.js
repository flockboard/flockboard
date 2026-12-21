import { query } from "../db.js";

const PAGE_SIZE = 50;

function toPublic(row) {
    return { id: row.id, userName: row.name, email: row.email, createdAt: row.created_at };
}

// GET /users?page=N  (1-based)
export async function list(req, res) {
    const page = Math.max(1, Number(req.query.page) || 1);
    const rows = await query(
        "SELECT id, name, email, created_at FROM users ORDER BY id LIMIT $1 OFFSET $2",
        [PAGE_SIZE, (page - 1) * PAGE_SIZE],
    );
    res.json({ page, users: rows.map(toPublic) });
}

// GET /users/:id
export async function get(req, res) {
    const [row] = await query("SELECT id, name, email, created_at FROM users WHERE id = $1", [req.params.id]);
    if (!row) return res.status(404).json({ error: "not found" });
    res.json(toPublic(row));
}
