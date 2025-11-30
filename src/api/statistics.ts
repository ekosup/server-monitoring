import { Hono } from 'hono';
import { db } from '../db';
import type { UptimeStats, ResponseTimeGraph, ResponseTimeData, Server, Monitor, MonitorResult } from '../types';

const statisticsRouter = new Hono();

/**
 * Get uptime statistics for a server
 * GET /api/statistics/uptime/:serverId
 * Query params: period (24h, 7d, 30d, 90d)
 */
statisticsRouter.get('/uptime/:serverId', (c) => {
    const serverId = c.req.param('serverId');
    const period = (c.req.query('period') || '24h') as '24h' | '7d' | '30d' | '90d';

    const server = db.query('SELECT * FROM servers WHERE id = ?').get(serverId) as Server | undefined;
    if (!server) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const stats = calculateUptimeStats(serverId, server.name, period);
    return c.json(stats);
});

/**
 * Get uptime statistics for all servers
 * GET /api/statistics/uptime
 * Query params: period (24h, 7d, 30d, 90d)
 */
statisticsRouter.get('/uptime', (c) => {
    const period = (c.req.query('period') || '24h') as '24h' | '7d' | '30d' | '90d';

    const servers = db.query('SELECT * FROM servers WHERE is_active = 1').all() as Server[];
    const stats = servers.map(server => calculateUptimeStats(server.id, server.name, period));

    return c.json(stats);
});

/**
 * Get response time graph data for a server
 * GET /api/statistics/response-time/:serverId
 * Query params: period (1h, 6h, 24h, 7d, 30d)
 */
statisticsRouter.get('/response-time/:serverId', (c) => {
    const serverId = c.req.param('serverId');
    const period = (c.req.query('period') || '24h') as '1h' | '6h' | '24h' | '7d' | '30d';

    const server = db.query('SELECT * FROM servers WHERE id = ?').get(serverId) as Server | undefined;
    if (!server) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const graphData = getResponseTimeGraph(serverId, server.name, period);
    return c.json(graphData);
});

/**
 * Get aggregated response time data for dashboard
 * GET /api/statistics/response-time-summary
 * Query params: period (24h, 7d, 30d)
 */
statisticsRouter.get('/response-time-summary', (c) => {
    const period = (c.req.query('period') || '24h') as '24h' | '7d' | '30d';

    const servers = db.query('SELECT * FROM servers WHERE is_active = 1').all() as Server[];
    const summaries = servers.map(server => {
        const graphData = getResponseTimeGraph(server.id, server.name, period as any);
        return {
            serverId: server.id,
            serverName: server.name,
            avgResponseTime: graphData.avgResponseTime,
            p95ResponseTime: graphData.p95ResponseTime,
            p99ResponseTime: graphData.p99ResponseTime,
            dataPointCount: graphData.dataPoints.length,
        };
    });

    return c.json(summaries);
});

/**
 * Get SSL certificate status for all monitored hosts
 * GET /api/statistics/ssl-status
 */
statisticsRouter.get('/ssl-status', (c) => {
    // Get all SSL monitors with their latest results
    const sslMonitors = db.query(`
        SELECT 
            m.id as monitor_id,
            m.server_id,
            m.name as monitor_name,
            m.config,
            s.name as server_name,
            s.host as server_host,
            mr.status,
            mr.message,
            mr.details,
            mr.checked_at
        FROM monitors m
        JOIN servers s ON m.server_id = s.id
        LEFT JOIN (
            SELECT monitor_id, status, message, details, checked_at,
                   ROW_NUMBER() OVER (PARTITION BY monitor_id ORDER BY checked_at DESC) as rn
            FROM monitor_results
        ) mr ON m.id = mr.monitor_id AND mr.rn = 1
        WHERE m.type = 'ssl' AND m.is_active = 1
    `).all() as any[];

    const sslStatuses = sslMonitors.map(monitor => {
        const config = JSON.parse(monitor.config || '{}');
        const details = monitor.details ? JSON.parse(monitor.details) : null;

        return {
            monitorId: monitor.monitor_id,
            serverId: monitor.server_id,
            serverName: monitor.server_name,
            monitorName: monitor.monitor_name,
            host: config.host || monitor.server_host,
            port: config.port || 443,
            status: monitor.status || 'unknown',
            lastCheck: monitor.checked_at,
            certificate: details,
        };
    });

    return c.json(sslStatuses);
});

/**
 * Get dashboard overview statistics
 * GET /api/statistics/dashboard
 */
