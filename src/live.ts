import type { Request, Response } from 'express';

/**
 * Tells open pages at once that something changed, over Server-Sent Events. A signal carries no data: the page then asks
 * for the news through the usual, checked route. So a lost signal costs a few seconds, never a message, and nothing private is in the stream.
 */
export class Hub {
  private rooms = new Map<string, Set<Response>>();
  private due = new Map<string, NodeJS.Timeout>();
  private pulse: NodeJS.Timeout | null = null;
  private closed = false;
  /** Free hosting has little memory, so the number of open lines is limited. A page that gets none keeps asking on its own. */
  private readonly most: number; private readonly mostPerRoom: number; private readonly waitMs = 40;
  constructor(most = 400, mostPerRoom = 40) { this.most = most; this.mostPerRoom = mostPerRoom; }
  get listeners() { let n = 0; for (const r of this.rooms.values()) n += r.size; return n; }

  /** False when there is no room for another listener. */
  join(room: string, req: Request, res: Response): boolean {
    const here = this.rooms.get(room) ?? new Set<Response>();
    if (this.closed || this.listeners >= this.most || here.size >= this.mostPerRoom) return false;
    res.status(200).set({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
    res.flushHeaders(); res.write('retry: 3000\nevent: change\ndata: 1\n\n'); // the first signal fills the gap since the page last asked
    here.add(res); this.rooms.set(room, here);
    this.pulse ??= setInterval(() => this.beat(), 20_000).unref();
    const leave = () => { here.delete(res); if (!here.size && this.rooms.get(room) === here) this.rooms.delete(room); };
    req.on('close', leave); res.on('close', leave); res.on('error', leave);
    return true;
  }
  /** Several changes in one moment become one signal. */
  changed(room: string) {
    if (this.due.has(room) || !this.rooms.has(room)) return;
    this.due.set(room, setTimeout(() => { this.due.delete(room); this.write(room, 'event: change\ndata: 1\n\n'); }, this.waitMs).unref());
  }
  private write(room: string, text: string) {
    for (const res of this.rooms.get(room) ?? []) if (res.writableLength > 16_384) res.destroy(); else res.write(text); // a line nobody reads would fill the memory
  }
  /** Hosts close a line that stays silent. */
  private beat() { for (const room of [...this.rooms.keys()]) this.write(room, ': still here\n\n'); if (!this.rooms.size && this.pulse) { clearInterval(this.pulse); this.pulse = null; } }
  /** Ends every line, so that a stopping server does not wait for them. The pages connect to the next one. */
  close() {
    this.closed = true; if (this.pulse) clearInterval(this.pulse); for (const t of this.due.values()) clearTimeout(t); this.due.clear();
    for (const room of [...this.rooms.values()]) for (const res of [...room]) res.end();
    this.rooms.clear();
  }
}
