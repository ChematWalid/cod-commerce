import type { QueryRunner } from 'typeorm';

export interface RecordedData {
  readonly migration: string;
  readonly lost: string;
  readonly when: readonly string[];
}

export async function refuseToLose(queryRunner: QueryRunner, { migration, lost, when }: RecordedData): Promise<void> {
  const isRecorded = when.map((rows) => `EXISTS (SELECT 1 FROM ${rows})`).join(' OR ');
  await queryRunner.query(`DO $$ BEGIN
      IF ${isRecorded} THEN
        RAISE EXCEPTION 'Cannot revert ${migration}: ${lost} would be lost';
      END IF;
    END $$`);
}
