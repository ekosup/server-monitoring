import { Hono } from 'hono';
import { db } from '../db';
import type { CreateJumpServerRequest } from '../types';
import { nanoid } from 'nanoid';
import { sshManager } from '../core/ssh-manager';

const jumpServers = new Hono();

// List all jump servers
jumpServers.get('/', (c) => {
    const list = db.query('SELECT * FROM jump_servers ORDER BY name').all();
    return c.json(list);
});

// Get jump server by ID
jumpServers.get('/:id', (c) => {
    const { id } = c.req.param();
    const server = db.query('SELECT * FROM jump_servers WHERE id = ?').get(id);

    if (!server) {
        return c.json({ error: 'Jump server not found' }, 404);
    }

    return c.json(server);
});

// Create jump server
jumpServers.post('/', async (c) => {
    const body = await c.req.json<CreateJumpServerRequest>();

    const id = nanoid();

    db.run(`
    INSERT INTO jump_servers (id, name, host, port, username, auth_type, private_key_path, password)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [id,
        body.name,
        body.host,
        body.port || 22,
        body.username,
        body.auth_type || 'key',
        body.private_key_path || null,
        body.password || null
    ]);

    const server = db.query('SELECT * FROM jump_servers WHERE id = ?').get(id);
    return c.json(server, 201);
});

// Update jump server
jumpServers.put('/:id', async (c) => {
    const { id } = c.req.param();
    const body = await c.req.json<Partial<CreateJumpServerRequest>>();

    const existing = db.query('SELECT * FROM jump_servers WHERE id = ?').get(id);
    if (!existing) {
        return c.json({ error: 'Jump server not found' }, 404);
    }

    db.run(`
    UPDATE jump_servers SET
      name = COALESCE(?, name),
      host = COALESCE(?, host),
      port = COALESCE(?, port),
      username = COALESCE(?, username),
      auth_type = COALESCE(?, auth_type),
      private_key_path = COALESCE(?, private_key_path),
      password = COALESCE(?, password),
      updated_at = datetime('now')
    WHERE id = ?
  `, [body.name || null,
    body.host || null,
    body.port || null,
    body.username || null,
    body.auth_type || null,
    body.private_key_path || null,
    body.password || null,
        id
    ]);

    const server = db.query('SELECT * FROM jump_servers WHERE id = ?').get(id);
    return c.json(server);
});

// Delete jump server
jumpServers.delete('/:id', (c) => {
    const { id } = c.req.param();

    // Check if any servers use this jump server
    const usedBy = db.query('SELECT COUNT(*) as count FROM servers WHERE jump_server_id = ?').get(id) as { count: number };

    if (usedBy.count > 0) {
        return c.json({
            error: `Cannot delete: ${usedBy.count} server(s) are using this jump server`
        }, 400);
    }

    const existing = db.query('SELECT id FROM jump_servers WHERE id = ?').get(id);
    if (!existing) {
        return c.json({ error: 'Jump server not found' }, 404);
    }

    db.run('DELETE FROM jump_servers WHERE id = ?', [id]);

    return c.json({ success: true });
});

// Test connection to jump server
jumpServers.post('/:id/test', async (c) => {
    const { id } = c.req.param();

    const server = db.query('SELECT * FROM jump_servers WHERE id = ?').get(id) as any;

    if (!server) {
        return c.json({ error: 'Jump server not found' }, 404);
    }

    try {
        const result = await sshManager.ping({
            host: server.host,
            port: server.port,
            username: server.username,
            privateKey: server.private_key_path,
            password: server.password,
        });

        return c.json(result);
    } catch (error: any) {
        return c.json({
            success: false,
            message: error.message
        }, 500);
    }
});

export default jumpServers;
