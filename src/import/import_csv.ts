import fs from "fs";
import path from "path";
import { parse } from "csv-parse";
import { pool } from "../config/db";
import { initDb } from "../db/init";

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "../../data");

function parseCsv(filePath: string): Promise<Record<string, string>[]> {
  return new Promise((resolve, reject) => {
    const rows: Record<string, string>[] = [];
    fs.createReadStream(filePath)
      .pipe(
        parse({
          columns: true,
          skip_empty_lines: true,
          trim: true,
          bom: true,
          relax_quotes: true,
          relax_column_count: true,
        })
      )
      .on("data", (row: Record<string, string>) => rows.push(row))
      .on("end", () => resolve(rows))
      .on("error", reject);
  });
}

function toNullableInt(val: string | undefined): number | null {
  if (!val || val === "NULL" || val === "") return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

function toBool(val: string | undefined): boolean {
  if (!val) return false;
  return val.toLowerCase() === "true";
}

function toNullableText(val: string | undefined): string | null {
  if (!val || val === "NULL" || val === "") return null;
  return val;
}

async function importAccounts(): Promise<void> {
  const filePath = path.join(DATA_DIR, "accounts.csv");
  if (!fs.existsSync(filePath)) {
    console.warn("accounts.csv not found, skipping.");
    return;
  }

  const rows = await parseCsv(filePath);
  let imported = 0;

  for (const row of rows) {
    const id = toNullableInt(row.id);
    const _id = toNullableInt(row._id);
    if (id === null || _id === null) continue;

    await pool.query(
      `INSERT INTO accounts (id, username, full_name, description, is_verified, restricted, _id, _status, id_alt)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO NOTHING`,
      [
        id,
        toNullableText(row.username),
        toNullableText(row.full_name),
        toNullableText(row.description),
        toBool(row.is_verified),
        toNullableText(row.restricted),
        _id,
        toNullableText(row._status),
        toNullableInt(row.id_alt),
      ]
    );
    imported++;
  }

  console.log(`Imported ${imported} accounts.`);
}

async function importFollowers(): Promise<void> {
  const filePath = path.join(DATA_DIR, "sources_for_followers.csv");
  if (!fs.existsSync(filePath)) {
    console.warn("sources_for_followers.csv not found, skipping.");
    return;
  }

  const rows = await parseCsv(filePath);
  let imported = 0;

  for (const row of rows) {
    const _id = toNullableInt(row._id);
    const followers = toNullableInt(row.followers_count);
    if (_id === null || followers === null) continue;

    await pool.query(
      `INSERT INTO sources_for_followers (_id, followers_count)
       VALUES ($1, $2)
       ON CONFLICT (_id) DO UPDATE SET followers_count = EXCLUDED.followers_count`,
      [_id, followers]
    );
    imported++;
  }

  console.log(`Imported ${imported} follower records.`);
}

async function importPosts(): Promise<void> {
  const filePath = path.join(DATA_DIR, "posts.csv");
  if (!fs.existsSync(filePath)) {
    console.warn("posts.csv not found, skipping.");
    return;
  }

  const { rows: accountRows } = await pool.query(
    "SELECT id, id_alt FROM accounts WHERE id_alt IS NOT NULL"
  );
  const altToId = new Map<string, string>();
  for (const row of accountRows) {
    altToId.set(String(row.id_alt), String(row.id));
  }

  const { rows: allAccounts } = await pool.query("SELECT id FROM accounts");
  const validIds = new Set(allAccounts.map((r: { id: string }) => String(r.id)));

  const rows = await parseCsv(filePath);
  let imported = 0;
  let skipped = 0;
  const BATCH = 500;
  let values: unknown[] = [];
  let placeholders: string[] = [];

  const flush = async () => {
    if (placeholders.length === 0) return;
    await pool.query(
      `INSERT INTO posts (id, created_time, profile_id, text_original, comments_count)
       VALUES ${placeholders.join(", ")}
       ON CONFLICT (id) DO NOTHING`,
      values
    );
    values = [];
    placeholders = [];
  };

  for (const row of rows) {
    const id = toNullableInt(row.id);
    let profileId = toNullableInt(row.profile_id);
    if (id === null || profileId === null || !row.created_time) continue;

    const pidStr = String(profileId);

    if (!validIds.has(pidStr)) {
      const remapped = altToId.get(pidStr);
      if (remapped) {
        profileId = Number(remapped);
      } else {
        skipped++;
        continue; 
      }
    }

    const i = placeholders.length * 5;
    placeholders.push(
      `($${i + 1}, $${i + 2}, $${i + 3}, $${i + 4}, $${i + 5})`
    );
    values.push(
      id,
      row.created_time,
      profileId,
      toNullableText(row.text_original),
      toNullableInt(row.comments_count) ?? 0
    );
    imported++;

    if (placeholders.length >= BATCH) await flush();
  }

  await flush();
  console.log(`Imported ${imported} posts (${skipped} skipped — no matching account).`);
}

async function main(): Promise<void> {
  console.log(`Importing CSVs from ${DATA_DIR} ...`);
  await initDb();
  await importAccounts();
  await importFollowers();
  await importPosts();
  console.log("Import complete.");
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Import failed:", err);
      process.exit(1);
    });
}

export { main as importAll };
