// ---- State ----
let tasks = [];
let projects = [];
let currentView = 'inbox';
let currentProjectId = null;
let selectedTaskId = null;
let saveTimeout = null;
let viewMode = 'list'; // 'list' | 'kanban'

// ---- DOM refs ----
const $ = id => document.getElementById(id);
const sidebar = $('sidebar');
const taskList = $('taskList');
const viewTitle = $('viewTitle');
const saveIndicator = $('saveIndicator');
const detailPanel = $('detailPanel');
const addTaskBtn = $('addTaskBtn');
const addProjectBtn = $('addProjectBtn');
const taskDialog = $('taskDialog');
const projectDialog = $('projectDialog');
const navProjects = $('navProjects');
const viewToggle = $('viewToggle');

// ---- Utility ----
function todayStr() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver' }).format(new Date());
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' });
}

function formatCompletedDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleDateString('en-CA');
}

function showSaveIndicator() {
  saveIndicator.textContent = 'Saved';
  saveIndicator.classList.add('visible');
  setTimeout(() => saveIndicator.classList.remove('visible'), 1500);
}

// ---- API ----
async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch('/api' + path, opts);
  return res.json();
}

async function loadData() {
  [tasks, projects] = await Promise.all([api('GET', '/tasks'), api('GET', '/projects')]);
  render();
}

function scheduleSave(method, path, body) {
  // Fire immediately for mutations, show indicator
  api(method, path, body).then(() => showSaveIndicator());
}

// ---- View Filtering ----
function getVisibleTasks() {
  const today = todayStr();
  switch (currentView) {
    case 'inbox':
      if (viewMode === 'kanban') {
        // Kanban shows all non-project non-scheduled tasks (including done)
        return tasks.filter(t => !t.projectId && !t.scheduledDate)
          .sort((a, b) => a.sortOrder - b.sortOrder);
      }
      return tasks.filter(t => !t.projectId && !t.scheduledDate && !t.completedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    case 'upcoming':
      return tasks.filter(t => t.scheduledDate && t.scheduledDate > today && !t.completedAt)
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || a.sortOrder - b.sortOrder);
    case 'logbook':
      return tasks.filter(t => t.completedAt)
        .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
    case 'project':
      return tasks.filter(t => t.projectId === currentProjectId && !t.completedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    default:
      return [];
  }
}

function getViewTitle() {
  if (currentView === 'project') {
    const p = projects.find(p => p.id === currentProjectId);
    return p ? p.name : 'Project';
  }
  if (currentView === 'inbox' && viewMode === 'kanban') return 'Home';
  return { inbox: 'Inbox', upcoming: 'Upcoming', logbook: 'Logbook' }[currentView] || '';
}

// ---- Rendering ----
function render() {
  renderSidebar();
  renderTasks();
  renderDetail();
}

function renderSidebar() {
  const today = todayStr();
  const inboxCount = tasks.filter(t => !t.projectId && !t.scheduledDate && !t.completedAt).length;
  const upcomingCount = tasks.filter(t => t.scheduledDate && t.scheduledDate > today && !t.completedAt).length;

  $('inboxCount').textContent = inboxCount || '';
  $('upcomingCount').textContent = upcomingCount || '';

  // Highlight active nav
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.view === currentView && currentView !== 'project');
  });

  // Render project nav items
  navProjects.innerHTML = '';
  projects.sort((a, b) => a.sortOrder - b.sortOrder).forEach(p => {
    const count = tasks.filter(t => t.projectId === p.id && !t.completedAt).length;
    const div = document.createElement('div');
    div.className = 'project-nav-item' + (currentView === 'project' && currentProjectId === p.id ? ' active' : '');
    div.dataset.projectId = p.id;
    div.innerHTML = `
      <span class="project-dot"></span>
      <span class="project-nav-label">${escHtml(p.name)}</span>
      <span class="project-nav-count">${count || ''}</span>
    `;
    div.addEventListener('click', () => switchToProject(p.id));
    setupDropTarget(div, 'project', p.id);
    navProjects.appendChild(div);
  });

  // Update project selects in dialogs
  updateProjectSelects();
}

