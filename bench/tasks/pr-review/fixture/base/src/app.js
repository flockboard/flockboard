import express from "express";
import { requireAuth } from "./auth.js";
import * as users from "./routes/users.js";

export function createApp() {
    const app = express();
    app.use(express.json());

    app.get("/users", requireAuth, users.list);
    app.get("/users/:id", requireAuth, users.get);

    return app;
}
