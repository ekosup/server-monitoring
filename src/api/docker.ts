import { Hono } from 'hono';
import { db } from '../db';
import { dockerManager } from '../core/docker-manager';
import type { Server, JumpServer, ServerEnvironment } from '../types';

const docker = new Hono();

/**
 * Helper: Get server and its jump server
 */
function getServerWithJump(serverId: string): { server: Server; jumpServer: JumpServer | null } | null {
    const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId) as Server | undefined;
    if (!server) return null;

    let jumpServer: JumpServer | null = null;
    if (server.jump_server_id) {
        jumpServer = db.prepare('SELECT * FROM jump_servers WHERE id = ?').get(server.jump_server_id) as JumpServer;
    }

    return { server, jumpServer };
}

/**
 * Helper: Check if action on production server requires confirmation
 */
function requiresProductionConfirmation(server: Server, confirmProduction: boolean): { blocked: boolean; error?: string } {
    if (server.environment === 'production' && !confirmProduction) {
        return {
            blocked: true,
            error: 'This is a PRODUCTION server. Please confirm by setting confirmProduction=true'
        };
    }
    return { blocked: false };
}

// ============================================
// Container Endpoints
// ============================================

/**
 * GET /api/servers/:serverId/docker/containers
 * List all containers on a server
 */
docker.get('/:serverId/docker/containers', async (c) => {
    const serverId = c.req.param('serverId');
    const all = c.req.query('all') !== 'false'; // default true

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const result = await dockerManager.listContainers(data.server, data.jumpServer, all);

    if (!result.success) {
        return c.json({ error: result.error }, 500);
    }

    return c.json(result.containers);
});

/**
 * GET /api/servers/:serverId/docker/containers/:containerId
 * Get container details
 */
