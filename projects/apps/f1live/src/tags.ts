// Where each car's tag goes when it carries a time as well as a name: too wide for one fixed spot per car, so
// every tag takes the nearest free place around its dot. Pure.
export type TagCar = { key: string; x: number; y: number; w: number };
type Rect = readonly [x: number, y: number, w: number, h: number];

export const TAG_H = 14;
const DOT = 7; // half the square kept free around every car
// Directions tried at each distance: beside the car first, as its name is without a time.
const TURNS = [0, 8, 2, 14, 6, 10, 4, 12, 1, 15, 7, 9, 3, 13, 5, 11].map((k) => (k * Math.PI) / 8);
const STEPS = [10, 24, 40, 58, 78, 100, 124, 150];
const ALL = TURNS.length * STEPS.length;

function spot(c: TagCar, slot: number): [number, number] {
  const a = TURNS[slot % TURNS.length], far = STEPS[Math.floor(slot / TURNS.length)];
  const ux = Math.cos(a), uy = Math.sin(a);
  // Distance is to the tag's edge, not its centre, whichever way it goes.
  return [Math.round((c.x + ux * (far + c.w / 2)) * 2) / 2, Math.round((c.y + uy * (far + TAG_H / 2)) * 2) / 2];
}

/**
 * A tag centre per car in a `w` x `h` panel, first come first served, off every dot, other tag and `blocked` area.
 * `slots` remembers each car's place between frames. Tags hold their place first and only then do the others look
 * for one, so a car on the move pushes nobody around; a held tag gives way when another car is well under it, and
 * one far from its car comes back when there is room to spare. With nowhere else to go a tag may cover a
 * `blocked` area; a car with no room even then gets none.
 */
export function placeTags(cars: readonly TagCar[], w: number, h: number, blocked: readonly Rect[], slots: Map<string, number>) {
  const dots = (half: number) => cars.map((c): Rect => [c.x - half, c.y - half, half * 2, half * 2]);
  const around = dots(DOT), under = dots(1), tags: Rect[] = [];
  const out = new Map<string, [number, number]>();
  const clear = (rects: readonly Rect[], l: number, t: number, cw: number, ch: number) =>
    rects.every(([tx, ty, tw, th]) => l >= tx + tw || l + cw <= tx || t >= ty + th || t + ch <= ty);
  const free = (c: TagCar, slot: number, spare: number, avoid: readonly (readonly Rect[])[]) => {
    const [x, y] = spot(c, slot), l = x - c.w / 2 - spare, t = y - TAG_H / 2 - spare, cw = c.w + spare * 2, ch = TAG_H + spare * 2;
    return l >= 0 && t >= 0 && l + cw <= w && t + ch <= h && clear(tags, l, t, cw, ch) && avoid.every((r) => clear(r, l, t, cw, ch));
  };
  const find = (c: TagCar, upto: number, spare: number, avoid: readonly (readonly Rect[])[]) => {
    for (let s = 0; s < upto; s++) if (free(c, s, spare, avoid)) return s;
    return -1;
  };
  const put = (c: TagCar, slot: number) => {
    const [x, y] = spot(c, slot);
    slots.set(c.key, slot);
    tags.push([x - c.w / 2, y - TAG_H / 2, c.w, TAG_H]);
    out.set(c.key, [x, y]);
  };
  const homeless: TagCar[] = [];
  for (const c of cars) {
    const was = slots.get(c.key);
    if (was !== undefined && free(c, was, -1, [under, blocked])) put(c, was); // edges may touch
    else homeless.push(c);
  }
  for (const c of homeless) {
    let slot = find(c, ALL, 2, [around, blocked]); // with elbow room, so it can stay there a while
    if (slot < 0) slot = find(c, ALL, 0, [around, blocked]);
    if (slot < 0) slot = find(c, ALL, 0, [around]);
    if (slot < 0) slots.delete(c.key); else put(c, slot);
  }
  for (const c of cars) { // too far out: back in, next frame, once there is room to spare
    const slot = slots.get(c.key);
    if (slot === undefined || slot < TURNS.length) continue;
    const step = Math.floor(slot / TURNS.length); // the further out, the less it takes to come back
    const closer = find(c, step > 1 ? TURNS.length * (step - 1) : TURNS.length, step > 1 ? 3 : 8, [around, blocked]);
    if (closer >= 0) slots.set(c.key, closer);
  }
  return out;
}
