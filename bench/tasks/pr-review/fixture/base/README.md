# people-api

Internal user directory API (Express + Postgres). Public clients: the web app,
the mobile app (pinned to the v1 response shape), and the billing service.

Response shape for a user (stable, consumed by mobile v1 clients):
`{ id, userName, email, createdAt }`. Pagination: `GET /users?page=N`.
