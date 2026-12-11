const escapeHtml = value =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const ENTITIES = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' '};

/**
 * Turns the home paragraph into HTML. Each `{key}` in `text` becomes a link to
 * the door with that key. Everything is escaped, so mark the result `safe`.
 * A `{key}` with no door fails the build instead of printing braces.
 * @param {string} text
 * @param {{key: string, label: string, url: string}[]} doors
 */
export const fillDoors = (text, doors = []) =>
  escapeHtml(text).replace(/\{([a-z][a-zA-Z]*)\}/g, (_, key) => {
    const door = doors.find(item => item.key === key);
    if (!door) throw new Error(`Home paragraph names {${key}}, but homeDoors has no door with that key.`);
    const rel = /^https?:/.test(door.url) ? ' rel="noopener"' : '';
    return `<a href="${escapeHtml(door.url)}" data-door="${escapeHtml(key)}"${rel}>${escapeHtml(door.label)}</a>`;
  });

/**
 * The first sentence of rendered HTML as plain text, cut at a word break when
 * it runs past `max` characters. Returns unescaped text; let the template escape it.
 */
export const teaser = (html, max = 64) => {
  const text = String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, entity => ENTITIES[entity])
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = (text.match(/^.*?[.!?](?=\s|$)/) || [text])[0].replace(/\.$/, '');
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[,;:]$/, '')}…`;
};
