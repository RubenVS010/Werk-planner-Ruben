from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "werk_planner_ruben.sqlite3"
HOST = "127.0.0.1"
PORT = 8000

STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "application/javascript; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
}

COLUMNS = [
    {"id": "todo", "title": "Te doen"},
    {"id": "in-progress", "title": "Bezig"},
    {"id": "review", "title": "Controle"},
    {"id": "done", "title": "Klaar"},
]

SAMPLE_TASKS = [
    {
        "title": "Sprintplanning voorbereiden",
        "description": "Bepaal de prioriteiten voor komende week en noteer blockers.",
        "priority": "high",
        "status": "todo",
    },
    {
        "title": "Dashboard feedback verwerken",
        "description": "UI-opmerkingen uit de demo oppakken en update delen.",
        "priority": "medium",
        "status": "in-progress",
    },
    {
        "title": "Urenregistratie Q2 afronden",
        "description": "Controleer of alle boekingen compleet zijn voor finance.",
        "priority": "low",
        "status": "done",
    },
]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class TaskStore:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        return connection

    def _init_db(self) -> None:
        with self.connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    priority TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    completed_at TEXT,
                    deleted_at TEXT
                );

                CREATE TABLE IF NOT EXISTS task_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id INTEGER NOT NULL,
                    event_type TEXT NOT NULL,
                    snapshot_json TEXT NOT NULL,
                    changed_at TEXT NOT NULL,
                    FOREIGN KEY (task_id) REFERENCES tasks (id)
                );
                """
            )

    def list_active_tasks(self) -> list[dict]:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT id, title, description, priority, status, created_at, updated_at, completed_at
                FROM tasks
                WHERE deleted_at IS NULL
                ORDER BY datetime(created_at) DESC, id DESC
                """
            ).fetchall()
        return [self._serialize_task(row) for row in rows]

    def list_archive_tasks(self) -> list[dict]:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT id, title, description, priority, status, created_at, updated_at, completed_at
                FROM tasks
                WHERE deleted_at IS NULL AND status = 'done'
                ORDER BY datetime(completed_at) DESC, id DESC
                """
            ).fetchall()
        return [self._serialize_task(row) for row in rows]

    def stats(self) -> dict:
        with self.connect() as connection:
            open_count = connection.execute(
                "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status != 'done'"
            ).fetchone()[0]
            done_count = connection.execute(
                "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status = 'done'"
            ).fetchone()[0]
            history_count = connection.execute(
                "SELECT COUNT(*) FROM task_history"
            ).fetchone()[0]

        return {
            "openCount": open_count,
            "doneCount": done_count,
            "historyCount": history_count,
            "databasePath": str(self.db_path),
        }

    def bootstrap(self) -> dict:
        return {
            "columns": COLUMNS,
            "tasks": self.list_active_tasks(),
            "archive": self.list_archive_tasks(),
            "stats": self.stats(),
        }

    def create_task(self, payload: dict) -> dict:
        timestamp = now_iso()
        completed_at = timestamp if payload["status"] == "done" else None

        with self.connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO tasks (
                    title, description, priority, status, created_at, updated_at, completed_at, deleted_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
                """,
                (
                    payload["title"],
                    payload.get("description", ""),
                    payload["priority"],
                    payload["status"],
                    timestamp,
                    timestamp,
                    completed_at,
                ),
            )
            task = self._fetch_task(connection, cursor.lastrowid)
            self._record_history(connection, task["id"], "created", task)
        return task

    def update_task(self, task_id: int, payload: dict) -> dict | None:
        with self.connect() as connection:
            current = self._fetch_task(connection, task_id)
            if current is None:
                return None

            completed_at = current["completedAt"]
            if payload["status"] == "done" and not completed_at:
                completed_at = now_iso()
            if payload["status"] != "done":
                completed_at = None

            connection.execute(
                """
                UPDATE tasks
                SET title = ?, description = ?, priority = ?, status = ?, updated_at = ?, completed_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """,
                (
                    payload["title"],
                    payload.get("description", ""),
                    payload["priority"],
                    payload["status"],
                    now_iso(),
                    completed_at,
                    task_id,
                ),
            )
            task = self._fetch_task(connection, task_id)
            self._record_history(connection, task_id, "updated", task)
        return task

    def delete_task(self, task_id: int) -> bool:
        with self.connect() as connection:
            task = self._fetch_task(connection, task_id)
            if task is None:
                return False

            timestamp = now_iso()
            connection.execute(
                "UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL",
                (timestamp, timestamp, task_id),
            )
            self._record_history(connection, task_id, "deleted", {**task, "deletedAt": timestamp})
        return True

    def seed_tasks(self) -> dict:
        created = [self.create_task(payload) for payload in SAMPLE_TASKS]
        return {"created": created, "stats": self.stats()}

    def _fetch_task(self, connection: sqlite3.Connection, task_id: int) -> dict | None:
        row = connection.execute(
            """
            SELECT id, title, description, priority, status, created_at, updated_at, completed_at
            FROM tasks
            WHERE id = ? AND deleted_at IS NULL
            """,
            (task_id,),
        ).fetchone()
        return None if row is None else self._serialize_task(row)

    def _record_history(
        self, connection: sqlite3.Connection, task_id: int, event_type: str, snapshot: dict
    ) -> None:
        connection.execute(
            """
            INSERT INTO task_history (task_id, event_type, snapshot_json, changed_at)
            VALUES (?, ?, ?, ?)
            """,
            (task_id, event_type, json.dumps(snapshot), now_iso()),
        )

    @staticmethod
    def _serialize_task(row: sqlite3.Row) -> dict:
        return {
            "id": row["id"],
            "title": row["title"],
            "description": row["description"],
            "priority": row["priority"],
            "status": row["status"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
            "completedAt": row["completed_at"],
        }


STORE = TaskStore(DB_PATH)


class RequestHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/bootstrap":
            self._send_json(STORE.bootstrap())
            return

        if path in STATIC_FILES:
            file_name, content_type = STATIC_FILES[path]
            self._send_file(BASE_DIR / file_name, content_type)
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Niet gevonden")

    def do_POST(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/tasks":
            payload = self._read_json()
            if payload is None:
                return
            error = self._validate_task_payload(payload)
            if error:
                self._send_json({"error": error}, status=HTTPStatus.BAD_REQUEST)
                return
            self._send_json(STORE.create_task(payload), status=HTTPStatus.CREATED)
            return

        if path == "/api/tasks/seed":
            self._send_json(STORE.seed_tasks(), status=HTTPStatus.CREATED)
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Niet gevonden")

    def do_PUT(self) -> None:
        path = urlparse(self.path).path
        if not path.startswith("/api/tasks/"):
            self.send_error(HTTPStatus.NOT_FOUND, "Niet gevonden")
            return

        task_id = self._parse_task_id(path)
        if task_id is None:
            self.send_error(HTTPStatus.BAD_REQUEST, "Ongeldig taak-id")
            return

        payload = self._read_json()
        if payload is None:
            return
        error = self._validate_task_payload(payload)
        if error:
            self._send_json({"error": error}, status=HTTPStatus.BAD_REQUEST)
            return

        task = STORE.update_task(task_id, payload)
        if task is None:
            self.send_error(HTTPStatus.NOT_FOUND, "Taak niet gevonden")
            return

        self._send_json(task)

    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        if not path.startswith("/api/tasks/"):
            self.send_error(HTTPStatus.NOT_FOUND, "Niet gevonden")
            return

        task_id = self._parse_task_id(path)
        if task_id is None:
            self.send_error(HTTPStatus.BAD_REQUEST, "Ongeldig taak-id")
            return

        if not STORE.delete_task(task_id):
            self.send_error(HTTPStatus.NOT_FOUND, "Taak niet gevonden")
            return

        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def log_message(self, format: str, *args) -> None:
        return

    def _read_json(self) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(length) if length > 0 else b"{}"
            return json.loads(raw_body.decode("utf-8"))
        except (ValueError, json.JSONDecodeError):
            self._send_json({"error": "Ongeldige JSON"}, status=HTTPStatus.BAD_REQUEST)
            return None

    def _send_json(self, payload: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
        encoded = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def _send_file(self, path: Path, content_type: str) -> None:
        if not path.exists():
            self.send_error(HTTPStatus.NOT_FOUND, "Bestand niet gevonden")
            return

        content = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    @staticmethod
    def _parse_task_id(path: str) -> int | None:
        try:
            return int(path.rsplit("/", 1)[-1])
        except ValueError:
            return None

    @staticmethod
    def _validate_task_payload(payload: dict) -> str | None:
        if not payload.get("title", "").strip():
            return "Titel is verplicht."
        if payload.get("priority") not in {"high", "medium", "low"}:
            return "Ongeldige prioriteit."
        if payload.get("status") not in {column["id"] for column in COLUMNS}:
            return "Ongeldige status."
        return None


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), RequestHandler)
    print(f"Werk Planner Ruben draait op http://{HOST}:{PORT}")
    print(f"SQLite database: {DB_PATH}")
    server.serve_forever()


if __name__ == "__main__":
    main()
