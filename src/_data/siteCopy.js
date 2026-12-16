// Short copy that changes often. Templates read these keys; edit the strings here, not in the templates.
// An empty string (or empty list) leaves its element out of the page.

export default {
  // The home page paragraph. Each {key} becomes a link to the door with that key in homeDoors.
  homeGreeting: "Hello friend, I'm",
  homeName: 'Stefan.',
  homeParagraph:
    "I built a {sticker} you can talk to, and I turn the places I visit into little {places}. I write software for a living, started playing {chess} in my late twenties, and most of {books} go through my ears. I {writing} now and then and send {letter} on the first Monday of every month. Here's what I'm {now}.",

  // The links in the home paragraph: the words that are underlined, and where they go.
  homeDoors: [
    {key: 'sticker', label: 'sticker machine', url: '/projects/#sticker-machine'},
    {key: 'places', label: 'clay scenes', url: '/checkins/'},
    {key: 'chess', label: 'chess', url: '/chess/'},
    {key: 'books', label: 'my books', url: '/bookshelf/'},
    {key: 'writing', label: 'write things down', url: '/articles/'},
    {key: 'letter', label: 'a letter', url: 'https://buttondown.com/stefantaitano/archive/field-notes-003-a-week-in-alaska-my-own-assistant/'},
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
    "I'm Stefan. Chess, audiobooks, little clay scenes of places I've been, and what I'm up to now.",

  // Optional line under the /checkins/ heading.
  checkinsIntro:
    "Places I've been, turned into little clay scenes. I never post them the same day.",

  // Caption under the /checkins/ map.
  checkinsMapCaption:
    "Dots mark the middle of each city, never the exact spot. A small town I've only been to once shows up at the nearest big city. You can browse them by city below."
};