docker.get('/:serverId/docker/containers/:containerId', async (c) => {
    const serverId = c.req.param('serverId');
    const containerId = c.req.param('containerId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const result = await dockerManager.inspectContainer(data.server, data.jumpServer, containerId);

    if (!result.success) {
        return c.json({ error: result.error }, 500);
    }

    return c.json(result.data);
});

/**
 * POST /api/servers/:serverId/docker/containers/:containerId/start
 * Start a container
 */
docker.post('/:serverId/docker/containers/:containerId/start', async (c) => {
    const serverId = c.req.param('serverId');
    const containerId = c.req.param('containerId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    // Check production confirmation
    const body = await c.req.json().catch(() => ({}));
    const prodCheck = requiresProductionConfirmation(data.server, body.confirmProduction);
    if (prodCheck.blocked) {
        return c.json({ success: false, error: prodCheck.error, requiresConfirmation: true, environment: data.server.environment }, 403);
    }

    const result = await dockerManager.startContainer(data.server, data.jumpServer, containerId);

    if (!result.success) {
        return c.json({ success: false, error: result.error }, 500);
    }

    return c.json({ success: true, message: `Container ${containerId} started` });
});

/**
 * POST /api/servers/:serverId/docker/containers/:containerId/stop
 * Stop a container
 */
docker.post('/:serverId/docker/containers/:containerId/stop', async (c) => {
    const serverId = c.req.param('serverId');
    const containerId = c.req.param('containerId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    // Check production confirmation
    const body = await c.req.json().catch(() => ({}));
    const prodCheck = requiresProductionConfirmation(data.server, body.confirmProduction);
    if (prodCheck.blocked) {
        return c.json({ success: false, error: prodCheck.error, requiresConfirmation: true, environment: data.server.environment }, 403);
    }

    const result = await dockerManager.stopContainer(data.server, data.jumpServer, containerId);

    if (!result.success) {
        return c.json({ success: false, error: result.error }, 500);
    }

    return c.json({ success: true, message: `Container ${containerId} stopped` });
});

/**
 * POST /api/servers/:serverId/docker/containers/:containerId/restart
 * Restart a container
 */
docker.post('/:serverId/docker/containers/:containerId/restart', async (c) => {
    const serverId = c.req.param('serverId');
    const containerId = c.req.param('containerId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    // Check production confirmation
    const body = await c.req.json().catch(() => ({}));
    const prodCheck = requiresProductionConfirmation(data.server, body.confirmProduction);
    if (prodCheck.blocked) {
        return c.json({ success: false, error: prodCheck.error, requiresConfirmation: true, environment: data.server.environment }, 403);
    }

    const result = await dockerManager.restartContainer(data.server, data.jumpServer, containerId);

    if (!result.success) {
        return c.json({ success: false, error: result.error }, 500);
    }

    return c.json({ success: true, message: `Container ${containerId} restarted` });
});

/**
 * GET /api/servers/:serverId/docker/containers/:containerId/logs
 * Get container logs
 */
docker.get('/:serverId/docker/containers/:containerId/logs', async (c) => {
    const serverId = c.req.param('serverId');
    const containerId = c.req.param('containerId');
    const tail = parseInt(c.req.query('tail') || '100');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const result = await dockerManager.getContainerLogs(data.server, data.jumpServer, containerId, tail);

    if (!result.success) {
        return c.json({ error: result.error }, 500);
    }

    return c.json({ logs: result.logs });
});

/**
 * GET /api/servers/:serverId/docker/containers/:containerId/stats
 * Get container stats
 */
docker.get('/:serverId/docker/containers/:containerId/stats', async (c) => {
    const serverId = c.req.param('serverId');
    const containerId = c.req.param('containerId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const result = await dockerManager.getContainerStats(data.server, data.jumpServer, containerId);

    if (!result.success) {
        return c.json({ error: result.error }, 500);
    }

    return c.json(result.stats[0] || null);
});

/**
 * GET /api/servers/:serverId/docker/containers/:containerId/top
 * Get container processes
 */
docker.get('/:serverId/docker/containers/:containerId/top', async (c) => {
    const serverId = c.req.param('serverId');
    const containerId = c.req.param('containerId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const result = await dockerManager.getContainerTop(data.server, data.jumpServer, containerId);

    if (!result.success) {
        return c.json({ error: result.error }, 500);
    }

    return c.json({ processes: result.processes });
});

// ============================================
// Stats Endpoints
// ============================================

/**
 * GET /api/servers/:serverId/docker/stats
 * Get stats for all containers
 */
docker.get('/:serverId/docker/stats', async (c) => {
    const serverId = c.req.param('serverId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const result = await dockerManager.getContainerStats(data.server, data.jumpServer);

    if (!result.success) {
        return c.json({ error: result.error }, 500);
    }

    return c.json(result.stats);
});

// ============================================
// Image Endpoints
// ============================================

/**
 * GET /api/servers/:serverId/docker/images
 * List all images on a server
 */
docker.get('/:serverId/docker/images', async (c) => {
    const serverId = c.req.param('serverId');

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const result = await dockerManager.listImages(data.server, data.jumpServer);

    if (!result.success) {
        return c.json({ error: result.error }, 500);
    }

    return c.json(result.images);
});

// ============================================
// Docker Compose Endpoints
// ============================================

/**
 * POST /api/servers/:serverId/docker/compose/up
 * Run docker compose up
 */
docker.post('/:serverId/docker/compose/up', async (c) => {
    const serverId = c.req.param('serverId');
    const body = await c.req.json<{ path: string; detach?: boolean; confirmProduction?: boolean }>();

    if (!body.path) {
        return c.json({ error: 'Compose path is required' }, 400);
    }

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    // Check production confirmation
    const prodCheck = requiresProductionConfirmation(data.server, body.confirmProduction || false);
    if (prodCheck.blocked) {
        return c.json({ success: false, error: prodCheck.error, requiresConfirmation: true, environment: data.server.environment }, 403);
    }

    const result = await dockerManager.composeUp(
        data.server,
        data.jumpServer,
        body.path,
        body.detach !== false
    );

    if (!result.success) {
        return c.json({ success: false, error: result.error }, 500);
    }

    return c.json({ success: true, output: result.output });
});

/**
 * POST /api/servers/:serverId/docker/compose/down
 * Run docker compose down
 */
docker.post('/:serverId/docker/compose/down', async (c) => {
    const serverId = c.req.param('serverId');
    const body = await c.req.json<{ path: string; confirmProduction?: boolean }>();

    if (!body.path) {
        return c.json({ error: 'Compose path is required' }, 400);
    }

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    // Check production confirmation
    const prodCheck = requiresProductionConfirmation(data.server, body.confirmProduction || false);
    if (prodCheck.blocked) {
        return c.json({ success: false, error: prodCheck.error, requiresConfirmation: true, environment: data.server.environment }, 403);
    }

    const result = await dockerManager.composeDown(data.server, data.jumpServer, body.path);

    if (!result.success) {
        return c.json({ success: false, error: result.error }, 500);
    }

    return c.json({ success: true, output: result.output });
});

/**
 * POST /api/servers/:serverId/docker/compose/restart
 * Run docker compose restart
 */
docker.post('/:serverId/docker/compose/restart', async (c) => {
    const serverId = c.req.param('serverId');
    const body = await c.req.json<{ path: string; service?: string; confirmProduction?: boolean }>();

    if (!body.path) {
        return c.json({ error: 'Compose path is required' }, 400);
    }

    const data = getServerWithJump(serverId);
    if (!data) {
        return c.json({ error: 'Server not found' }, 404);
    }

    // Check production confirmation
    const prodCheck = requiresProductionConfirmation(data.server, body.confirmProduction || false);
    if (prodCheck.blocked) {
        return c.json({ success: false, error: prodCheck.error, requiresConfirmation: true, environment: data.server.environment }, 403);
    }

    const result = await dockerManager.composeRestart(
        data.server,
        data.jumpServer,
        body.path,
        body.service
    );

    if (!result.success) {
        return c.json({ success: false, error: result.error }, 500);
    }

    return c.json({ success: true, output: result.output });
});

// ============================================
// Audit Endpoints
// ============================================

/**
 * GET /api/servers/:serverId/docker/audit
 * Get docker command audit logs
 */
docker.get('/:serverId/docker/audit', async (c) => {
    const serverId = c.req.param('serverId');
    const limit = parseInt(c.req.query('limit') || '50');

    const server = db.prepare('SELECT id FROM servers WHERE id = ?').get(serverId);
    if (!server) {
        return c.json({ error: 'Server not found' }, 404);
    }

    const logs = dockerManager.getAuditLogs(serverId, limit);
    return c.json(logs);
});

export default docker;
