/**
 * js/modules/counterNotice.js
 * Layer: module helper (pure). No DOM, no store access - the caller passes the
 * manifest in, so it is unit-testable (CONVENTIONS §3.3).
 *
 * The bar is SWITCHED OFF: matchup.js has its call commented out, because this
 * data is our own static files and should always load. It is kept for the day it
 * does not.
 *
 * Two lines around the Matchup page's Counter-matchups:
 *   - a bright-red bar ABOVE them while their data cannot be loaded, so the
 *     blanks say why instead of leaving a silent gap;
 *   - a muted source line UNDER them once it has loaded.
 *
 * Driven by DATA STATE, not a flag, so the bar removes itself on recovery: the
 * input is store.getCounterIndex(), the counter-data manifest (api.js
 * fetchCounterIndex), which is null exactly when it failed to load.
 *
 * Styled by `.alert` and `.src-note` in css/matchup.css.
 */

/**
 * @param {object|null} index  store.getCounterIndex()
 * @returns {string}  the bar's HTML, or '' when the data loaded
 */
export function counterNoticeHTML(index) {
  if (index) return '';
  return '<div class="alert" role="note">'
    + '<span class="alert__i" aria-hidden="true">!</span>'
    + '<p><b>Counter-matchup data is unavailable</b> - the shot data could not be loaded. Try again later.</p>'
    + '</div>';
}

/**
 * @param {object|null} index  store.getCounterIndex()
 * @returns {string}  the source line's HTML, or '' without data
 */
export function counterSourceHTML(index) {
  if (!index) return '';
  const built = Date.parse(index.generatedAt);
  const date = Number.isNaN(built) ? '' : `, updated ${new Date(built).toLocaleDateString('en-GB',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;
  const provisional = index.constants?.provisional ? ' · calibration provisional' : '';
  return `<p class="src-note">Shot data: FotMob (Opta xG)${date}${provisional}</p>`;
}
