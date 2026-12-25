/**
 * js/showcase/html.js
 * Layer: showcase view helpers. Small pure functions that turn values into markup or words.
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text safe to put in markup or an attribute. */
export const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

export const BAND_LABEL = {
  excellent: 'Excellent', great: 'Great', good: 'Good', neutral: 'Neutral',
  tough: 'Tough', brutal: 'Brutal', extreme: 'Extreme',
};

export const money = millions => `£${millions.toFixed(1)}m`;

/** 1st, 2nd, 3rd, 4th, 11th. */
export function ordinal(n) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const DAY_TIME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
export const dayOf = when => DAY.format(new Date(when));
export const dayAndTimeOf = when => DAY_TIME.format(new Date(when));

/** Both clubs, home side first, whichever side the tag belongs to. */
export function fixtureName(tag) {
  const [home, away] = tag.isHome ? [tag.club, tag.opponent] : [tag.opponent, tag.club];
  return `${home.name} v ${away.name}`;
}

/** The page's ticket: club, opponent, score. Used on the rack and in the top bar. */
export function ticketHTML(tag) {
  return `<span class="tkt__in"><span class="tkt__club">${esc(tag.club.short)}</span>`
    + `<span class="tkt__opp">${esc(tag.opponent.short)} ${tag.isHome ? 'H' : 'A'}</span>`
    + `<span class="tkt__n">${tag.score}</span></span>`;
}

/**
 * A row of radio buttons styled as one control.
 * @param {string} name
 * @param {Array<{ value: string|number, label: string, title?: string }>} options
 * @param {string|number} chosen
 */
export function radiosHTML(name, options, chosen) {
  return options.map(({ value, label, title }) => `<label class="opt"${title ? ` title="${esc(title)}"` : ''}>`
    + `<input type="radio" name="${name}" value="${esc(value)}"${String(value) === String(chosen) ? ' checked' : ''}`
    + `${title ? ` aria-label="${esc(title)}"` : ''}><span>${esc(label)}</span></label>`).join('');
}

/** Write markup only when it differs, so live regions and focus are left alone. */
export function setHTML(el, html) {
  if (el.innerHTML !== html) el.innerHTML = html;
}
