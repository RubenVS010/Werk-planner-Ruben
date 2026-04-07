const LEGACY_STORAGE_KEY = "werk-planner-ruben-board";
const SQLITE_STORAGE_KEY = "werk-planner-ruben-sqlite-db";
const SQLITE_FILE_NAME = "werk-planner-ruben.sqlite";

const columns = [
  { id: "todo", title: "Te doen" },
  { id: "in-progress", title: "Bezig" },
  { id: "review", title: "Controle" },
  { id: "done", title: "Klaar" },
];

const sampleTasks = [
  {
    id: crypto.randomUUID(),
    title: "Sprintplanning voorbereiden",
    description: "Bepaal de prioriteiten voor komende week en noteer blockers.",
    priority: "high",
    status: "todo",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: null,
  },
  {
    id: crypto.randomUUID(),
    title: "Dashboard feedback verwerken",
    description: "UI-opmerkingen uit de demo oppakken en update delen.",
    priority: "medium",
    status: "in-progress",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: null,
  },
  {
    id: crypto.randomUUID(),
    title: "Urenregistratie Q2 afronden",
    description: "Controleer of alle boekingen compleet zijn voor finance.",
    priority: "low",
    status: "done",
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  },
];

let SQL;
let db;
let tasks = [];
let draggedTaskId = null;

const board = document.getElementById("board");
const archiveList = document.getElementById("archive-list");
const openCount = document.getElementById("open-count");
const doneCount = document.getElementById("done-count");
const historyCount = document.getElementById("history-count");
const dbStatus = document.getElementById("db-status");
const searchInput = document.getElementById("search-input");
const priorityFilter = document.getElementById("priority-filter");
const newTaskButton = document.getElementById("new-task-button");
const seedButton = document.getElementById("seed-button");
const downloadBackupButton = document.getElementById("download-backup-button");
const importBackupButton = document.getElementById("import-backup-button");
const importBackupInput = document.getElementById("import-backup-input");
const dialog = document.getElementById("task-dialog");
const taskForm = document.getElementById("task-form");
const dialogTitle = document.getElementById("dialog-title");
const taskIdInput = document.getElementById("task-id");
const taskTitleInput = document.getElementById("task-title");
const taskDescriptionInput = document.getElementById("task-description");
const taskPriorityInput = document.getElementById("task-priority");
const taskStatusInput = document.getElementById("task-status");
const deleteTaskButton = document.getElementById("delete-task");
const closeDialogButton = document.getElementById("close-dialog");
const cancelTaskButton = document.getElementById("cancel-task");
const taskCardTemplate = document.getElementById("task-card-template");

bootstrap().catch((error) => {
  dbStatus.textContent = `SQLite kon niet starten: ${error.message}`;
});

async function bootstrap() {
  SQL = await initSqlJs({
    locateFile: (file) =>
      `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`,
  });

  db = loadDatabase();
  ensureSchema();
  migrateLegacyTasks();
  hydrateStatusOptions();
  bindEvents();
  tasks = fetchActiveTasks();
  updateDbStatus();
  render();
}

function hydrateStatusOptions() {
  taskStatusInput.innerHTML = columns
    .map((column) => `<option value="${column.id}">${column.title}</option>`)
    .join("");
}

function bindEvents() {
  newTaskButton.addEventListener("click", () => openTaskDialog());
  seedButton.addEventListener("click", handleSeedTasks);
  downloadBackupButton.addEventListener("click", downloadBackup);
  importBackupButton.addEventListener("click", () => importBackupInput.click());
  importBackupInput.addEventListener("change", handleImportBackup);
  searchInput.addEventListener("input", render);
  priorityFilter.addEventListener("change", render);
  taskForm.addEventListener("submit", handleTaskSubmit);
  closeDialogButton.addEventListener("click", closeDialog);
  cancelTaskButton.addEventListener("click", closeDialog);
  deleteTaskButton.addEventListener("click", handleTaskDelete);
}

function loadDatabase() {
  const stored = localStorage.getItem(SQLITE_STORAGE_KEY);
  if (!stored) {
    return new SQL.Database();
  }

  try {
    return new SQL.Database(base64ToUint8Array(stored));
  } catch {
    return new SQL.Database();
  }
}