statisticsRouter.get('/dashboard', (c) => {
    const servers = db.query('SELECT * FROM servers WHERE is_active = 1').all() as Server[];

    const totalServers = servers.length;
    const upServers = servers.filter(s => s.status === 'up').length;
    const downServers = servers.filter(s => s.status === 'down').length;
    const degradedServers = servers.filter(s => s.status === 'degraded').length;

    // Get 24h stats
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recentResults = db.query(`
        SELECT status, COUNT(*) as count
        FROM monitor_results
        WHERE checked_at >= ?
        GROUP BY status
    `).all(last24h) as { status: string; count: number }[];

    const totalChecks = recentResults.reduce((sum, r) => sum + r.count, 0);
    const successfulChecks = recentResults.find(r => r.status === 'success')?.count || 0;
    const overallUptime = totalChecks > 0 ? (successfulChecks / totalChecks) * 100 : 0;

    // Get average response time
    const avgResponseResult = db.query(`
        SELECT AVG(response_time_ms) as avg
        FROM monitor_results
        WHERE checked_at >= ? AND response_time_ms IS NOT NULL
    `).get(last24h) as { avg: number | null };

    // Get recent incidents (failures in last 24h)
    const incidents = db.query(`
        SELECT 
            mr.checked_at,
            mr.status,
            mr.message,
            m.name as monitor_name,
            s.name as server_name
        FROM monitor_results mr
        JOIN monitors m ON mr.monitor_id = m.id
        JOIN servers s ON m.server_id = s.id
        WHERE mr.checked_at >= ? AND mr.status != 'success'
        ORDER BY mr.checked_at DESC
        LIMIT 10
    `).all(last24h) as any[];

    return c.json({
        servers: {
            total: totalServers,
            up: upServers,
            down: downServers,
            degraded: degradedServers,
            unknown: totalServers - upServers - downServers - degradedServers,
        },
        last24h: {
            totalChecks,
            successfulChecks,
            failedChecks: totalChecks - successfulChecks,
            uptimePercentage: Math.round(overallUptime * 100) / 100,
            avgResponseTime: Math.round(avgResponseResult.avg || 0),
        },
        recentIncidents: incidents,
    });
});

// ============ Helper Functions ============

function getPeriodStartDate(period: string): Date {
    const now = new Date();
    switch (period) {
        case '1h':
            return new Date(now.getTime() - 1 * 60 * 60 * 1000);
        case '6h':
            return new Date(now.getTime() - 6 * 60 * 60 * 1000);
        case '24h':
            return new Date(now.getTime() - 24 * 60 * 60 * 1000);
        case '7d':
            return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        case '30d':
            return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        case '90d':
            return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        default:
            return new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }
}

function calculateUptimeStats(serverId: string, serverName: string, period: '24h' | '7d' | '30d' | '90d'): UptimeStats {
    const startDate = getPeriodStartDate(period);

    // Get all monitors for this server
    const monitors = db.query('SELECT id FROM monitors WHERE server_id = ? AND is_active = 1').all(serverId) as { id: string }[];
    const monitorIds = monitors.map(m => m.id);

    if (monitorIds.length === 0) {
        return {
            serverId,
            serverName,
            period,
            totalChecks: 0,
            successfulChecks: 0,
            failedChecks: 0,
            uptimePercentage: 0,
            avgResponseTime: 0,
            minResponseTime: 0,
            maxResponseTime: 0,
            currentStreak: 0,
        };
    }

    // Get statistics
    const placeholders = monitorIds.map(() => '?').join(',');
    const results = db.query(`
        SELECT 
            COUNT(*) as total,
            SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as successful,
            AVG(response_time_ms) as avg_response,
            MIN(response_time_ms) as min_response,
            MAX(response_time_ms) as max_response
        FROM monitor_results
        WHERE monitor_id IN (${placeholders})
        AND checked_at >= ?
        AND response_time_ms IS NOT NULL
    `).get(...monitorIds, startDate.toISOString()) as {
        total: number;
        successful: number;
        avg_response: number | null;
        min_response: number | null;
        max_response: number | null;
    };

    // Get last downtime
    const lastDowntime = db.query(`
        SELECT checked_at
        FROM monitor_results
        WHERE monitor_id IN (${placeholders})
        AND status != 'success'
        ORDER BY checked_at DESC
        LIMIT 1
    `).get(...monitorIds) as { checked_at: string } | undefined;

    // Calculate current streak (consecutive successful checks)
    const recentResults = db.query(`
        SELECT status
        FROM monitor_results
        WHERE monitor_id IN (${placeholders})
        ORDER BY checked_at DESC
        LIMIT 100
    `).all(...monitorIds) as { status: string }[];

    let currentStreak = 0;
    for (const result of recentResults) {
        if (result.status === 'success') {
            currentStreak++;
        } else {
            break;
        }
    }

    const totalChecks = results.total || 0;
    const successfulChecks = results.successful || 0;
    const uptimePercentage = totalChecks > 0
        ? Math.round((successfulChecks / totalChecks) * 10000) / 100
        : 0;

    return {
        serverId,
        serverName,
        period,
        totalChecks,
        successfulChecks,
        failedChecks: totalChecks - successfulChecks,
        uptimePercentage,
        avgResponseTime: Math.round(results.avg_response || 0),
        minResponseTime: results.min_response || 0,
        maxResponseTime: results.max_response || 0,
        lastDowntime: lastDowntime?.checked_at,
        currentStreak,
    };
}

