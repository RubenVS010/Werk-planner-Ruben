const state = {
  columns: [],
  tasks: [],
  archive: [],
  draggedTaskId: null,
};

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
  dbStatus.textContent = `Backend niet bereikbaar: ${error.message}`;
});

async function bootstrap() {
  bindEvents();
  await refreshData();
}

function bindEvents() {
  newTaskButton.addEventListener("click", () => openTaskDialog());
  seedButton.addEventListener("click", handleSeedTasks);
  searchInput.addEventListener("input", render);
  priorityFilter.addEventListener("change", render);
  taskForm.addEventListener("submit", handleTaskSubmit);
  closeDialogButton.addEventListener("click", closeDialog);
  cancelTaskButton.addEventListener("click", closeDialog);
  deleteTaskButton.addEventListener("click", handleTaskDelete);
}

async function refreshData() {
  const response = await fetch("/api/bootstrap");
  if (!response.ok) {
    throw new Error("Kon plannerdata niet laden.");
  }

  const payload = await response.json();
  state.columns = payload.columns;
  state.tasks = payload.tasks;
  state.archive = payload.archive;
  hydrateStatusOptions();
  render(payload.stats);
}

function hydrateStatusOptions() {
  taskStatusInput.innerHTML = state.columns
    .map((column) => `<option value="${column.id}">${column.title}</option>`)
    .join("");
}

function render(stats = null) {
  renderBoard();
  renderArchive();
  renderStats(
    stats || {
      openCount: state.tasks.filter((task) => task.status !== "done").length,
      doneCount: state.tasks.filter((task) => task.status === "done").length,
      historyCount: Number(historyCount.textContent || "0"),
      databasePath: dbStatus.textContent,
    }
  );
}

function renderBoard() {
  const filteredTasks = getFilteredTasks();
  board.innerHTML = "";

  state.columns.forEach((column) => {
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
  archiveList.innerHTML = "";

  if (state.archive.length === 0) {
    archiveList.innerHTML =
      '<div class="empty-state">Nog geen afgeronde taken in het archief.</div>';
    return;
  }

  state.archive.forEach((task) => {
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

    item.querySelector("button").addEventListener("click", async () => {
      await saveTask(task.id, { ...task, status: "todo", completedAt: null });
    });

    archiveList.appendChild(item);
  });
}

function renderStats(stats) {
  openCount.textContent = stats.openCount;
  doneCount.textContent = stats.doneCount;
  historyCount.textContent = stats.historyCount;
  dbStatus.textContent = `SQLite bestand: ${stats.databasePath}`;
}

function getFilteredTasks() {
  const query = searchInput.value.trim().toLowerCase();
  const priority = priorityFilter.value;

  return [...state.tasks]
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
    state.draggedTaskId = task.id;
    taskElement.classList.add("dragging");
  });

  taskElement.addEventListener("dragend", () => {
    state.draggedTaskId = null;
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

  columnElement.addEventListener("drop", async (event) => {
    event.preventDefault();
    columnElement.classList.remove("drag-over");

    const task = state.tasks.find((item) => item.id === state.draggedTaskId);
    if (!task) {
      return;
    }

    await saveTask(task.id, {
      ...task,
      status: nextStatus,
      completedAt: nextStatus === "done" ? new Date().toISOString() : null,
    });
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

async function handleTaskSubmit(event) {
  event.preventDefault();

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

  if (taskIdInput.value) {
    await saveTask(Number(taskIdInput.value), payload);
  } else {
    await createTask(payload);
  }

  closeDialog();
}

async function handleTaskDelete() {
  const id = Number(taskIdInput.value);
  if (!id) {
    return;
  }

  const response = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
  if (response.ok) {
    await refreshData();
    closeDialog();
  }
}

async function handleSeedTasks() {
  const response = await fetch("/api/tasks/seed", { method: "POST" });
  if (response.ok) {
    await refreshData();
  }
}

async function createTask(payload) {
  const response = await fetch("/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (response.ok) {
    await refreshData();
  }
}

async function saveTask(id, payload) {
  const response = await fetch(`/api/tasks/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: payload.title,
      description: payload.description || "",
      priority: payload.priority,
      status: payload.status,
    }),
  });

  if (response.ok) {
    await refreshData();
  }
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
