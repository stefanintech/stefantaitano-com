import {toISOString, formatDate, formatDateUtc} from './filters/dates.js';
import {markdownFormat} from './filters/markdown-format.js';
import {shuffleArray} from './filters/sort-random.js';
import {sortAlphabetically} from './filters/sort-alphabetic.js';
import {splitlines} from './filters/splitlines.js';
import {striptags} from './filters/striptags.js';
import {slugifyString} from './filters/slugify.js';
import {firstBlock, nbsp} from './filters/feed-text.js';
import {fillDoors, teaser} from './filters/home.js';

export default {
  toISOString,
  formatDate,
  formatDateUtc,
  markdownFormat,
  splitlines,
  striptags,
  shuffleArray,
  sortAlphabetically,
  slugifyString,
  firstBlock,
  nbsp,
  fillDoors,
  teaser
};
