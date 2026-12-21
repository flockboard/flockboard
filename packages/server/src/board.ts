import { randomBytes, randomInt } from "node:crypto";
import type { BoardEvent, EventKind, Run, Slot, Store } from "./store.js";

export interface Board {
    store: Store;
    ttlMs: number;
}

export interface Result {
    text: string;
    isError?: boolean;
    data: Record<string, unknown>;
}

export const MAX_VALUE = 100_000;
export const SLOT_NAME = /^[a-z0-9-]{1,40}$/;
const POLL_MS = 250;

function fail(text: string): Result {
    return { text, isError: true, data: { error: text } };
}

function runId(): string {
    let id = "";
    for (let i = 0; i < 6; i++) id += randomInt(36).toString(36);
    return `r_${id}`;
}

function token(): string {
    return `t_${randomBytes(18).toString("base64url")}`;
}

export function age(ms: number, now: number): string {
    const s = Math.max(0, Math.floor((now - ms) / 1000));
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
}

function log(
    b: Board,
    runId: string,
    kind: EventKind,
    slot: number | null,
    size: number | null,
    extra: Partial<Pick<BoardEvent, "value" | "done" | "bySlot">> = {},
): void {
    b.store.logEvent({ runId, ts: Date.now(), kind, slot, size, value: null, done: null, bySlot: null, ...extra });
}

/** The caller's own slot, if it is a valid slot of this run; anything else is ignored. */
function callerSlot(run: Run, bySlot: number | undefined): number | null {
    const ok = bySlot !== undefined && Number.isInteger(bySlot) && bySlot >= 0 && bySlot < run.slotNames.length;
    return ok ? bySlot : null;
}

function liveRun(b: Board, id: string): Run | undefined {
    const run = b.store.getRun(id);
    if (!run || run.createdAt < Date.now() - b.ttlMs) return undefined;
    return run;
}

type Lookup = { run: Run; slot: Slot } | { error: Result };

function lookup(b: Board, id: string, slot: number): Lookup {
    const run = liveRun(b, id);
    if (!run) return { error: fail(`Unknown or expired run: ${id}.`) };
    const s = Number.isInteger(slot) ? b.store.getSlot(id, slot) : undefined;
    if (!s) return { error: fail(`Slot ${slot} is out of range: run ${id} has slots 0..${run.slotNames.length - 1}.`) };
    return { run, slot: s };
}

function readResult(s: Slot, now: number): Result {
    const data = { slot: s.slot, name: s.name, status: s.status, value: s.value, updated_at: s.updatedAt };
    if (s.value === null || s.updatedAt === null) {
        return { text: `Slot ${s.slot} (${s.name}) has no value yet. Continue your own work and check again later.`, data };
    }
    return { text: `slot ${s.slot} (${s.name}) [${s.status}, updated ${age(s.updatedAt, now)}]\n${s.value}`, data };
}

export function start(b: Board, objective: string, slots: string[]): Result {
    if (objective.length < 1 || objective.length > 2000) return fail("objective must be 1..2000 characters.");
    if (slots.length < 1 || slots.length > 16) return fail("slots must list 1..16 names.");
    const bad = slots.find((n) => !SLOT_NAME.test(n));
    if (bad !== undefined) return fail(`Invalid slot name "${bad}": use 1..40 chars of [a-z0-9-].`);
    const dup = slots.find((n, i) => n === "plan" || slots.indexOf(n) !== i);
    if (dup !== undefined) return fail(`Duplicate slot name "${dup}": names must be unique and "plan" is reserved for slot 0.`);

    const now = Date.now();
    b.store.prune(now - b.ttlMs);
    const names = ["plan", ...slots];
    const run: Run = { id: runId(), objective, slotNames: names, tokens: names.map(token), createdAt: now };
    b.store.createRun(run);
    log(b, run.id, "start", null, null);

    const width = Math.max(...names.map((n) => n.length)) + 3;
    const lines = names.map((n, i) => `slot ${i} ${n.padEnd(width)}token: ${run.tokens[i]}`);
    const text = [
        `run_id: ${run.id}`,
        ...lines,
        "Write the plan to slot 0 now. Give each agent the run_id, its slot number and its token. Never share one slot's token with another agent.",
    ].join("\n");
    return {
        text,
        data: { run_id: run.id, objective, slots: names.map((name, i) => ({ slot: i, name, token: run.tokens[i] })) },
    };
}

