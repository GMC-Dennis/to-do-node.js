const http = require('http');
const { URL } = require('url');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;

let todos = [];

function sendJSON(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function findTodoIndex(id) {
  return todos.findIndex((t) => t.id === id);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}


function listTodos(req, res) {
  sendJSON(res, 200, todos);
}

function getTodo(req, res, id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) {
    return sendJSON(res, 404, { error: `Todo with id "${id}" not found` });
  }
  sendJSON(res, 200, todo);
}

async function createTodo(req, res) {
  let data;
  try {
    data = await parseBody(req);
  } catch (err) {
    return sendJSON(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
      error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Payload too large' : 'Invalid JSON body',
    });
  }

  if (!isNonEmptyString(data.title)) {
    return sendJSON(res, 400, { error: '"title" is required and must be a non-empty string' });
  }

  if (data.completed !== undefined && typeof data.completed !== 'boolean') {
    return sendJSON(res, 400, { error: '"completed" must be a boolean if provided' });
  }

  const newTodo = {
    id: crypto.randomUUID(),
    title: data.title.trim(),
    completed: data.completed === undefined ? false : data.completed,
  };

  todos.push(newTodo);
  sendJSON(res, 201, newTodo);
}

async function updateTodo(req, res, id) {
  const index = findTodoIndex(id);
  if (index === -1) {
    return sendJSON(res, 404, { error: `Todo with id "${id}" not found` });
  }

  let data;
  try {
    data = await parseBody(req);
  } catch (err) {
    return sendJSON(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
      error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Payload too large' : 'Invalid JSON body',
    });
  }

  if (data.title !== undefined && !isNonEmptyString(data.title)) {
    return sendJSON(res, 400, { error: '"title" must be a non-empty string if provided' });
  }

  if (data.completed !== undefined && typeof data.completed !== 'boolean') {
    return sendJSON(res, 400, { error: '"completed" must be a boolean if provided' });
  }

  if (data.title === undefined && data.completed === undefined) {
    return sendJSON(res, 400, { error: 'Provide at least one of "title" or "completed" to update' });
  }

  const existing = todos[index];
  const updated = {
    ...existing,
    title: data.title !== undefined ? data.title.trim() : existing.title,
    completed: data.completed !== undefined ? data.completed : existing.completed,
  };

  todos[index] = updated;
  sendJSON(res, 200, updated);
}

function deleteTodo(req, res, id) {
  const index = findTodoIndex(id);
  if (index === -1) {
    return sendJSON(res, 404, { error: `Todo with id "${id}" not found` });
  }
  const [removed] = todos.splice(index, 1);
  sendJSON(res, 200, { message: 'Todo deleted', todo: removed });
}


const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/'; 
  const segments = pathname.split('/').filter(Boolean); 
  const method = req.method;

  try {

    if (segments.length === 0 && method === 'GET') {
      return sendJSON(res, 200, {
        message: 'To-Do List API is running',
        endpoints: {
          'GET /todos': 'List all todos',
          'GET /todos/:id': 'Get a single todo',
          'POST /todos': 'Create a todo { title, completed? }',
          'PUT /todos/:id': 'Update a todo { title?, completed? }',
          'DELETE /todos/:id': 'Delete a todo',
        },
      });
    }

    if (segments[0] === 'todos' && segments.length === 1) {
      if (method === 'GET') return listTodos(req, res);
      if (method === 'POST') return await createTodo(req, res);
      res.setHeader('Allow', 'GET, POST');
      return sendJSON(res, 405, { error: `Method ${method} not allowed on /todos` });
    }

    if (segments[0] === 'todos' && segments.length === 2) {
      const id = decodeURIComponent(segments[1]);
      if (method === 'GET') return getTodo(req, res, id);
      if (method === 'PUT') return await updateTodo(req, res, id);
      if (method === 'DELETE') return deleteTodo(req, res, id);
      res.setHeader('Allow', 'GET, PUT, DELETE');
      return sendJSON(res, 405, { error: `Method ${method} not allowed on /todos/:id` });
    }

    sendJSON(res, 404, { error: `Cannot ${method} ${pathname}` });
  } catch (err) {
    console.error('Unexpected server error:', err);
    sendJSON(res, 500, { error: 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`To-Do List API listening on http://localhost:${PORT}`);
});

module.exports = server;