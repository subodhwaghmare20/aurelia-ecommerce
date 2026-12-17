import type { Response } from 'express';
import { envConfig } from '../../../config/env.config';
import type { InAppNotificationDto } from '../models/in-app-notification.model';

interface ConnectedClient {
  readonly res: Response;
  readonly heartbeat: ReturnType<typeof setInterval>;
}

const MAX_CONNECTIONS_PER_USER = 5;

class NotificationRealtimeService {
  private readonly connections = new Map<string, Set<ConnectedClient>>();

  public subscribe(userId: string, res: Response): void {
    if (!envConfig.notificationRealtimeEnabled) {
      res.status(204).end();
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const userSet = this.connections.get(userId) ?? new Set<ConnectedClient>();
    if (userSet.size >= MAX_CONNECTIONS_PER_USER) {
      const oldest = userSet.values().next().value;
      if (oldest) {
        this.cleanupClient(userId, oldest);
        oldest.res.end();
      }
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        this.cleanupClient(userId, client);
      }
    }, 25_000);
    heartbeat.unref?.();

    const client: ConnectedClient = { res, heartbeat };
    userSet.add(client);
    this.connections.set(userId, userSet);

    res.write(`event: connected\ndata: ${JSON.stringify({ connected: true })}\n\n`);

    res.on('close', () => {
      this.cleanupClient(userId, client);
    });
  }

  public pushNotificationToUser(userId: string, notification: InAppNotificationDto): void {
    if (!envConfig.notificationRealtimeEnabled) {
      return;
    }
    const clients = this.connections.get(userId);
    if (!clients || clients.size === 0) {
      return;
    }

    const frame = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
    for (const client of clients) {
      try {
        client.res.write(frame);
      } catch {
        this.cleanupClient(userId, client);
      }
    }
  }

  public getActiveSubscriberCount(userId?: string): number {
    if (userId) {
      return this.connections.get(userId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.connections.values()) {
      total += set.size;
    }
    return total;
  }

  public shutdown(): void {
    for (const [userId, set] of this.connections.entries()) {
      for (const client of set) {
        clearInterval(client.heartbeat);
        try {
          client.res.end();
        } catch {
          // Ignore closing stream error during shutdown
        }
      }
      this.connections.delete(userId);
    }
  }

  private cleanupClient(userId: string, client: ConnectedClient): void {
    clearInterval(client.heartbeat);
    const set = this.connections.get(userId);
    if (!set) {
      return;
    }
    set.delete(client);
    if (set.size === 0) {
      this.connections.delete(userId);
    }
  }
}

export const notificationRealtimeService = new NotificationRealtimeService();
