/**
 * tools/showcase/most-owned.js
 * The squad the showcase's Dashboard and Planner screens are captured with.
 */

import { MAX_PER_CLUB, SQUAD_LIMITS, SQUAD_TOTAL } from '../../js/config.js';
import { toTenths } from '../../js/util.js';

/** FPL's starting budget, in tenths of a million: what the squad has to fit. */
export const SQUAD_BUDGET_TENTHS = 1000;

/**
 * A legal 15 of FPL's most-owned players: squad limits, three a club, inside £100.0m. Highest
 * ownership first; a player is passed over when taking him would leave too little for the rest.
 * @param {object[]} players  normaliseSeason players
 * @returns {{ playerIds: number[], bankTenths: number }}
 */
export function mostOwnedSquad(players) {
  const available = players.filter(p => p.status === 'available');
  const cheapest = Object.fromEntries(Object.keys(SQUAD_LIMITS).map(position => [
    position, Math.min(...available.filter(p => p.position === position).map(p => toTenths(p.price))),
  ]));
  const open = { ...SQUAD_LIMITS };
  const perClub = {};
  const playerIds = [];
  let left = SQUAD_BUDGET_TENTHS;
  for (const p of [...available].sort((a, b) => b.ownership - a.ownership)) {
    if (playerIds.length === SQUAD_TOTAL) break;
    if (!open[p.position] || (perClub[p.teamId] ?? 0) >= MAX_PER_CLUB) continue;
    const reserve = Object.entries(open)
      .reduce((sum, [position, n]) => sum + n * cheapest[position], 0) - cheapest[p.position];
    if (toTenths(p.price) + reserve > left) continue;
    playerIds.push(p.id);
    open[p.position]--;
    perClub[p.teamId] = (perClub[p.teamId] ?? 0) + 1;
    left -= toTenths(p.price);
  }
  return { playerIds, bankTenths: left };
}
