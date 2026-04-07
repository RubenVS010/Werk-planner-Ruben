const STORAGE_KEY = "werk-planner-ruben-board";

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
    completedAt: null,
  },
  {
    id: crypto.randomUUID(),
    title: "Dashboard feedback verwerken",
    description: "UI-opmerkingen uit de demo oppakken en update delen.",
    priority: "medium",
    status: "in-progress",
    createdAt: new Date().toISOString(),
    completedAt: null,
  },
  {
    id: crypto.randomUUID(),
    title: "Urenregistratie Q2 afronden",
    description: "Controleer of alle boekingen compleet zijn voor finance.",
    priority: "low",
    status: "done",
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    completedAt: new Date().toISOString(),
  },
];

let tasks = loadTasks();
let draggedTaskId = null;

const board = document.getElementById("board");
const archiveList = document.getElementById("archive-list");
const openCount = document.getElementById("open-count");
const doneCount = document.getElementById("done-count");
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

bootstrap();

function bootstrap() {
  hydrateStatusOptions();
  bindEvents();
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
  searchInput.addEventListener("input", render);
  priorityFilter.addEventListener("change", render);
  taskForm.addEventListener("submit", handleTaskSubmit);
  closeDialogButton.addEventListener("click", closeDialog);
  cancelTaskButton.addEventListener("click", closeDialog);
  deleteTaskButton.addEventListener("click", handleTaskDelete);
}

function loadTasks() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    return [];
  }

  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function render() {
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
      });
    });

    archiveList.appendChild(item);
  });
}

function renderStats() {
  openCount.textContent = tasks.filter((task) => task.status !== "done").length;
  doneCount.textContent = tasks.filter((task) => task.status === "done").length;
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

    updateTask(draggedTaskId, {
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

function handleTaskSubmit(event) {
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

  const existingId = taskIdInput.value;
  if (existingId) {
    const current = tasks.find((task) => task.id === existingId);
    updateTask(existingId, {
      ...payload,
      completedAt:
        payload.status === "done"
          ? current?.completedAt || new Date().toISOString()
          : null,
    });
  } else {
    tasks.unshift({
      id: crypto.randomUUID(),
      ...payload,
      createdAt: new Date().toISOString(),
      completedAt: payload.status === "done" ? new Date().toISOString() : null,
    });
    persistTasks();
    render();
  }

  closeDialog();
}

function handleTaskDelete() {
  const id = taskIdInput.value;
  if (!id) {
    return;
  }

  tasks = tasks.filter((task) => task.id !== id);
  persistTasks();
  render();
  closeDialog();
}

function handleSeedTasks() {
  if (tasks.length > 0 && !window.confirm("Voorbeeldtaken toevoegen aan bestaande taken?")) {
    return;
  }

  tasks = [...sampleTasks, ...tasks];
  persistTasks();
  render();
}

function updateTask(id, updates) {
  tasks = tasks.map((task) => {
    if (task.id !== id) {
      return task;
    }

    const nextTask = { ...task, ...updates };
    if (nextTask.status === "done" && !nextTask.completedAt) {
      nextTask.completedAt = new Date().toISOString();
    }

    return nextTask;
  });

  persistTasks();
  render();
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
