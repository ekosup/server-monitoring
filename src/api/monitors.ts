import { Hono } from 'hono';
import { db } from '../db';
import { healthCheckService } from '../core/health-check';
import type { CreateMonitorRequest, Monitor } from '../types';
import { nanoid } from 'nanoid';

const monitors = new Hono();

// List all monitors
monitors.get('/', (c) => {
    const list = db.query(`
    SELECT m.*, s.name as server_name, s.host as server_host,
      (SELECT status FROM monitor_results WHERE monitor_id = m.id ORDER BY checked_at DESC LIMIT 1) as last_status,
      (SELECT response_time_ms FROM monitor_results WHERE monitor_id = m.id ORDER BY checked_at DESC LIMIT 1) as last_response_time,
      (SELECT checked_at FROM monitor_results WHERE monitor_id = m.id ORDER BY checked_at DESC LIMIT 1) as last_checked_at
    FROM monitors m
    JOIN servers s ON m.server_id = s.id
    ORDER BY s.name, m.name
  `).all();

    return c.json(list);
});

// Get monitor by ID
monitors.get('/:id', (c) => {
    const { id } = c.req.param();

    const monitor = db.query(`
    SELECT m.*, s.name as server_name, s.host as server_host
    FROM monitors m
    JOIN servers s ON m.server_id = s.id
    WHERE m.id = ?
  `).get(id);

    if (!monitor) {
        return c.json({ error: 'Monitor not found' }, 404);
    }

    return c.json(monitor);
});

// Get monitor results
monitors.get('/:id/results', (c) => {
    const { id } = c.req.param();
    const limit = parseInt(c.req.query('limit') || '100');

    const results = db.query(`
    SELECT * FROM monitor_results 
    WHERE monitor_id = ? 
    ORDER BY checked_at DESC 
    LIMIT ?
  `).all(id, limit);

    return c.json(results);
});

// Create monitor
monitors.post('/', async (c) => {
    const body = await c.req.json<CreateMonitorRequest>();

    // Verify server exists
    const server = db.query('SELECT id FROM servers WHERE id = ?').get(body.server_id);
    if (!server) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const id = nanoid();

    db.run(`
    INSERT INTO monitors (id, server_id, name, type, config, interval_seconds, timeout_seconds)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [id,
        body.server_id,
        body.name,
        body.type,
        JSON.stringify(body.config || {}),
        body.interval_seconds || 60,
        body.timeout_seconds || 30
    ]);

    const monitor = db.query('SELECT * FROM monitors WHERE id = ?').get(id);
    return c.json(monitor, 201);
});

// Update monitor
monitors.put('/:id', async (c) => {
    const { id } = c.req.param();
    const body = await c.req.json<Partial<CreateMonitorRequest>>();

    const existing = db.query('SELECT * FROM monitors WHERE id = ?').get(id);
    if (!existing) {
        return c.json({ error: 'Monitor not found' }, 404);
    }

    db.run(`
    UPDATE monitors SET
      name = COALESCE(?, name),
      type = COALESCE(?, type),
      config = COALESCE(?, config),
      interval_seconds = COALESCE(?, interval_seconds),
      timeout_seconds = COALESCE(?, timeout_seconds),
      updated_at = datetime('now')
    WHERE id = ?
  `, [body.name || null,
    body.type || null,
    body.config ? JSON.stringify(body.config) : null,
    body.interval_seconds || null,
    body.timeout_seconds || null,
        id
    ]);

    const monitor = db.query('SELECT * FROM monitors WHERE id = ?').get(id);
    return c.json(monitor);
});

// Delete monitor
monitors.delete('/:id', (c) => {
    const { id } = c.req.param();

    const existing = db.query('SELECT id FROM monitors WHERE id = ?').get(id);
    if (!existing) {
        return c.json({ error: 'Monitor not found' }, 404);
    }

    db.run('DELETE FROM monitors WHERE id = ?', [id]);

    return c.json({ success: true });
});

// Toggle monitor active status
monitors.post('/:id/toggle', (c) => {
    const { id } = c.req.param();

    const monitor = db.query('SELECT * FROM monitors WHERE id = ?').get(id) as Monitor;

    if (!monitor) {
        return c.json({ error: 'Monitor not found' }, 404);
    }

    const newStatus = monitor.is_active === 1 ? 0 : 1;

    db.run(`
    UPDATE monitors SET is_active = ?, updated_at = datetime('now') WHERE id = ?
  `, [newStatus, id]);

    return c.json({ is_active: newStatus });
});

// Trigger manual check for this monitor
monitors.post('/:id/check', async (c) => {
    const { id } = c.req.param();

    const monitor = db.query(`
    SELECT m.*, s.* 
    FROM monitors m
    JOIN servers s ON m.server_id = s.id
    WHERE m.id = ?
  `).get(id) as any;

    if (!monitor) {
        return c.json({ error: 'Monitor not found' }, 404);
    }

    try {
        const result = await healthCheckService.performCheck(
            {
                id: monitor.id,
                server_id: monitor.server_id,
                name: monitor.name,
                type: monitor.type,
                config: monitor.config,
                interval_seconds: monitor.interval_seconds,
                timeout_seconds: monitor.timeout_seconds,
                is_active: monitor.is_active,
                created_at: monitor.created_at,
                updated_at: monitor.updated_at,
            },
            monitor
        );

        // Save result
        db.run(`
      INSERT INTO monitor_results (monitor_id, status, response_time_ms, message, details)
      VALUES (?, ?, ?, ?, ?)
    `, [id,
            result.status,
            result.responseTime,
            result.message || null,
            result.details ? JSON.stringify(result.details) : null
        ]);

        return c.json(result);
    } catch (error: any) {
        return c.json({ error: error.message }, 500);
    }
});

export default monitors;