export function write(b: Board, id: string, slot: number, value: string, tok: string, done = false): Result {
    const found = lookup(b, id, slot);
    if ("error" in found) return found.error;
    const { run, slot: s } = found;
    if (run.tokens[slot] !== tok) {
        log(b, id, "reject", slot, value.length);
        return fail(`Write rejected: this token does not own slot ${slot} (${s.name}).`);
    }
    if (value.length > MAX_VALUE) return fail(`Value too long: ${value.length} chars, max ${MAX_VALUE}.`);

    b.store.writeSlot(id, slot, value, done, Date.now());
    log(b, id, "write", slot, value.length, { value, done });
    const status = done ? "done" : "working";
    const saved = `Saved slot ${slot} (${s.name}): ${value.length} chars, status ${status}.`;
    const unread = unreadSiblings(b, run, slot);
    const list = unread.map((n) => `${n} (${run.slotNames[n]})`).join(", ");
    const nudge = unread.length === 0
        ? ""
        : done
          ? `\nYou marked done without reading: ${list}. Read them now; if they overlap with yours, write again without the overlap.`
          : `\nSiblings with news you have not read: ${list}. board_read them with by_slot=${slot} before your final write; drop anything they already cover.`;
    return {
        text: saved + nudge,
        data: { slot, name: s.name, status, size: value.length, unread_siblings: unread },
    };
}

/**
 * Agent slots (1..N, not `self`) that have a value whose latest write `self` has not read since
 * (a `read`, or a `wait` that ended in `wake`, with by_slot = self). Slot 0 gets none.
 * ponytail: one full events() scan per write; fine for boards of <=16 slots and short runs,
 * track a per-(reader, slot) cursor if event logs get large.
 */
function unreadSiblings(b: Board, run: Run, self: number): number[] {
    if (self === 0) return [];
    const lastWrite = new Map<number, number>();
    const lastRead = new Map<number, number>();
    for (const e of b.store.events(run.id)) {
        if (e.slot === null) continue;
        if (e.kind === "write") lastWrite.set(e.slot, e.id);
        else if ((e.kind === "read" || e.kind === "wake") && e.bySlot === self) lastRead.set(e.slot, e.id);
    }
    const out: number[] = [];
    for (let n = 1; n < run.slotNames.length; n++) {
        const w = lastWrite.get(n);
        if (n !== self && w !== undefined && (lastRead.get(n) ?? 0) < w) out.push(n);
    }
    return out;
}

export function read(b: Board, id: string, slot: number, bySlot?: number): Result {
    const found = lookup(b, id, slot);
    if ("error" in found) return found.error;
    log(b, id, "read", slot, found.slot.value?.length ?? null, { bySlot: callerSlot(found.run, bySlot) });
    return readResult(found.slot, Date.now());
}

export function status(b: Board, id: string, bySlot?: number): Result {
    const run = liveRun(b, id);
    if (!run) return fail(`Unknown or expired run: ${id}.`);
    log(b, id, "status", null, null, { bySlot: callerSlot(run, bySlot) });
    const now = Date.now();
    const slots = b.store.listSlots(id);
    const nameW = Math.max(...slots.map((s) => s.name.length)) + 2;
    const sizeW = Math.max(...slots.map((s) => `${s.value?.length ?? 0} chars`.length)) + 2;
    const lines = slots.map((s) => {
        const head = `${s.slot} ${s.name.padEnd(nameW)}`;
        if (s.value === null || s.updatedAt === null) return `${head}empty`;
        return `${head}${s.status.padEnd(9)}${`${s.value.length} chars`.padEnd(sizeW)}updated ${age(s.updatedAt, now)}`;
    });
    return {
        text: [`run ${id}: ${run.objective}`, ...lines].join("\n"),
        data: {
            run_id: id,
            objective: run.objective,
            slots: slots.map((s) => ({
                slot: s.slot,
                name: s.name,
                status: s.status,
                size: s.value?.length ?? 0,
                updated_at: s.updatedAt,
            })),
        },
    };
}

export async function wait(
    b: Board,
    id: string,
    slot: number,
    until: "written" | "done" = "written",
    timeoutS = 30,
    bySlot?: number,
): Promise<Result> {
    const first = lookup(b, id, slot);
    if ("error" in first) return first.error;
    if (!Number.isInteger(timeoutS) || timeoutS < 1 || timeoutS > 120) return fail("timeout_s must be 1..120.");
    const by = { bySlot: callerSlot(first.run, bySlot) };
    log(b, id, "wait", slot, null, by);

    const started = Date.now();
    const deadline = started + timeoutS * 1000;
    let s = first.slot;
    for (;;) {
        if (until === "done" ? s.status === "done" : s.status !== "empty") {
            log(b, id, "wake", slot, Date.now() - started, by);
            const r = readResult(s, Date.now());
            return { ...r, data: { ...r.data, timed_out: false } };
        }
        const left = deadline - Date.now();
        if (left <= 0) break;
        await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_MS, left)));
        const next = b.store.getSlot(id, slot);
        if (!next) return fail(`Unknown or expired run: ${id}.`);
        s = next;
    }
    log(b, id, "timeout", slot, Date.now() - started, by);
    const r = readResult(s, Date.now());
    return {
        text: `Slot ${slot} (${s.name}) is still ${s.status} after ${timeoutS}s. Continue your own work and check again later.`,
        data: { ...r.data, timed_out: true },
    };
}