function ensureSchema() {
  db.run(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT,
      deleted_at TEXT
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS task_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      changed_at TEXT NOT NULL
    );
  `);

  persistDatabase();
}

function migrateLegacyTasks() {
  const stored = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!stored) {
    return;
  }

  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      return;
    }

    parsed.forEach((task) => {
      saveTask(
        {
          id: task.id || crypto.randomUUID(),
          title: task.title || "Zonder titel",
          description: task.description || "",
          priority: task.priority || "medium",
          status: task.status || "todo",
          createdAt: task.createdAt || new Date().toISOString(),
          updatedAt: task.updatedAt || task.createdAt || new Date().toISOString(),
          completedAt: task.completedAt || null,
        },
        "migrated"
      );
    });

    localStorage.removeItem(LEGACY_STORAGE_KEY);
    persistDatabase();
  } catch {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  }
}

function fetchActiveTasks() {
  const result = db.exec(`
    SELECT id, title, description, priority, status, created_at, updated_at, completed_at
    FROM tasks
    WHERE deleted_at IS NULL
    ORDER BY datetime(created_at) DESC;
  `);

  return mapRows(result).map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  }));
}

function fetchHistoryCount() {
  const result = db.exec("SELECT COUNT(*) AS total FROM task_history;");
  return result[0]?.values?.[0]?.[0] || 0;
}

function persistDatabase() {
  const bytes = db.export();
  localStorage.setItem(SQLITE_STORAGE_KEY, uint8ArrayToBase64(bytes));
  updateDbStatus();
}

function updateDbStatus() {
  if (!dbStatus || !db) {
    return;
  }

  const sizeKb = Math.max(1, Math.round(db.export().length / 1024));
  dbStatus.textContent = `Taken en historische wijzigingen staan in SQLite. Huidige backupgrootte: ${sizeKb} KB.`;
}

function render() {
  tasks = fetchActiveTasks();
  renderBoard();
  renderArchive();
  renderStats();
}

function renderBoard() {
  const filteredTasks = getFilteredTasks();

  board.innerHTML = "";

  columns.forEach((column) => {
    const columnElement = document.createElement("section");
    columnElement.className = "column";
    columnElement.dataset.columnId = column.id;
    columnElement.innerHTML = `
      <div class="column-header">
        <h2>${column.title}</h2>
        <span class="column-count">${
          filteredTasks.filter((task) => task.status === column.id).length
        }</span>
      </div>
      <div class="task-list"></div>
    `;

    const taskList = columnElement.querySelector(".task-list");
    const columnTasks = filteredTasks.filter((task) => task.status === column.id);

    if (columnTasks.length === 0) {
      const emptyState = document.createElement("div");
      emptyState.className = "empty-state";
      emptyState.textContent = "Geen taken in deze kolom.";
      taskList.appendChild(emptyState);
    } else {
      columnTasks.forEach((task) => taskList.appendChild(createTaskCard(task)));
    }

    bindDropZone(columnElement, column.id);
    board.appendChild(columnElement);
  });
}

function renderArchive() {
  const archivedTasks = [...tasks]
    .filter((task) => task.status === "done")
    .sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0));

  archiveList.innerHTML = "";

  if (archivedTasks.length === 0) {
    archiveList.innerHTML =
      '<div class="empty-state">Nog geen afgeronde taken in het archief.</div>';
    return;
  }

  archivedTasks.forEach((task) => {
    const item = document.createElement("article");
    item.className = "archive-item";
    item.innerHTML = `
      <div class="archive-item-header">
        <div>
          <h3>${escapeHtml(task.title)}</h3>
          <p>${escapeHtml(task.description || "Geen beschrijving.")}</p>
        </div>
        <button class="secondary-button" type="button">Opnieuw openen</button>
      </div>
      <div class="task-meta">
        Afgerond op ${formatDate(task.completedAt)} | Aangemaakt op ${formatDate(
      task.createdAt
    )}
      </div>
    `;

    item.querySelector("button").addEventListener("click", () => {
      updateTask(task.id, {
        status: "todo",
        completedAt: null,
      }, "reopened");
    });

    archiveList.appendChild(item);
  });
}

function renderStats() {
  openCount.textContent = tasks.filter((task) => task.status !== "done").length;
  doneCount.textContent = tasks.filter((task) => task.status === "done").length;
  historyCount.textContent = fetchHistoryCount();
}

function getFilteredTasks() {
  const query = searchInput.value.trim().toLowerCase();
  const priority = priorityFilter.value;

  return [...tasks]
    .filter((task) => {
      const matchesQuery =
        query.length === 0 ||
        task.title.toLowerCase().includes(query) ||
        task.description.toLowerCase().includes(query);
      const matchesPriority = priority === "all" || task.priority === priority;
      return matchesQuery && matchesPriority;
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function createTaskCard(task) {
  const taskElement = taskCardTemplate.content.firstElementChild.cloneNode(true);
  taskElement.dataset.taskId = task.id;

  taskElement.querySelector(".priority-pill").textContent = getPriorityLabel(task.priority);
  taskElement.querySelector(".priority-pill").classList.add(`priority-${task.priority}`);
  taskElement.querySelector(".task-title").textContent = task.title;
  taskElement.querySelector(".task-description").textContent =
    task.description || "Geen beschrijving.";
  taskElement.querySelector(".task-meta").textContent = `Aangemaakt op ${formatDate(
    task.createdAt
  )}`;
  taskElement.querySelector(".ghost-button").addEventListener("click", () => {
    openTaskDialog(task);
  });

  taskElement.addEventListener("dragstart", () => {
    draggedTaskId = task.id;
    taskElement.classList.add("dragging");
  });

  taskElement.addEventListener("dragend", () => {
    draggedTaskId = null;
    taskElement.classList.remove("dragging");
  });

  return taskElement;
}

function bindDropZone(columnElement, nextStatus) {
  columnElement.addEventListener("dragover", (event) => {
    event.preventDefault();
    columnElement.classList.add("drag-over");
  });

  columnElement.addEventListener("dragleave", () => {
    columnElement.classList.remove("drag-over");
  });

  columnElement.addEventListener("drop", (event) => {
    event.preventDefault();
    columnElement.classList.remove("drag-over");

    if (!draggedTaskId) {
      return;
    }

    updateTask(
      draggedTaskId,
      {
        status: nextStatus,
        completedAt: nextStatus === "done" ? new Date().toISOString() : null,
      },
      "moved"
    );
  });
}

function openTaskDialog(task = null) {
  const isEditing = Boolean(task);
  dialogTitle.textContent = isEditing ? "Taak bewerken" : "Nieuwe taak";
  deleteTaskButton.hidden = !isEditing;

  taskIdInput.value = task?.id || "";
  taskTitleInput.value = task?.title || "";
  taskDescriptionInput.value = task?.description || "";
  taskPriorityInput.value = task?.priority || "medium";
  taskStatusInput.value = task?.status || "todo";

  dialog.showModal();
}

function closeDialog() {
  dialog.close();
  taskForm.reset();
  taskIdInput.value = "";
  taskPriorityInput.value = "medium";
  taskStatusInput.value = "todo";
}

function handleTaskSubmit(event) {
  event.preventDefault();

  const now = new Date().toISOString();
  const payload = {
    title: taskTitleInput.value.trim(),
    description: taskDescriptionInput.value.trim(),
    priority: taskPriorityInput.value,
    status: taskStatusInput.value,
  };

  if (!payload.title) {
    taskTitleInput.focus();
    return;
  }

  const existingId = taskIdInput.value;
  if (existingId) {
    const current = findTask(existingId);
    saveTask(
      {
        ...current,
        ...payload,
        updatedAt: now,
        completedAt:
          payload.status === "done"
            ? current?.completedAt || new Date().toISOString()
            : null,
      },
      "updated"
    );
  } else {
    saveTask(
      {
        id: crypto.randomUUID(),
        ...payload,
        createdAt: now,
        updatedAt: now,
        completedAt: payload.status === "done" ? new Date().toISOString() : null,
      },
      "created"
    );
  }

  render();
  closeDialog();
}

function handleTaskDelete() {
  const id = taskIdInput.value;
  if (!id) {
    return;
  }

  const task = findTask(id);
  if (!task) {
    return;
  }

  const now = new Date().toISOString();
  db.run("UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?;", [now, now, id]);
  recordHistory("deleted", { ...task, deletedAt: now, updatedAt: now });
  persistDatabase();
  render();
  closeDialog();
}

function handleSeedTasks() {
  if (tasks.length > 0 && !window.confirm("Voorbeeldtaken toevoegen aan bestaande taken?")) {
    return;
  }

  sampleTasks.forEach((task) => {
    saveTask(task, "created");
  });

  render();
}

function saveTask(task, eventType) {
  db.run(
    `
      INSERT INTO tasks (id, title, description, priority, status, created_at, updated_at, completed_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        description = excluded.description,
        priority = excluded.priority,
        status = excluded.status,
        updated_at = excluded.updated_at,
        completed_at = excluded.completed_at,
        deleted_at = NULL;
    `,
    [
      task.id,
      task.title,
      task.description || "",
      task.priority,
      task.status,
      task.createdAt,
      task.updatedAt || task.createdAt,
      task.completedAt,
    ]
  );

  recordHistory(eventType, task);
  persistDatabase();
}

function findTask(id) {
  return tasks.find((task) => task.id === id);
}

function updateTask(id, updates, eventType = "updated") {
  const current = findTask(id);
  if (!current) {
    return;
  }

  const nextTask = { ...current, ...updates, updatedAt: new Date().toISOString() };
  if (nextTask.status === "done" && !nextTask.completedAt) {
    nextTask.completedAt = new Date().toISOString();
  }

  saveTask(nextTask, eventType);
  render();
}

function recordHistory(eventType, task) {
  db.run(
    `
      INSERT INTO task_history (task_id, event_type, snapshot, changed_at)
      VALUES (?, ?, ?, ?);
    `,
    [task.id, eventType, JSON.stringify(task), new Date().toISOString()]
  );
}

function downloadBackup() {
  const blob = new Blob([db.export()], { type: "application/vnd.sqlite3" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = SQLITE_FILE_NAME;
  link.click();
  URL.revokeObjectURL(url);
}

async function handleImportBackup(event) {
  const [file] = event.target.files || [];
  if (!file) {
    return;
  }

  const buffer = await file.arrayBuffer();
  db = new SQL.Database(new Uint8Array(buffer));
  ensureSchema();
  persistDatabase();
  render();
  importBackupInput.value = "";
}

function getPriorityLabel(priority) {
  return {
    high: "Hoog",
    medium: "Middel",
    low: "Laag",
  }[priority];
}

function formatDate(value) {
  if (!value) {
    return "Onbekend";
  }

  return new Intl.DateTimeFormat("nl-NL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function mapRows(result) {
  if (!result.length) {
    return [];
  }

  const [table] = result;
  return table.values.map((row) =>
    Object.fromEntries(table.columns.map((column, index) => [column, row[index]]))
  );
}

function uint8ArrayToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}