function updateViewToggle() {
  // Only show toggle on inbox view
  const showToggle = currentView === 'inbox';
  viewToggle.classList.toggle('hidden', !showToggle);
  // Update active button
  viewToggle.querySelectorAll('.toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === viewMode);
  });
}

function renderTasks() {
  viewTitle.textContent = getViewTitle();
  updateViewToggle();
  const visible = getVisibleTasks();
  taskList.innerHTML = '';

  if (visible.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const icons = { inbox: '📥', upcoming: '📅', logbook: '📓', project: '📂' };
    empty.innerHTML = `
      <div class="empty-state-icon">${icons[currentView] || '📋'}</div>
      <div class="empty-state-text">No tasks here</div>
    `;
    taskList.appendChild(empty);
    return;
  }

  // Kanban mode (only for inbox)
  if (viewMode === 'kanban' && currentView === 'inbox') {
    renderKanban(visible);
    return;
  }

  // Group by date for upcoming/logbook
  if (currentView === 'upcoming') {
    const groups = {};
    visible.forEach(t => {
      const key = t.scheduledDate;
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    Object.keys(groups).sort().forEach(date => {
      const header = document.createElement('div');
      header.className = 'date-group-header';
      header.textContent = formatDate(date);
      taskList.appendChild(header);
      groups[date].forEach(t => taskList.appendChild(createTaskCard(t)));
    });
  } else if (currentView === 'logbook') {
    const groups = {};
    visible.forEach(t => {
      const key = formatCompletedDate(t.completedAt);
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    Object.keys(groups).sort().reverse().forEach(date => {
      const header = document.createElement('div');
      header.className = 'date-group-header';
      header.textContent = date;
      taskList.appendChild(header);
      groups[date].forEach(t => taskList.appendChild(createTaskCard(t)));
    });
  } else if (currentView === 'project') {
    // Tree rendering for project view
    const tree = buildTree(visible);
    renderTree(tree, taskList, 0);
  } else {
    visible.forEach(t => taskList.appendChild(createTaskCard(t)));
  }
}

// ---- Tree (project view) ----
function buildTree(flatTasks) {
  const map = {};
  const roots = [];
  flatTasks.forEach(t => { map[t.id] = { ...t, children: [] }; });
  flatTasks.forEach(t => {
    if (t.parentId && map[t.parentId]) {
      map[t.parentId].children.push(map[t.id]);
    } else {
      roots.push(map[t.id]);
    }
  });
  return roots;
}

function renderTree(nodes, container, depth) {
  nodes.sort((a, b) => a.sortOrder - b.sortOrder);
  for (const node of nodes) {
    const card = createTaskCard(node, depth);
    container.appendChild(card);
    if (node.children && node.children.length) {
      renderTree(node.children, container, depth + 1);
    }
  }
}

// ---- Kanban ----
function renderKanban(visible) {
  const columns = [
    { key: 'inbox', label: 'Inbox' },
    { key: 'focus', label: '专注' },
    { key: 'done', label: 'Done' }
  ];

  const kanban = document.createElement('div');
  kanban.className = 'kanban';

  for (const col of columns) {
    const colTasks = visible.filter(t => {
      const s = t.status || 'inbox';
      if (col.key === 'done') return s === 'done' || t.completedAt;
      if (col.key === 'focus') return s === 'focus' && !t.completedAt;
      return s === 'inbox' && !t.completedAt;
    }).sort((a, b) => a.sortOrder - b.sortOrder);

    const colEl = document.createElement('div');
    colEl.className = 'kanban-column';
    colEl.dataset.status = col.key;

    const header = document.createElement('div');
    header.className = 'kanban-column-header';
    header.innerHTML = `<span>${escHtml(col.label)}</span><span class="kanban-column-count">${colTasks.length}</span>`;
    colEl.appendChild(header);

    const body = document.createElement('div');
    body.className = 'kanban-column-body';

    colTasks.forEach(t => body.appendChild(createTaskCard(t)));

    // Column as drop target for status change
    body.addEventListener('dragover', e => {
      e.preventDefault();
      colEl.classList.add('drag-over');
    });
    body.addEventListener('dragleave', e => {
      if (!body.contains(e.relatedTarget)) colEl.classList.remove('drag-over');
    });
    body.addEventListener('drop', e => {
      e.preventDefault();
      colEl.classList.remove('drag-over');
      const draggedId = e.dataTransfer.getData('application/x-task-id');
      if (!draggedId) return;
      const task = tasks.find(t => t.id === draggedId);
      if (!task) return;
      const patch = { status: col.key };
      task.status = col.key;
      if (col.key === 'done') {
        task.completedAt = task.completedAt || new Date().toISOString();
        patch.completedAt = task.completedAt;
      } else if (task.completedAt) {
        task.completedAt = null;
        patch.completedAt = null;
      }
      scheduleSave('PATCH', `/tasks/${task.id}`, patch);
      render();
    });

    colEl.appendChild(body);
    kanban.appendChild(colEl);
  }

  taskList.appendChild(kanban);
}

function createTaskCard(task, depth = 0) {
  const card = document.createElement('div');
  card.className = 'task-card' + (task.completedAt ? ' completed' : '') + (task.id === selectedTaskId ? ' selected' : '');
  card.dataset.taskId = task.id;
  card.draggable = true;

  // Tree indent for project view
  if (depth > 0) {
    card.style.paddingLeft = (14 + depth * 28) + 'px';
  }

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'task-checkbox';
  checkbox.checked = !!task.completedAt;
  checkbox.addEventListener('click', e => {
    e.stopPropagation();
    toggleComplete(task);
  });

  const body = document.createElement('div');
  body.className = 'task-body';

  const text = document.createElement('div');
  text.className = 'task-text';
  text.textContent = task.text;
  body.appendChild(text);

  // Meta line
  const meta = document.createElement('div');
  meta.className = 'task-meta';
  let hasMeta = false;

  if (task.priority) {
    const badge = document.createElement('span');
    badge.className = `task-priority ${task.priority}`;
    badge.textContent = task.priority;
    meta.appendChild(badge);
    hasMeta = true;
  }

  if (task.scheduledDate && currentView !== 'upcoming') {
    const badge = document.createElement('span');
    badge.className = 'task-date-badge' + (task.scheduledDate === todayStr() ? ' today' : '');
    badge.textContent = task.scheduledDate === todayStr() ? 'Today' : formatDate(task.scheduledDate);
    meta.appendChild(badge);
    hasMeta = true;
  }

  if (task.projectId && currentView !== 'project') {
    const p = projects.find(p => p.id === task.projectId);
    if (p) {
      const badge = document.createElement('span');
      badge.className = 'task-project-badge';
      badge.textContent = p.name;
      meta.appendChild(badge);
      hasMeta = true;
    }
  }

  if (task.tags && task.tags.length) {
    task.tags.forEach(tag => {
      const badge = document.createElement('span');
      badge.className = 'task-tag';
      badge.textContent = '#' + tag;
      meta.appendChild(badge);
      hasMeta = true;
    });
  }

  if (hasMeta) body.appendChild(meta);

  card.appendChild(checkbox);
  card.appendChild(body);

  // Click to select / show detail
  card.addEventListener('click', () => selectTask(task.id));

  // Right-click context menu
  card.addEventListener('contextmenu', e => {
    e.preventDefault();
    showContextMenu(e, task);
  });

  // Drag
  card.addEventListener('dragstart', e => {
    card.classList.add('dragging');
    e.dataTransfer.setData('application/x-task-id', task.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));

  return card;
}

function escHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

// ---- Detail Panel ----
function renderDetail() {
  if (!selectedTaskId) {
    detailPanel.classList.add('hidden');
    return;
  }
  const task = tasks.find(t => t.id === selectedTaskId);
  if (!task) {
    detailPanel.classList.add('hidden');
    selectedTaskId = null;
    return;
  }
  detailPanel.classList.remove('hidden');
  $('detailText').value = task.text;
  $('detailNotes').value = task.notes || '';
  $('detailPriority').value = task.priority || '';
  $('detailDate').value = task.scheduledDate || '';
  $('detailProject').value = task.projectId || '';
  $('detailTags').value = (task.tags || []).join(', ');
}

function updateProjectSelects() {
  const options = '<option value="">None (Inbox)</option>' +
    projects.map(p => `<option value="${p.id}">${escHtml(p.name)}</option>`).join('');
  $('detailProject').innerHTML = options;
  $('newTaskProject').innerHTML = '<option value="">Inbox</option>' +
    projects.map(p => `<option value="${p.id}">${escHtml(p.name)}</option>`).join('');

  // Restore selected value if detail is open
  if (selectedTaskId) {
    const task = tasks.find(t => t.id === selectedTaskId);
    if (task) $('detailProject').value = task.projectId || '';
  }
}

function selectTask(id) {
  selectedTaskId = id;
  render();
}

function closeDetail() {
  selectedTaskId = null;
  render();
}

// ---- Detail field change handlers ----
function setupDetailListeners() {
  let detailDebounce = null;

  function patchSelected(field, value) {
    const task = tasks.find(t => t.id === selectedTaskId);
    if (!task) return;
    task[field] = value;
    scheduleSave('PATCH', `/tasks/${task.id}`, { [field]: value });
    renderSidebar();
    renderTasks();
  }

  function debounceDetailPatch(field, value) {
    clearTimeout(detailDebounce);
    detailDebounce = setTimeout(() => patchSelected(field, value), 500);
  }

  $('detailText').addEventListener('input', e => debounceDetailPatch('text', e.target.value));
  $('detailNotes').addEventListener('input', e => debounceDetailPatch('notes', e.target.value));
  $('detailPriority').addEventListener('change', e => patchSelected('priority', e.target.value || null));
  $('detailDate').addEventListener('change', e => patchSelected('scheduledDate', e.target.value || null));
  $('detailProject').addEventListener('change', e => patchSelected('projectId', e.target.value || null));
  $('detailTags').addEventListener('input', e => {
    const tags = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
    debounceDetailPatch('tags', tags);
  });

  $('detailClose').addEventListener('click', closeDetail);
  $('detailDelete').addEventListener('click', () => {
    if (selectedTaskId) deleteTask(selectedTaskId);
  });
}

// ---- Actions ----
async function toggleComplete(task) {
  if (task.completedAt) {
    task.completedAt = null;
    task.status = 'inbox';
    scheduleSave('PATCH', `/tasks/${task.id}`, { completedAt: null, status: 'inbox' });
  } else {
    task.completedAt = new Date().toISOString();
    task.status = 'done';
    scheduleSave('PATCH', `/tasks/${task.id}`, { completedAt: task.completedAt, status: 'done' });
  }
  if (task.id === selectedTaskId) selectedTaskId = null;
  render();
}

async function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  if (selectedTaskId === id) selectedTaskId = null;
  scheduleSave('DELETE', `/tasks/${id}`);
  render();
}

async function createTask(text, projectId, scheduledDate, parentId) {
  const body = { text, projectId: projectId || null, scheduledDate: scheduledDate || null, parentId: parentId || null };
  const task = await api('POST', '/tasks', body);
  tasks.push(task);
  showSaveIndicator();
  render();
}

async function createProject(name) {
  const project = await api('POST', '/projects', { name });
  projects.push(project);
  showSaveIndicator();
  render();
}

async function deleteProject(id) {
  tasks.forEach(t => { if (t.projectId === id) t.projectId = null; });
  projects = projects.filter(p => p.id !== id);
  if (currentView === 'project' && currentProjectId === id) switchView('inbox');
  scheduleSave('DELETE', `/projects/${id}`);
  render();
}

// ---- Drag & Drop to sidebar ----
function setupDropTarget(el, targetType, targetId) {
  el.addEventListener('dragover', e => {
    e.preventDefault();
    el.classList.add('drag-over');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
  el.addEventListener('drop', e => {
    e.preventDefault();
    el.classList.remove('drag-over');
    const taskId = e.dataTransfer.getData('application/x-task-id');
    if (!taskId) return;
    dropTaskOnTarget(taskId, targetType, targetId);
  });
}

function dropTaskOnTarget(taskId, targetType, targetId) {
  const task = tasks.find(t => t.id === taskId);
  if (!task) return;

  const patch = {};
  if (targetType === 'inbox') {
    patch.projectId = null;
    patch.scheduledDate = null;
    task.projectId = null;
    task.scheduledDate = null;
  } else if (targetType === 'project') {
    patch.projectId = targetId;
    task.projectId = targetId;
  }

  scheduleSave('PATCH', `/tasks/${taskId}`, patch);
  render();
}

// ---- Context Menu ----
let contextMenuEl = null;

function showContextMenu(e, task) {
  removeContextMenu();
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.style.left = e.clientX + 'px';
  menu.style.top = e.clientY + 'px';

  const items = [
    { label: 'Move to Inbox', action: () => { task.projectId = null; task.scheduledDate = null; scheduleSave('PATCH', `/tasks/${task.id}`, { projectId: null, scheduledDate: null }); render(); } },
    { separator: true },
    { label: 'Delete', danger: true, action: () => deleteTask(task.id) }
  ];

  items.forEach(item => {
    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'context-menu-separator';
      menu.appendChild(sep);
      return;
    }
    const div = document.createElement('div');
    div.className = 'context-menu-item' + (item.danger ? ' danger' : '');
    div.textContent = item.label;
    div.addEventListener('click', () => { removeContextMenu(); item.action(); });
    menu.appendChild(div);
  });

  document.body.appendChild(menu);
  contextMenuEl = menu;

  // Adjust if off-screen
  const rect = menu.getBoundingClientRect();
  if (rect.right > window.innerWidth) menu.style.left = (window.innerWidth - rect.width - 8) + 'px';
  if (rect.bottom > window.innerHeight) menu.style.top = (window.innerHeight - rect.height - 8) + 'px';
}

function removeContextMenu() {
  if (contextMenuEl) { contextMenuEl.remove(); contextMenuEl = null; }
}

document.addEventListener('click', removeContextMenu);

// ---- Navigation ----
function switchView(view) {
  currentView = view;
  currentProjectId = null;
  selectedTaskId = null;
  render();
}

function switchToProject(projectId) {
  currentView = 'project';
  currentProjectId = projectId;
  selectedTaskId = null;
  render();
}

// Setup nav clicks
document.querySelectorAll('.nav-item[data-view]').forEach(el => {
  el.addEventListener('click', () => switchView(el.dataset.view));
  // Drop targets
  const view = el.dataset.view;
  if (view === 'inbox') {
    setupDropTarget(el, view);
  }
});

// ---- View Toggle ----
viewToggle.querySelectorAll('.toggle-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    viewMode = btn.dataset.mode;
    render();
  });
});

// ---- Dialogs ----
addTaskBtn.addEventListener('click', () => {
  $('newTaskText').value = '';
  $('newTaskDate').value = '';
  if (currentView === 'project') {
    $('newTaskProject').value = currentProjectId || '';
  } else {
    $('newTaskProject').value = '';
  }
  taskDialog.showModal();
  $('newTaskText').focus();
});

taskDialog.addEventListener('close', () => {
  if (taskDialog.returnValue === 'confirm') {
    const text = $('newTaskText').value.trim();
    if (!text) return;
    // In project view, if a task is selected, new task becomes its child
    const parentId = (currentView === 'project' && selectedTaskId) ? selectedTaskId : null;
    createTask(text, $('newTaskProject').value, $('newTaskDate').value, parentId);
  }
});

$('taskDialogCancel').addEventListener('click', () => taskDialog.close());

addProjectBtn.addEventListener('click', () => {
  $('newProjectName').value = '';
  projectDialog.showModal();
  $('newProjectName').focus();
});

projectDialog.addEventListener('close', () => {
  if (projectDialog.returnValue === 'confirm') {
    const name = $('newProjectName').value.trim();
    if (name) createProject(name);
  }
});

$('projectDialogCancel').addEventListener('click', () => projectDialog.close());

// ---- Keyboard Shortcuts ----

// Get siblings of a task (same parentId, same projectId/view context)
function getSiblings(task) {
  if (currentView === 'project') {
    return tasks.filter(t =>
      t.projectId === currentProjectId &&
      !t.completedAt &&
      (t.parentId || null) === (task.parentId || null)
    ).sort((a, b) => a.sortOrder - b.sortOrder);
  }
  return getVisibleTasks();
}

function moveTaskUp() {
  if (!selectedTaskId) return;
  const task = tasks.find(t => t.id === selectedTaskId);
  if (!task) return;
  const siblings = getSiblings(task);
  const idx = siblings.findIndex(t => t.id === task.id);
  if (idx <= 0) return;
  // Swap sortOrder with the one above
  const other = siblings[idx - 1];
  const tmp = task.sortOrder;
  task.sortOrder = other.sortOrder;
  other.sortOrder = tmp;
  api('POST', '/reorder', { items: [{ id: task.id, sortOrder: task.sortOrder }, { id: other.id, sortOrder: other.sortOrder }] })
    .then(() => showSaveIndicator());
  render();
}

function moveTaskDown() {
  if (!selectedTaskId) return;
  const task = tasks.find(t => t.id === selectedTaskId);
  if (!task) return;
  const siblings = getSiblings(task);
  const idx = siblings.findIndex(t => t.id === task.id);
  if (idx === -1 || idx >= siblings.length - 1) return;
  const other = siblings[idx + 1];
  const tmp = task.sortOrder;
  task.sortOrder = other.sortOrder;
  other.sortOrder = tmp;
  api('POST', '/reorder', { items: [{ id: task.id, sortOrder: task.sortOrder }, { id: other.id, sortOrder: other.sortOrder }] })
    .then(() => showSaveIndicator());
  render();
}

function indentTask() {
  if (!selectedTaskId || currentView !== 'project') return;
  const task = tasks.find(t => t.id === selectedTaskId);
  if (!task) return;
  // Find the previous sibling — it becomes the new parent
  const siblings = tasks.filter(t =>
    t.projectId === currentProjectId &&
    !t.completedAt &&
    (t.parentId || null) === (task.parentId || null)
  ).sort((a, b) => a.sortOrder - b.sortOrder);
  const idx = siblings.findIndex(t => t.id === task.id);
  if (idx <= 0) return; // No previous sibling to indent under
  const newParent = siblings[idx - 1];
  // Count existing children of new parent to place at end
  const childCount = tasks.filter(t =>
    t.projectId === currentProjectId &&
    !t.completedAt &&
    t.parentId === newParent.id
  ).length;
  task.parentId = newParent.id;
  task.sortOrder = childCount;
  scheduleSave('PATCH', `/tasks/${task.id}`, { parentId: newParent.id, sortOrder: childCount });
  render();
}

function outdentTask() {
  if (!selectedTaskId || currentView !== 'project') return;
  const task = tasks.find(t => t.id === selectedTaskId);
  if (!task || !task.parentId) return; // Already at top level
  const parent = tasks.find(t => t.id === task.parentId);
  if (!parent) return;
  // Move to grandparent, placed right after parent
  const newParentId = parent.parentId || null;
  // Get siblings at new level to determine sortOrder
  const newSiblings = tasks.filter(t =>
    t.projectId === currentProjectId &&
    !t.completedAt &&
    (t.parentId || null) === newParentId
  ).sort((a, b) => a.sortOrder - b.sortOrder);
  const parentIdx = newSiblings.findIndex(t => t.id === parent.id);
  // Insert right after parent — shift others
  const insertOrder = parent.sortOrder + 0.5;
  task.parentId = newParentId;
  task.sortOrder = insertOrder;
  scheduleSave('PATCH', `/tasks/${task.id}`, { parentId: newParentId, sortOrder: insertOrder });
  // Normalize sortOrder at new level
  const updated = tasks.filter(t =>
    t.projectId === currentProjectId &&
    !t.completedAt &&
    (t.parentId || null) === newParentId
  ).sort((a, b) => a.sortOrder - b.sortOrder);
  const reorderItems = updated.map((t, i) => { t.sortOrder = i; return { id: t.id, sortOrder: i }; });
  if (reorderItems.length > 1) api('POST', '/reorder', { items: reorderItems });
  render();
}

document.addEventListener('keydown', e => {
  // Don't trigger shortcuts when typing in inputs
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    if (e.key === 'Escape') {
      document.activeElement.blur();
      if (taskDialog.open) taskDialog.close();
      if (projectDialog.open) projectDialog.close();
    }
    return;
  }

  // Cmd+Up / Cmd+Down — reorder selected task
  if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowUp') {
    e.preventDefault();
    moveTaskUp();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowDown') {
    e.preventDefault();
    moveTaskDown();
    return;
  }

  // Tab — indent, Shift+Tab — outdent (project view only)
  if (e.key === 'Tab' && currentView === 'project') {
    e.preventDefault();
    if (e.shiftKey) {
      outdentTask();
    } else {
      indentTask();
    }
    return;
  }

  if (e.altKey && e.code === 'KeyN') {
    e.preventDefault();
    startInlineTask();
    return;
  }

  if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    addTaskBtn.click();
  }
  if (e.key === 'Escape') {
    if (selectedTaskId) { closeDetail(); return; }
  }

  // Arrow Up/Down without modifier — navigate between tasks
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const cards = [...taskList.querySelectorAll('.task-card')];
    if (!cards.length) return;
    const curIdx = cards.findIndex(c => c.dataset.taskId === selectedTaskId);
    let nextIdx;
    if (e.key === 'ArrowUp') {
      nextIdx = curIdx <= 0 ? cards.length - 1 : curIdx - 1;
    } else {
      nextIdx = curIdx >= cards.length - 1 ? 0 : curIdx + 1;
    }
    selectTask(cards[nextIdx].dataset.taskId);
  }
});

