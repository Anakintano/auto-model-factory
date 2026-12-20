# Troubleshooting local startup

## The dashboard opens, but data does not load

Open <http://localhost:8000/api/health> in a browser. A working API returns JSON with `"status": "ok"`. If this fails, check FastAPI before changing the frontend.

If the direct check works, open `/api/health` on the **same origin as the dashboard**. For Docker, that is [localhost:5173/api/health](http://localhost:5173/api/health). For local development, use the address Vite printed and append `/api/health`. Both checks should return JSON. If only the dashboard URL fails, check the proxy:

- Docker: [Nginx](../frontend/nginx.conf) forwards `/api/` to the Compose service `api` on container port `8000`.
- Local development: [Vite](../frontend/vite.config.js) forwards `/api` to `http://localhost:8000`. If you changed the backend port, update the proxy to match and restart Vite.

## A Docker service exits or a port is already taken

From the repository root, inspect the service status, published ports, and recent logs:

```sh
docker compose ps -a
docker compose logs --tail 50 api web
```

[Compose](../docker-compose.yml) publishes host port `5173` for the dashboard and `8000` for the API. If a port is busy, stop another copy of the app you started or change only the host side of the mapping (the first number). Use the new host port in your browser checks; leave the container-side ports unchanged.

## SQLite cannot open its database

For a local start, run FastAPI from the repository root. The [SQLite database path](../backend/app/database.py) is relative to the working directory: `data/automl.db`. For Docker, `data/`, `uploads/`, and `artifacts/` are mounted from the checkout. Check that the app can write to those directories rather than deleting existing files.
