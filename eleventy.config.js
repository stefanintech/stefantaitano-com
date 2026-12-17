import {rapidMarker, renderRapid} from './src/_lib/rapid-render.js';
/**
 * Most adjustments must be made in `./src/_config/*`
 *
 * Hint VS Code for eleventyConfig autocompletion.
 * © Henry Desroches - https://gist.github.com/xdesro/69583b25d281d055cd12b144381123bf
 * @param {import("@11ty/eleventy/src/UserConfig")} eleventyConfig -
 * @returns {Object} -
 */

// register dotenv for process.env.* variables to pickup
import dotenv from 'dotenv';
dotenv.config();

// add yaml support
import yaml from 'js-yaml';

//  config import
import {createRequire} from 'node:module';
import {
  getAllPosts,
  getAllTalks,
  getCheckins,
  getNowEntries,
  nowAnchor,
  showInSitemap
} from './src/_config/collections.js';
import events from './src/_config/events.js';
import {pa11yUrls} from './src/_config/filters/pa11y.js';
import {searchGroups} from './src/_config/filters/search.js';
import {timelineYears} from './src/_config/filters/timeline.js';
import filters from './src/_config/filters.js';
import plugins from './src/_config/plugins.js';
import shortcodes from './src/_config/shortcodes.js';
import {buildCheckinCities, buildCheckinMap, checkinAnchor, loadExclusions} from './src/_config/utils/checkin-map.js';
import {IMAGE_CACHE_DIR, copyCachedImages, trackFilename} from './src/_config/utils/image-cache.js';
import {themeLight} from './src/_data/meta.js';

const require = createRequire(import.meta.url);
const defaultFormatHooks = require('@11ty/eleventy-img/src/global-options.js').defaults.formatHooks;

// JPEG has no alpha. Sharp otherwise composites transparency on black.
// Future check-in images go through this transform, so the fallback stays on the light page background.
const jpegOnLight = async sharpInstance => {
  const meta = await sharpInstance.metadata();
  if (meta.hasAlpha) sharpInstance.flatten({background: themeLight});
  return sharpInstance.jpeg({quality: 80}).toBuffer();
};

