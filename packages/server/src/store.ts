export type SlotStatus = "empty" | "working" | "done";
export interface Run {
    id: string;
    objective: string;
    slotNames: string[];
    tokens: string[];
    createdAt: number;
}
export interface Slot {
    slot: number;
    name: string;
    status: SlotStatus;
    value: string | null;
    updatedAt: number | null;
}
export type EventKind = "start" | "write" | "read" | "wait" | "wake" | "timeout" | "reject" | "status";
export interface BoardEvent {
    id: number;
    runId: string;
    ts: number;
    kind: EventKind;
    slot: number | null;
    size: number | null;
    value: string | null;
    done: boolean | null;
    bySlot: number | null;
}

export interface Store {
    createRun(run: Run): void;
    getRun(id: string): Run | undefined;
    getSlot(runId: string, slot: number): Slot | undefined;
    listSlots(runId: string): Slot[];
    writeSlot(runId: string, slot: number, value: string, done: boolean, now: number): void;
    logEvent(e: Omit<BoardEvent, "id">): void;
    events(runId: string, afterId?: number): BoardEvent[];
    prune(olderThan: number): void;
}

interface StoredSlot {
    value: string;
    done: boolean;
    updatedAt: number;
}

export function toSlot(name: string, slot: number, stored: StoredSlot | undefined): Slot {
    if (!stored) return { slot, name, status: "empty", value: null, updatedAt: null };
    return { slot, name, status: stored.done ? "done" : "working", value: stored.value, updatedAt: stored.updatedAt };
}

export class MemoryStore implements Store {
    private runs = new Map<string, Run>();
    private slots = new Map<string, Map<number, StoredSlot>>();
    private log: BoardEvent[] = [];
    private nextId = 1;

    public createRun(run: Run): void {
        this.runs.set(run.id, run);
        this.slots.set(run.id, new Map());
    }

    public getRun(id: string): Run | undefined {
        return this.runs.get(id);
    }

    public getSlot(runId: string, slot: number): Slot | undefined {
        const run = this.runs.get(runId);
        if (!run || slot < 0 || slot >= run.slotNames.length) return undefined;
        return toSlot(run.slotNames[slot], slot, this.slots.get(runId)?.get(slot));
    }

    public listSlots(runId: string): Slot[] {
        const run = this.runs.get(runId);
        if (!run) return [];
        return run.slotNames.map((name, i) => toSlot(name, i, this.slots.get(runId)?.get(i)));
    }

    public writeSlot(runId: string, slot: number, value: string, done: boolean, now: number): void {
        this.slots.get(runId)?.set(slot, { value, done, updatedAt: now });
    }

    public logEvent(e: Omit<BoardEvent, "id">): void {
        this.log.push({ ...e, id: this.nextId++ });
    }

    public events(runId: string, afterId = 0): BoardEvent[] {
        return this.log.filter((e) => e.runId === runId && e.id > afterId);
    }

    public prune(olderThan: number): void {
        for (const run of this.runs.values()) {
            if (run.createdAt >= olderThan) continue;
            this.runs.delete(run.id);
            this.slots.delete(run.id);
        }
        this.log = this.log.filter((e) => this.runs.has(e.runId));
    }
}
