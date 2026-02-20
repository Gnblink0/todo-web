import express from 'express';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const app = express();
app.use(express.json());

const DATA_FILE = path.join(process.cwd(), 'data', 'tasks.json');

function readData() {
  if (!fs.existsSync(DATA_FILE)) {
    const initial = { tasks: [], projects: [] };
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// --- Tasks ---

app.get('/api/tasks', (req, res) => {
  const data = readData();
  res.json(data.tasks);
});

app.post('/api/tasks', (req, res) => {
  const data = readData();
  const task = {
    id: randomUUID(),
    text: req.body.text || '',
    notes: req.body.notes || '',
    priority: req.body.priority || null,
    tags: req.body.tags || [],
    projectId: req.body.projectId || null,
    scheduledDate: req.body.scheduledDate || null,
    completedAt: null,
    createdAt: new Date().toISOString(),
    sortOrder: req.body.sortOrder ?? data.tasks.length,
    parentId: req.body.parentId || null,
    status: req.body.status || 'inbox'
  };
  data.tasks.push(task);
  writeData(data);
  res.status(201).json(task);
});

app.patch('/api/tasks/:id', (req, res) => {
  const data = readData();
  const task = data.tasks.find(t => t.id === req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const allowed = ['text', 'notes', 'priority', 'tags', 'projectId', 'scheduledDate', 'completedAt', 'sortOrder', 'parentId', 'status'];
  for (const key of allowed) {
    if (key in req.body) task[key] = req.body[key];
  }
  writeData(data);
  res.json(task);
});

app.delete('/api/tasks/:id', (req, res) => {
  const data = readData();
  const idx = data.tasks.findIndex(t => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Task not found' });
  data.tasks.splice(idx, 1);
  writeData(data);
  res.json({ ok: true });
});

// --- Projects ---

app.get('/api/projects', (req, res) => {
  const data = readData();
  res.json(data.projects);
});

app.post('/api/projects', (req, res) => {
  const data = readData();
  const project = {
    id: randomUUID(),
    name: req.body.name || 'New Project',
    sortOrder: req.body.sortOrder ?? data.projects.length,
    createdAt: new Date().toISOString()
  };
  data.projects.push(project);
  writeData(data);
  res.status(201).json(project);
});

app.patch('/api/projects/:id', (req, res) => {
  const data = readData();
  const project = data.projects.find(p => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  if ('name' in req.body) project.name = req.body.name;
  if ('sortOrder' in req.body) project.sortOrder = req.body.sortOrder;
  writeData(data);
  res.json(project);
});

app.delete('/api/projects/:id', (req, res) => {
  const data = readData();
  const idx = data.projects.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Project not found' });
  // Move tasks in this project to inbox
  data.tasks.forEach(t => {
    if (t.projectId === req.params.id) t.projectId = null;
  });
  data.projects.splice(idx, 1);
  writeData(data);
  res.json({ ok: true });
});

// --- Reorder ---

app.post('/api/reorder', (req, res) => {
  const data = readData();
  const { items } = req.body; // [{ id, sortOrder }]
  if (!Array.isArray(items)) return res.status(400).json({ error: 'items required' });

  for (const item of items) {
    const task = data.tasks.find(t => t.id === item.id);
    if (task) task.sortOrder = item.sortOrder;
  }
  writeData(data);
  res.json({ ok: true });
});

// --- Static ---

app.use(express.static(path.join(process.cwd(), 'public')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`todo-web running on http://localhost:${PORT}`);
});
