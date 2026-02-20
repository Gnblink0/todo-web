# todo-web

A lightweight web-based task manager with a local JSON store.
It includes Inbox/Upcoming/Logbook views, Projects, and a kanban mode.

## Features
- Local JSON data store (`data/tasks.json`)
- Inbox / Upcoming / Logbook views
- Projects with task grouping
- Drag & drop in kanban mode
- Inline editing & quick add
- Simple REST API

## Requirements
- Node.js 18+

## Setup

```bash
cd todo-web
npm install
npm start
```

Open: http://localhost:3000

## Data
All data is stored in:
```
data/tasks.json
```

## API
- `GET /api/tasks`
- `POST /api/tasks`
- `PATCH /api/tasks/:id`
- `DELETE /api/tasks/:id`
- `GET /api/projects`
- `POST /api/projects`
- `PATCH /api/projects/:id`
- `DELETE /api/projects/:id`

## Project Structure
```
todo-web/
├─ server.js
├─ public/
│  ├─ index.html
│  ├─ app.js
│  └─ style.css
├─ data/
│  └─ tasks.json
└─ README.md
```

## Notes
- This is a local-first app; no auth or remote sync by default.
