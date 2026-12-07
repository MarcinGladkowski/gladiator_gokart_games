import { readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import knownDrivers from '../src/data/drivers.json';
import type { TotalResultEntry, TotalResultScore } from '../src/types/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RACES_DIR = join(ROOT, 'resource', 'races');
const TOTAL_RESULTS_FILE = join(ROOT, 'src', 'data', 'total_results.json');
const DRIVERS_MAPPING_FILE = join(ROOT, 'src', 'data', 'drivers_mapping.json');
const NUMBER_OF_LATEST_RESULTS_INCLUDED = 8;

type DriversMapping = Record<string, string[]>;

interface QualificationResultEntry {
  rank: number;
  driver: string;
  best_lap_time: string;
}

interface RaceResultJson {
  general_results: QualificationResultEntry[];
}

function parseLapTime(time?: string) {
  if (time == null) {
    return null;
  }

  const match = time.match(/^(?:(\d+):)?(\d{1,2})\.(\d{3})$/);

  if (!match) {
    throw new Error(`Invalid lap time: ${time}`);
  }

  const [, minutes = '0', seconds, milliseconds] = match;

  if (Number(seconds) >= 60) {
    throw new Error(`Invalid lap time: ${time}`);
  }

  return (
    Number(minutes) * 60_000 +
    Number(seconds) * 1_000 +
    Number(milliseconds)
  );
}

function parseDirDate(dirName: string): string | null {
  const match = dirName.match(/^race_\d+_(\d{2})_(\d{2})_(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  return `${yyyy}-${mm}-${dd}`;
}

function normalizeDriverName(rawName: string, mapping: DriversMapping): string {
  const lower = rawName.toLowerCase();
  if (lower in mapping) return lower.toUpperCase();
  for (const [canonical, aliases] of Object.entries(mapping)) {
    if (aliases.some((a) => a.toLowerCase() === lower)) {
      return canonical.toUpperCase();
    }
  }
  return rawName.toUpperCase();
}

function calculateMedian(scores: TotalResultScore[]): number {
  if (scores.length === 0) return 0;

  const sorted = scores.map(s => s.value).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function main() {
  let totalResults: TotalResultEntry[] = JSON.parse(
    readFileSync(TOTAL_RESULTS_FILE, 'utf-8'),
  );
  const driversMapping: DriversMapping = JSON.parse(
    readFileSync(DRIVERS_MAPPING_FILE, 'utf-8'),
  );

  // Collect all dates already covered in total_results
  const datesInTotal = new Set<string>();
  for (const entry of totalResults) {
    for (const score of entry.scores) {
      datesInTotal.add(score.date);
    }
  }

  const raceDirs = readdirSync(RACES_DIR)
    .filter((name) => {
      try {
        readdirSync(join(RACES_DIR, name));
        return true;
      } catch {
        return false;
      }
    })
    .sort();

  let updated = false;

  for (const dirName of raceDirs) {
    const isoDate = parseDirDate(dirName);
    if (!isoDate) continue;
    if (datesInTotal.has(isoDate)) continue;

    const dirPath = join(RACES_DIR, dirName);
    const qualificationFiles = readdirSync(dirPath)
      .filter((f) => /^group_[a-z]_qualifications_results?\.json$/i.test(f))
      .sort();

    if (qualificationFiles.length === 0) continue;

    // Read each group, sort by best lap time (merge both groups)
    const entries: QualificationResultEntry[] = [];
    for (const file of qualificationFiles) {
      const raw: RaceResultJson = JSON.parse(readFileSync(join(dirPath, file), 'utf-8'));
      entries.push(...raw.general_results);
    }

    const allResultsCount = entries.length;

    const newScores: Array<{ driver: string; score: TotalResultScore }> = [];

    const sorted = [...entries].sort((a, b) => a.rank - b.rank)
      .sort((a, b) => (parseLapTime(a.best_lap_time) ?? 0) - (parseLapTime(b.best_lap_time) ?? 0));

    for (const entry of sorted) {
      const positionAbsolute = sorted.findIndex(e => e.driver === entry.driver) + 1;
      const betterResultsCount = positionAbsolute - 1;
      const value =
        allResultsCount === 1
          ? 1
          : round4((allResultsCount - positionAbsolute) / (allResultsCount - 1));
      newScores.push({
        driver: normalizeDriverName(entry.driver, driversMapping),
        score: { value, betterResultsCount, allResultsCount, date: isoDate, positionAbsolute, included: true },
      });
    }

    for (const { driver, score } of newScores) {
      let entry = totalResults.find(
        (e) => e.nickname.toUpperCase() === driver,
      );
      if (!entry) {
        entry = { position: 0, nickname: driver, score: 0, entriesCount: 0, scores: [] };
        totalResults.push(entry);
        console.log(`  New driver: ${driver}`);
      }
      if (!entry.scores.some((s) => s.date === isoDate)) {
        entry.scores.push(score);
      }
    }

    console.log(
      `Added ${isoDate}: ${allResultsCount} drivers across ${qualificationFiles.length} group(s)`,
    );
    updated = true;
  }

  // Remove inactive drivers
  const knownNicknames = knownDrivers.map(d => d.nickname.toUpperCase());
  const inactiveNicknames = totalResults.map(entry => entry.nickname.toUpperCase())
    .filter(nickname => !knownNicknames.includes(nickname));
  if (inactiveNicknames.length) {
    totalResults = totalResults.filter(entry => !inactiveNicknames.includes(entry.nickname.toUpperCase()));
    console.log(`Removed inactive drivers: ${inactiveNicknames}`);
    updated = true;
  }

  if (!updated) {
    console.log('Total results already up to date');
    return;
  }

  // Recalculate aggregate fields for every driver
  for (const entry of totalResults) {
    // Keep scores sorted most-recent first
    entry.scores.sort((a, b) => b.date.localeCompare(a.date));

    // Find scores to ignore
    entry.scores.forEach((score, index) => {
      if (index >= NUMBER_OF_LATEST_RESULTS_INCLUDED) {
        score.included = false;
      }
    });
    const includedScores = entry.scores.filter(score => score.included);

    entry.entriesCount = includedScores.length;
    entry.score =
      includedScores.length > 0
        ? calculateMedian(includedScores)
        : 0;
  }

  // Sort by score desc, entriesCount desc as tie-breaker, then reassign positions
  totalResults.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.entriesCount - a.entriesCount;
  });
  totalResults.forEach((entry, idx) => {
    entry.position = idx + 1;
  });

  writeFileSync(TOTAL_RESULTS_FILE, JSON.stringify(totalResults, null, 2), 'utf-8');
  console.log(`Written ${TOTAL_RESULTS_FILE}`);
}

try {
  main();
} catch (err) {
  console.error(err);
  process.exit(1);
}
