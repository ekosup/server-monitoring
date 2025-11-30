import { Hono } from 'hono';
import { db } from '../db';
import { healthCheckService } from '../core/health-check';
import type { Server, CreateServerRequest } from '../types';
import { nanoid } from 'nanoid';

const servers = new Hono();

// List all servers
servers.get('/', (c) => {
    const serverList = db.query(`
    SELECT s.*, js.name as jump_server_name 
    FROM servers s 
    LEFT JOIN jump_servers js ON s.jump_server_id = js.id
    ORDER BY s.name
  `).all();

    return c.json(serverList);
});

// Get server by ID with latest monitor results
servers.get('/:id', (c) => {
    const { id } = c.req.param();

    const server = db.query(`
    SELECT s.*, js.name as jump_server_name 
    FROM servers s 
    LEFT JOIN jump_servers js ON s.jump_server_id = js.id
    WHERE s.id = ?
  `).get(id);

    if (!server) {
        return c.json({ error: 'Server not found' }, 404);
    }

    // Get monitors with latest results
    const monitors = db.query(`
    SELECT m.*, 
      (SELECT status FROM monitor_results WHERE monitor_id = m.id ORDER BY checked_at DESC LIMIT 1) as last_status,
      (SELECT response_time_ms FROM monitor_results WHERE monitor_id = m.id ORDER BY checked_at DESC LIMIT 1) as last_response_time,
      (SELECT checked_at FROM monitor_results WHERE monitor_id = m.id ORDER BY checked_at DESC LIMIT 1) as last_checked_at
    FROM monitors m 
    WHERE m.server_id = ?
  `).all(id);

    return c.json({ ...server, monitors });
});

// Create new server
servers.post('/', async (c) => {
    const body = await c.req.json<CreateServerRequest>();

    const id = nanoid();

    db.run(`
    INSERT INTO servers (id, name, host, port, username, auth_type, private_key_path, password, jump_server_id, environment)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [id,
        body.name,
        body.host,
        body.port || 22,
        body.username,
        body.auth_type || 'key',
        body.private_key_path || null,
        body.password || null,
        body.jump_server_id || null,
        body.environment || 'development'
    ]);

    // Create default ping monitor
    db.run(`
    INSERT INTO monitors (id, server_id, name, type, config, interval_seconds)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [nanoid(),
        id,
    `${body.name} - SSH Ping`,
        'ping',
        '{}',
        60
    ]);

    const server = db.query('SELECT * FROM servers WHERE id = ?').get(id);
    return c.json(server, 201);
});

// Update server
servers.put('/:id', async (c) => {
    const { id } = c.req.param();
    const body = await c.req.json<Partial<CreateServerRequest>>();

    const existing = db.query('SELECT * FROM servers WHERE id = ?').get(id);
    if (!existing) {
        return c.json({ error: 'Server not found' }, 404);
    }

    db.run(`
    UPDATE servers SET
      name = COALESCE(?, name),
      host = COALESCE(?, host),
      port = COALESCE(?, port),
      username = COALESCE(?, username),
      auth_type = COALESCE(?, auth_type),
      private_key_path = COALESCE(?, private_key_path),
      password = COALESCE(?, password),
      jump_server_id = COALESCE(?, jump_server_id),
      environment = COALESCE(?, environment),
      updated_at = datetime('now')
    WHERE id = ?
  `, [body.name || null,
    body.host || null,
    body.port || null,
    body.username || null,
    body.auth_type || null,
    body.private_key_path || null,
    body.password || null,
    body.jump_server_id || null,
    body.environment || null,
        id
    ]);

    const server = db.query('SELECT * FROM servers WHERE id = ?').get(id);
    return c.json(server);
});// Delete server
servers.delete('/:id', (c) => {
    const { id } = c.req.param();

    const existing = db.query('SELECT id FROM servers WHERE id = ?').get(id);
    if (!existing) {
        return c.json({ error: 'Server not found' }, 404);
    }

    db.run('DELETE FROM servers WHERE id = ?', [id]);

    return c.json({ success: true });
});

// Trigger health check for a server
servers.post('/:id/check', async (c) => {
    const { id } = c.req.param();

    try {
        const result = await healthCheckService.checkServer(id);
        return c.json(result);
    } catch (error: any) {
        return c.json({ error: error.message }, 500);
    }
});

// Quick ping test
servers.post('/:id/ping', async (c) => {
    const { id } = c.req.param();

    try {
        const result = await healthCheckService.quickPing(id);
        return c.json(result);
    } catch (error: any) {
        return c.json({ error: error.message }, 500);
    }
});

// Get system info
servers.get('/:id/info', async (c) => {
    const { id } = c.req.param();

    try {
        const result = await healthCheckService.getServerInfo(id);
        return c.json(result);
    } catch (error: any) {
        return c.json({ error: error.message }, 500);
    }
});

// Get heartbeats (monitor results) for a server
servers.get('/:id/heartbeats', (c) => {
    const { id } = c.req.param();
    const limit = parseInt(c.req.query('limit') || '100');

    const heartbeats = db.query(`
        SELECT mr.id, mr.status, mr.response_time_ms, mr.message, mr.checked_at
        FROM monitor_results mr
        JOIN monitors m ON mr.monitor_id = m.id
        WHERE m.server_id = ?
        ORDER BY mr.checked_at ASC
        LIMIT ?
    `).all(id, limit);

    return c.json(heartbeats);
});

export default servers;
