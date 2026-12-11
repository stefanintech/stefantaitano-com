export const url = process.env.URL || 'https://stefantaitano.com';
// Extract domain from `url`
export const domain = new URL(url).hostname;
export const siteName = 'Stefan Taitano';
export const siteDescription =
  "Stefan Taitano's site: chess, audiobooks, clay scenes of the places he's been, and posts now and then.";
export const siteType = 'Person'; // schema
export const locale = 'en_EN';
export const lang = 'en';
export const skipContent = 'Skip to content';
export const author = {
  name: 'Stefan Taitano', // i.e. Lene Saile - page / blog author's name. Must be set.
  avatar: '/icon-512x512.png', // path to the author's avatar. In this case just using a favicon.
  email: 'hello@stefantaitano.com', // i.e. hola@lenesaile.com - email of the author
  website: 'https://stefantaitano.com',
  // fediverse: '@lene@front-end.social' // used for highlighting journalism on the fediverse. Can be Mastodon, Flipboard, Threads, WordPress (with the ActivityPub plugin installed), PeerTube, Pixelfed, etc. https://blog.joinmastodon.org/2024/07/highlighting-journalism-on-mastodon/
};
export const creator = {
  name: 'Stefan Taitano', // i.e. Lene Saile - creator's (developer) name.
  email: 'hello@stefantaitano.com',
  website: 'https://stefantaitano.com',
  // social: 'https://front-end.social/@lene'
};
export const pathToSvgLogo = 'src/assets/svg/misc/logo.svg'; // used for favicon generation
export const themeColor = '#B45309'; // used in manifest, for example primary color value
export const themeLight = '#fbf8f3'; // used for meta tag theme-color, if light colors are prefered. best use value set for light bg
export const themeDark = '#19150e'; // used for meta tag theme-color, if dark colors are prefered. matches the dark --bg in site.css
export const opengraph_default = '/assets/og-images/default-preview.png'; // fallback/default meta image
export const opengraph_default_alt =
  'Stefan Taitano. I build systems for a living and escape plans for fun.';
export const blog = {
  // RSS feed
  name: 'Stefan Taitano – Articles',
  description: "Posts about chess, code, things I've built, and life outside the browser.",
  // feed links are looped over in the head. You may add more to the array.
  feedLinks: [
    {
      title: 'Atom Feed',
      url: '/feed.xml',
      type: 'application/atom+xml'
    },
    {
      title: 'JSON Feed',
      url: '/feed.json',
      type: 'application/json'
    }
  ],
  // pagination
  paginationLabel: 'Posts'
};
export const dialog = {
  close: 'Close'
};
export const navigation = {
  ariaTop: 'Main',
  ariaExplore: 'Explore',
  ariaBottom: 'About this site'
};
export const themeSwitch = {
  title: 'Theme',
  light: 'light',
  dark: 'dark'
};
export const greenweb = {
  // https://carbontxt.org/
  disclosures: [],
  services: [{domain: 'netlify.com', serviceType: 'cdn'}]
};
export const tests = {
  pa11y: {
    // keep customPaths empty if you want to test all pages
    customPaths: [
      '/',
      '/now/',
      '/chess/',
      '/articles/',
      '/talks/',
      '/talks/rubyconf-2026/',
      '/talks/rubyconf-2026/slides/',
      '/projects/',
      '/ai/',
      '/bookshelf/',
      '/resume/',
      '/links/',
      '/checkins/',
      '/colophon/',
      '/accessibility/',
      '/privacy/',
      '/articles/how-i-started-moving-off-google/',
      '/articles/military-transition-into-the-servicenow-training-program/'
    ],
    // These paths also run pa11y's built-in axe runner next to htmlcs, for checks htmlcs skips (heading-order).
    // Other pages stay htmlcs-only for now: axe flags existing contrast issues there (see the perf/a11y plan).
    axePaths: [
      '/articles/how-i-started-moving-off-google/',
      '/articles/military-transition-into-the-servicenow-training-program/'
    ],
    globalIgnore: []
  }
};
export const easteregg = true;
