// Templates: everything is escaped unless it came from html``. No browser APIs, so tests can import it.
export class Markup { constructor(s) { this.s = s; } }
const escape = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const text = v => v instanceof Markup ? v.s : Array.isArray(v) ? v.map(text).join('') : v == null || v === false || v === true ? '' : escape(v);
export const yes = x => String(!!x);
export const html = (parts, ...values) => new Markup(parts.reduce((out, part, i) => out + text(values[i - 1]) + part));