export default async function (eleventyConfig) {
  // --------------------- Events: before build
  eleventyConfig.on('eleventy.before', async () => {
    // Fails a production build without CHECKIN_MAP_EXCLUDE, even when no page asks for the city list.
    if (process.env.CONTEXT === 'production') loadExclusions();
    await events.buildAllCss();
    await events.buildAllJs();
  });

  // --------------------- custom wtach targets
  eleventyConfig.addWatchTarget('./src/assets/**/*.{css,js,svg,png,jpeg}');
  eleventyConfig.addWatchTarget('./src/_includes/**/*.{webc}');

  // --------------------- layout aliases
  eleventyConfig.addLayoutAlias('base', 'rasa.njk');
  eleventyConfig.addLayoutAlias('page', 'rasa-page.njk');
  eleventyConfig.addLayoutAlias('post', 'rasa-post.njk');

  //	---------------------  Collections
  eleventyConfig.addCollection('allPosts', getAllPosts);
  eleventyConfig.addCollection('allTalks', getAllTalks);
  eleventyConfig.addCollection('nowEntries', getNowEntries);
  eleventyConfig.addCollection('checkins', getCheckins);
  eleventyConfig.addCollection('showInSitemap', showInSitemap);

  // ---------------------  Plugins
  eleventyConfig.addPlugin(plugins.htmlConfig);
  eleventyConfig.addPlugin(plugins.drafts);

  eleventyConfig.addPlugin(plugins.EleventyRenderPlugin);
  eleventyConfig.addPlugin(plugins.rss);
  eleventyConfig.addPlugin(plugins.syntaxHighlight);

  eleventyConfig.addPlugin(plugins.webc, {
    components: ['./src/_includes/webc/**/*.webc'],
    useTransform: true
  });

  eleventyConfig.addPlugin(plugins.eleventyImageTransformPlugin, {
    formats: ['avif', 'webp', 'jpeg'],
    widths: [400, 800, 1200, 'auto'],
    svgShortCircuit: true,
    // Included in the output hash so a background change doesn't reuse a cached JPEG.
    sharpJpegOptions: {quality: 80},
    formatHooks: {
      ...defaultFormatHooks,
      jpeg: jpegOnLight
    },
    // Written to the cache and copied to dist/img/ after the build (src/_config/utils/image-cache.js).
    urlPath: '/img/',
    outputDir: IMAGE_CACHE_DIR,
    filenameFormat: trackFilename(),
    htmlOptions: {
      imgAttributes: {
        loading: 'lazy',
        decoding: 'async'
      },
      pictureAttributes: {}
    }
  });

  // ---------------------  bundle
  eleventyConfig.addBundle('css', {hoist: true});

  // 	--------------------- Library and Data
  eleventyConfig.setLibrary('md', plugins.markdownLib);
  eleventyConfig.addDataExtension('yaml', contents => yaml.load(contents));

  // --------------------- Filters
  eleventyConfig.addFilter('rapidMarker', rapidMarker);
  eleventyConfig.addFilter('renderRapid', renderRapid);
  eleventyConfig.addFilter('toIsoString', filters.toISOString);
  eleventyConfig.addFilter('formatDate', filters.formatDate);
  eleventyConfig.addFilter('formatDateUtc', filters.formatDateUtc);
  eleventyConfig.addFilter('nowAnchor', nowAnchor);
  eleventyConfig.addFilter('searchGroups', searchGroups);
  eleventyConfig.addFilter('timelineYears', timelineYears);
  eleventyConfig.addFilter('markdownFormat', filters.markdownFormat);
  eleventyConfig.addFilter('splitlines', filters.splitlines);
  eleventyConfig.addFilter('striptags', filters.striptags);
  eleventyConfig.addFilter('shuffle', filters.shuffleArray);
  eleventyConfig.addFilter('alphabetic', filters.sortAlphabetically);
  eleventyConfig.addFilter('slugify', filters.slugifyString);
  eleventyConfig.addFilter('firstBlock', filters.firstBlock);
  eleventyConfig.addFilter('nbsp', filters.nbsp);
  eleventyConfig.addFilter('fillDoors', filters.fillDoors);
  eleventyConfig.addFilter('teaser', filters.teaser);
  eleventyConfig.addFilter('checkinAnchor', checkinAnchor);
  eleventyConfig.addFilter('checkinCities', (checkins, centroids) =>
    buildCheckinCities(checkins, {centroids, exclusions: loadExclusions()})
  );
  eleventyConfig.addFilter('checkinMap', (cities, centroids, outline) => buildCheckinMap(cities, {centroids, outline}));

  // --------------------- Shortcodes
  eleventyConfig.addShortcode('svg', shortcodes.svgShortcode);
  eleventyConfig.addShortcode('image', shortcodes.imageShortcode);
  eleventyConfig.addShortcode('imageKeys', shortcodes.imageKeysShortcode);
  eleventyConfig.addShortcode('year', () => `${new Date().getFullYear()}`);

  // --------------------- Events: after build
  eleventyConfig.on('eleventy.after', events.svgToPng);
  eleventyConfig.on('eleventy.after', copyCachedImages);

  // --------------------- Passthrough File Copy

  // -- same path
  ['src/assets/fonts/', 'src/assets/images/template', 'src/assets/images/stefan.png', 'src/assets/og-images'].forEach(path =>
    eleventyConfig.addPassthroughCopy(path)
  );

  eleventyConfig.addPassthroughCopy({
    // -- to root
    'src/assets/images/favicon/': '/',
    'src/assets/images/stefan.png': 'assets/images/stefan.png',

    // -- resume PDF at stable public URL
    'src/assets/documents/stefan-taitano-resume.pdf': 'resume/stefan-taitano-resume.pdf',

    // -- interactive RubyConf presentation at a stable public URL
    'src/assets/talks/rubyconf-2026/slides/': 'talks/rubyconf-2026/slides/',

    // -- vendored browser scripts (prebuilt, with their license files)
    'src/assets/scripts/vendor/': 'assets/scripts/vendor/',

    // -- node_modules
    'node_modules/lite-youtube-embed/src/lite-yt-embed.{css,js}': `assets/components/`
  });

  // ----------------------  ignore test files
  eleventyConfig.ignores.add('src/assets/talks/**/*.html');

  if (process.env.ELEVENTY_ENV != 'test') {
    eleventyConfig.ignores.add('src/common/pa11y.njk');
  } else {
    eleventyConfig.addFilter('pa11yUrls', pa11yUrls);
  }

  // Local --serve has no Netlify functions runtime. Proxy the status
  // function so the header script can hit the same path as production.
  eleventyConfig.setServerOptions({
    middleware: [
      async (req, res, next) => {
        if (req.url.split('?')[0] !== '/.netlify/functions/lichess-status') {
          next();
          return;
        }

        const mocks = {
          playing: {
            online: true,
            playing: true,
            gameId: 'lUktyqJt',
            detail: '15+10 vs opponent (940)'
          },
          online: {online: true, playing: false, gameId: null}
        };
        const mock = mocks[process.env.LICHESS_STATUS_MOCK];
        if (mock) {
          res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
          res.end(JSON.stringify(mock));
          return;
        }

        try {
          const {handler} = await import(new URL('./netlify/functions/lichess-status.js', import.meta.url).href);
          const result = await handler();
          res.writeHead(result.statusCode, result.headers);
          res.end(result.body);
        } catch (error) {
          console.error('[lichess-status] local proxy failed', error);
          res.writeHead(502, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
          res.end(JSON.stringify({online: false, playing: false, gameId: null}));
        }
      }
    ]
  });

  // --------------------- general config
  return {
    markdownTemplateEngine: 'njk',

    dir: {
      output: 'dist',
      input: 'src',
      includes: '_includes',
      layouts: '_layouts'
    }
  };
}