// ---- Inline Task Creation (project view, Alt+N) ----

function getTaskDepth(task) {
  if (!task || !task.parentId) return 0;
  const parent = tasks.find(t => t.id === task.parentId);
  return 1 + getTaskDepth(parent);
}

function findLastDescendantCard(taskId) {
  const getDescendantIds = (pid) => {
    const children = tasks
      .filter(t => t.parentId === pid && t.projectId === currentProjectId && !t.completedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const ids = [];
    for (const c of children) {
      ids.push(c.id);
      ids.push(...getDescendantIds(c.id));
    }
    return ids;
  };
  const ids = getDescendantIds(taskId);
  let lastCard = null;
  for (const id of ids) {
    const card = taskList.querySelector(`.task-card[data-task-id="${id}"]`);
    if (card) lastCard = card;
  }
  return lastCard;
}

function removeInlineInput() {
  const row = document.getElementById('inlineNewTaskRow');
  if (row) row.remove();
}

function startInlineTask() {
  if (currentView !== 'project') return;
  removeInlineInput();

  const parentId = selectedTaskId || null;
  const anchorCard = parentId
    ? (findLastDescendantCard(parentId) || taskList.querySelector(`.task-card[data-task-id="${parentId}"]`))
    : null;

  const depth = parentId ? getTaskDepth(tasks.find(t => t.id === parentId)) + 1 : 0;

  const row = document.createElement('div');
  row.className = 'task-card inline-new';
  row.id = 'inlineNewTaskRow';
  if (depth > 0) row.style.paddingLeft = (14 + depth * 28) + 'px';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'task-checkbox';
  checkbox.disabled = true;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'inline-task-input';
  input.placeholder = 'New task…';

  row.appendChild(checkbox);
  row.appendChild(input);

  if (anchorCard) {
    anchorCard.insertAdjacentElement('afterend', row);
  } else {
    taskList.appendChild(row);
  }

  input.focus();

  let saved = false;
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const text = input.value.trim();
      saved = true;
      removeInlineInput();
      if (text) createTask(text, currentProjectId, null, parentId);
    }
    if (e.key === 'Escape') {
      saved = true;
      removeInlineInput();
    }
  });

  input.addEventListener('blur', () => {
    if (!saved) setTimeout(() => { if (!saved) removeInlineInput(); }, 150);
  });
}

// ---- Init ----
setupDetailListeners();
loadData();
