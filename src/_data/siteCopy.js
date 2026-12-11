// Short copy that changes often. Templates read these keys; edit the strings here, not in the templates.
// An empty string (or empty list) leaves its element out of the page.
import {author} from './meta.js';

export default {
  // Home intro, above the link line and the stream.
  // The two emoji are decorative. They stay in aria-hidden spans, same as other decorative marks.
  intro:
    'Hello friend, I\'m Stefan <span aria-hidden="true">👋🏽</span>. Do you like RuneScape, World of Warcraft, or chess? Let\'s be friends! I\'ve got some blurbs below, so check them out <span aria-hidden="true">🧢</span>',

  // Home link line under the intro, in order.
  linkLine: [
    {label: 'Résumé', url: '/resume/'},
    {label: 'Projects', url: '/projects/'},
    {label: 'GitHub', url: 'https://github.com/stefanintech'},
    {label: 'Email', url: `mailto:${author.email}`}
  ],
  // Visible muted prefix before the link line. Hidden from screen readers; linkLineLabel says it instead.
  linkLinePrefix: 'Hiring?',
  // Screen-reader name for the link line.
  linkLineLabel:
    'Hiring? Résumé, projects, GitHub, and email',

  // The home page paragraph. Each {key} becomes a link to the door with that key in homeDoors.
  homeParagraph:
    "Hello friend, I'm Stefan. I started {chess}, most of {books} go through my ears, and I turn the places I visit into little {places}. I built my kids {sticker}, I {writing} now and then, and I send {letter} on the first Monday of every month. Here's what I'm {now}.",

  // The links in the home paragraph: the words that are underlined, and where they go.
  homeDoors: [
    {key: 'chess', label: 'chess in my late twenties', url: '/chess/'},
    {key: 'books', label: 'my books', url: '/bookshelf/'},
    {key: 'places', label: 'clay scenes', url: '/checkins/'},
    {key: 'sticker', label: 'a sticker machine', url: '/articles/how-i-built-a-sticker-machine/'},
    {key: 'writing', label: 'write things down', url: '/articles/'},
    {key: 'letter', label: 'a letter', url: 'https://buttondown.com/stefantaitano'},
    {key: 'now', label: 'up to now', url: '/now/'}
  ],

  // The button under the home paragraph that opens the list of pages, and its label once open.
  homeMoreOpen: 'Poke around',
  homeMoreClose: 'Close',

  // Lines in that list that don't come from the newest post, check-in, or /now note.
  homeRoomChess: 'Late2TheBoard on Lichess',
  homeRoomBooks: 'Most of these went through my ears',
  homeRoomLetter: 'A short email on the first Monday of every month',

  // <meta name="description"> and og/twitter description for /.
  homeDescription:
    "I'm Stefan, a veteran and software developer. Posts, places I've been, and what I'm up to now.",

  // Optional line under the /checkins/ heading.
  checkinsIntro:
    "Places I've been, turned into little clay scenes. Each one goes up a day after I've left.",

  // Caption under the /checkins/ map.
  checkinsMapCaption:
    "Dots mark the middle of each city, never the exact spot. A small town I've only been to once shows up at the nearest big city. You can browse them by city below.",

  // Link at the end of each /now card on the home stream.
  nowMore:
    "More of what I'm up to"
};