function getResponseTimeGraph(
    serverId: string,
    serverName: string,
    period: '1h' | '6h' | '24h' | '7d' | '30d'
): ResponseTimeGraph {
    const startDate = getPeriodStartDate(period);

    // Get monitors for this server
    const monitors = db.query('SELECT id FROM monitors WHERE server_id = ? AND is_active = 1').all(serverId) as { id: string }[];
    const monitorIds = monitors.map(m => m.id);

    if (monitorIds.length === 0) {
        return {
            serverId,
            serverName,
            period,
            dataPoints: [],
            avgResponseTime: 0,
            p95ResponseTime: 0,
            p99ResponseTime: 0,
        };
    }

    // Determine aggregation interval based on period
    let intervalMinutes: number;
    switch (period) {
        case '1h':
            intervalMinutes = 1;
            break;
        case '6h':
            intervalMinutes = 5;
            break;
        case '24h':
            intervalMinutes = 15;
            break;
        case '7d':
            intervalMinutes = 60;
            break;
        case '30d':
            intervalMinutes = 240;
            break;
        default:
            intervalMinutes = 15;
    }

    // Get data points with aggregation
    const placeholders = monitorIds.map(() => '?').join(',');
    const dataPoints = db.query(`
        SELECT 
            strftime('%Y-%m-%d %H:', checked_at) || 
            printf('%02d', (CAST(strftime('%M', checked_at) AS INTEGER) / ${intervalMinutes}) * ${intervalMinutes}) || ':00' as interval_start,
            AVG(response_time_ms) as avg_response,
            MAX(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as has_success,
            MAX(CASE WHEN status != 'success' THEN 1 ELSE 0 END) as has_failure
        FROM monitor_results
        WHERE monitor_id IN (${placeholders})
        AND checked_at >= ?
        AND response_time_ms IS NOT NULL
        GROUP BY interval_start
        ORDER BY interval_start ASC
    `).all(...monitorIds, startDate.toISOString()) as Array<{
        interval_start: string;
        avg_response: number;
        has_success: number;
        has_failure: number;
    }>;

    const formattedDataPoints: ResponseTimeData[] = dataPoints.map(dp => ({
        timestamp: dp.interval_start,
        responseTime: Math.round(dp.avg_response),
        status: dp.has_failure ? (dp.has_success ? 'failure' : 'failure') : 'success',
    }));

    // Get all response times for percentile calculation
    const allResponseTimes = db.query(`
        SELECT response_time_ms
        FROM monitor_results
        WHERE monitor_id IN (${placeholders})
        AND checked_at >= ?
        AND response_time_ms IS NOT NULL
        ORDER BY response_time_ms ASC
    `).all(...monitorIds, startDate.toISOString()) as { response_time_ms: number }[];

    const responseTimes = allResponseTimes.map(r => r.response_time_ms);
    const avgResponseTime = responseTimes.length > 0
        ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
        : 0;

    const p95Index = Math.floor(responseTimes.length * 0.95);
    const p99Index = Math.floor(responseTimes.length * 0.99);
    const p95ResponseTime = responseTimes[p95Index] || 0;
    const p99ResponseTime = responseTimes[p99Index] || 0;

    return {
        serverId,
        serverName,
        period,
        dataPoints: formattedDataPoints,
        avgResponseTime,
        p95ResponseTime,
        p99ResponseTime,
    };
}

export default statisticsRouter;
