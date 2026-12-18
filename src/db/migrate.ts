import fs from 'fs';
import path from 'path';
import { dbExecRaw, dbQuery, closeDb } from './client';

export async function runMigrations(): Promise<string[]> {
  const migrationsDir = path.resolve(process.cwd(), 'src/db/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  // Ensure schema_migrations exists before querying
  await dbExecRaw(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await dbQuery<{ version: string }>('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.version));
  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await dbExecRaw(sql);
    await dbQuery('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
    newlyApplied.push(file);
  }

  return newlyApplied;
}

if (require.main === module) {
  runMigrations()
    .then((applied) => {
      console.log('Migratsiyalar bajarildi:', applied.length ? applied.join(', ') : 'barchasi dolzarb');
      return closeDb();
    })
    .catch(async (err) => {
      console.error('Migratsiya xatosi:', err);
      await closeDb();
      process.exit(1);
    });
}
