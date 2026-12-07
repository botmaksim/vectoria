/**
 * @file csvParser.ts
 * @brief Parses raw CSV/TSV/semicolon-delimited text into numeric coordinate pairs.
 */

import { Logger } from './logger';

/**
 * @brief Parses delimited text rows into (x, y) data points suitable for Vectoria Data Tables.
 * @details Supports comma, tab, and semicolon delimiters; ignores empty lines and non-numeric header rows.
 * @param text Raw delimited file content.
 * @returns Array of parsed coordinate points.
 */
export function parseCSV(text: string): { x: number | null; y: number | null }[] {
  Logger.info('CSVParser', 'Parsing CSV data...');
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const points: { x: number | null; y: number | null }[] = [];

  for (const line of lines) {
    const parts = line.split(/[,\t;]+/);
    if (parts.length >= 2) {
      const xVal = parseFloat(parts[0].trim());
      const yVal = parseFloat(parts[1].trim());

      if (!Number.isNaN(xVal) && !Number.isNaN(yVal)) {
        points.push({ x: xVal, y: yVal });
      }
    }
  }

  Logger.info('CSVParser', `Successfully parsed ${points.length} points from CSV.`);
  return points;
}
