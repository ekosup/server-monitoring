import { Hono } from 'hono';
import { db } from '../db';
import { healthCheckService } from '../core/health-check';
import type { Server } from '../types';

const status = new Hono();

// Get overall status dashboard
status.get('/', async (c) => {
    // Get all servers with their status
    const servers = db.query(`
    SELECT s.*, js.name as jump_server_name,
      (SELECT COUNT(*) FROM monitors WHERE server_id = s.id AND is_active = 1) as monitor_count
    FROM servers s
    LEFT JOIN jump_servers js ON s.jump_server_id = js.id
    WHERE s.is_active = 1
    ORDER BY s.status DESC, s.name
  `).all() as any[];

    // Calculate statistics
    const stats = {
        total: servers.length,
        up: servers.filter(s => s.status === 'up').length,
        down: servers.filter(s => s.status === 'down').length,
        degraded: servers.filter(s => s.status === 'degraded').length,
        unknown: servers.filter(s => s.status === 'unknown' || s.status === 'pending').length,
    };

    // Get recent events (last 20 status changes)
    const recentResults = db.query(`
    SELECT mr.*, m.name as monitor_name, s.name as server_name
    FROM monitor_results mr
    JOIN monitors m ON mr.monitor_id = m.id
    JOIN servers s ON m.server_id = s.id
    ORDER BY mr.checked_at DESC
    LIMIT 20
  `).all();

    return c.json({
        stats,
        servers,
        recentResults,
    });
});

// Trigger health check for all servers
status.post('/check-all', async (c) => {
    try {
        const results = await healthCheckService.checkAllServers();

        return c.json({
            success: true,
            checked: results.length,
            results: results.map(r => ({
                server: r.server.name,
                status: r.server.status,
                monitors: r.results.length,
            })),
        });
    } catch (error: any) {
        return c.json({ error: error.message }, 500);
    }
});

// Get uptime statistics for a specific period
status.get('/uptime', (c) => {
    const hours = parseInt(c.req.query('hours') || '24');
    const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    const uptimeData = db.query(`
    SELECT 
      s.id,
      s.name,
      COUNT(*) as total_checks,
      SUM(CASE WHEN mr.status = 'success' THEN 1 ELSE 0 END) as successful_checks,
      AVG(mr.response_time_ms) as avg_response_time,
      MIN(mr.response_time_ms) as min_response_time,
      MAX(mr.response_time_ms) as max_response_time
    FROM servers s
    JOIN monitors m ON m.server_id = s.id
    JOIN monitor_results mr ON mr.monitor_id = m.id
    WHERE mr.checked_at >= ?
    GROUP BY s.id, s.name
    ORDER BY s.name
  `).all(since) as any[];

    const result = uptimeData.map(d => ({
        ...d,
        uptime_percentage: d.total_checks > 0
            ? ((d.successful_checks / d.total_checks) * 100).toFixed(2)
            : '0.00',
    }));

    return c.json({
        period_hours: hours,
        since,
        servers: result,
    });
});

// Get timeline data for charts
status.get('/timeline', (c) => {
    const hours = parseInt(c.req.query('hours') || '24');
    const serverId = c.req.query('server_id');
    const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    let query = `
    SELECT 
      strftime('%Y-%m-%d %H:00:00', mr.checked_at) as hour,
      s.id as server_id,
      s.name as server_name,
      COUNT(*) as checks,
      SUM(CASE WHEN mr.status = 'success' THEN 1 ELSE 0 END) as successful,
      AVG(mr.response_time_ms) as avg_response_time
    FROM monitor_results mr
    JOIN monitors m ON mr.monitor_id = m.id
    JOIN servers s ON m.server_id = s.id
    WHERE mr.checked_at >= ?
  `;

    const params: any[] = [since];

    if (serverId) {
        query += ' AND s.id = ?';
        params.push(serverId);
    }

    query += `
    GROUP BY hour, s.id, s.name
    ORDER BY hour DESC, s.name
  `;

    const timeline = db.query(query).all(...params);

    return c.json({
        period_hours: hours,
        since,
        data: timeline,
    });
});

export default status;
