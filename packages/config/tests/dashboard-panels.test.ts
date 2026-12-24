import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
interface Panel {
  readonly id: number;
  readonly gridPos: Box;
}

const DIR = resolve(__dirname, '../../../ops/grafana/dashboards');
const panelsOf = (file: string): Panel[] =>
  (JSON.parse(readFileSync(join(DIR, file), 'utf8')) as { panels: Panel[] }).panels;

const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Git merges two branches' panels without a conflict, so ids and positions can collide silently (issue 713).
describe.each(readdirSync(DIR).filter((file) => file.endsWith('.json')))('dashboard %s', (file) => {
  const panels = panelsOf(file);

  it('gives every panel its own id', () => {
    const ids = panels.map((panel) => panel.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('puts no panel over another', () => {
    const clashes = panels.flatMap((a, index) =>
      panels
        .slice(index + 1)
        .filter((b) => overlap(a.gridPos, b.gridPos))
        .map((b) => [a.id, b.id]),
    );
    expect(clashes).toEqual([]);
  });
});
