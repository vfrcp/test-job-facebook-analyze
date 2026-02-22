import { pool } from "../config/db";
import { AppError } from "../middleware/error_handler";

export async function assertProfileExists(profileId: string): Promise<void> {
  const { rows } = await pool.query(
    "SELECT 1 FROM accounts WHERE id = $1 LIMIT 1",
    [profileId]
  );

  if (rows.length === 0) {
    throw AppError.notFound("Profile", profileId);
  }
}
