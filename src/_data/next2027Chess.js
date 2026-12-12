// Featured-game board for the homepage preview and Lichess card.
// The position is computed at build from the study chapter PGN.
// If that fetch fails, the committed snapshot is used so the build still finishes.
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {boardSquares, buildFeatured} from './chessSan.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const study = JSON.parse(readFileSync(path.join(dir, 'study.json'), 'utf8'));
const snapshot = JSON.parse(readFileSync(path.join(dir, 'next2027ChessSnapshot.json'), 'utf8'));

function resultWords(result) {
  if (result === '1-0') return 'White won';
  if (result === '0-1') return 'Black won';
  if (result === '1/2-1/2') return 'Draw';
  return '';
}

function present(raw, source) {
  return {
    source,
    white: raw.white,
    black: raw.black,
    result: raw.result,
    resultWords: resultWords(raw.result),
    final: {
      fen: raw.finalFen,
      squares: boardSquares(raw.finalFen, 'white')
    }
  };
}

async function featuredFromNetwork() {
  const url = `https://lichess.org/api/study/${study.studyId}/${study.chapterId}.pgn`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(5000),
    headers: {accept: 'application/x-chess-pgn'}
  });
  if (!response.ok) throw new Error('study pgn unavailable');
  return buildFeatured(await response.text());
}

export default async function next2027Chess() {
  try {
    return present(await featuredFromNetwork(), 'live');
  } catch {
    return present(snapshot, 'snapshot');
  }
}
