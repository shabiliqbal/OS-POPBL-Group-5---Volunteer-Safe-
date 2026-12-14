/** Local incident queue utilities for demonstrating priority interrupt routing. */

/** Normalized alert shape used by the supervisor incident queue. */
export type IncidentMessage = {
  id: string;
  checkpoint: string;
  severity: 'emergency' | 'warning' | 'info';
  priority: 1 | 2 | 3;
  status: 'open' | 'resolved';
  sourceThread: string;
  message: string;
  createdAt: number;
};

/** Add-on display metadata used to retain the originating Firebase report in the UI. */
export type QueuedIncident = IncidentMessage & {
  reportType?: string;
  reporterName?: string;
  firebaseId?: string;
  isDemo?: boolean;
};

/** Construct and announce the lab's high-priority Checkpoint 2 medical interrupt. */
export function createCheckpoint2Emergency(sequence?: number): IncidentMessage {
  const createdAt = Date.now();
  const id = `demo-cp2-emergency-${sequence ?? createdAt}`;
  const incident: IncidentMessage = {
    id,
    checkpoint: 'Checkpoint 2',
    severity: 'emergency',
    priority: 1,
    status: 'open',
    sourceThread: 'zone-cp2-worker',
    message: 'Medical emergency reported. Dispatch the nearest medical response team immediately.',
    createdAt,
  };

  console.log('[ZONE-CP2]', {
    event: 'emergency_interrupt_enqueued',
    id: incident.id,
    checkpoint: incident.checkpoint,
    sourceThread: incident.sourceThread,
    severity: incident.severity,
    priority: incident.priority,
    createdAt: incident.createdAt,
  });
  return incident;
}

/** Seed an open, low-priority heartbeat so the priority interrupt can be shown from a clean feed. */
export function createRoutineTelemetry(sequence: number): IncidentMessage {
  const createdAt = Date.now() + sequence;
  const incident: IncidentMessage = {
    id: `demo-routine-telemetry-${sequence}`,
    checkpoint: 'Checkpoint 2',
    severity: 'info',
    priority: 3,
    status: 'open',
    sourceThread: 'zone-cp2-telemetry',
    message: `Routine checkpoint heartbeat ${sequence} received.`,
    createdAt,
  };
  console.log('[IPC-QUEUE]', {
    event: 'routine_telemetry_enqueued',
    id: incident.id,
    checkpoint: incident.checkpoint,
    sourceThread: incident.sourceThread,
    priority: incident.priority,
    createdAt: incident.createdAt,
  });
  return incident;
}

/**
 * Keep open alerts ahead of resolved alerts, then order by priority and recency.
 * If an emergency arrives while lower-priority open traffic exists, log the preemption.
 */
export function sortIncidentsByPriority<T extends IncidentMessage>(items: readonly T[], logPreemption = true): T[] {
  const sorted = [...items].sort((left, right) => {
    if (left.status !== right.status) return left.status === 'open' ? -1 : 1;
    if (left.priority !== right.priority) return left.priority - right.priority;
    if (left.createdAt !== right.createdAt) return right.createdAt - left.createdAt;
    return left.id.localeCompare(right.id);
  });

  const emergency = sorted.find((item) => item.status === 'open' && item.severity === 'emergency' && item.priority === 1);
  const preempted = emergency
    ? sorted.filter((item) => item.status === 'open' && item.priority > emergency.priority)
    : [];
  if (logPreemption && emergency && preempted.length > 0) {
    console.log('[IPC-QUEUE]', {
      event: 'priority_preemption',
      interruptId: emergency.id,
      interruptPriority: emergency.priority,
      preemptedIds: preempted.map((item) => item.id),
      preemptedCount: preempted.length,
    });
  }

  return sorted;
}

/** Resolve an injected alert in local state and emit queue/zone telemetry. */
export function resolveIncidentMessage<T extends IncidentMessage>(items: readonly T[], id: string): T[] {
  let resolved: T | undefined;
  const updated = items.map((item) => {
    if (item.id !== id || item.status === 'resolved') return item;
    resolved = { ...item, status: 'resolved' };
    return resolved;
  });

  if (resolved) {
    console.log('[ZONE-CP2]', { event: 'emergency_interrupt_resolved', id: resolved.id, checkpoint: resolved.checkpoint, createdAt: resolved.createdAt });
    console.log('[IPC-QUEUE]', { event: 'incident_resolved', id: resolved.id, priority: resolved.priority, status: resolved.status });
  }
  return updated;
}
