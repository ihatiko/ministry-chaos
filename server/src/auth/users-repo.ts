import type Database from "better-sqlite3";
import type { User } from "@moc/shared";

interface UserRow {
  id: string;
  name: string;
  pin: string;
  role: User["role"];
  ministry_id: string | null;
}

function mapRow(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    pin: row.pin,
    role: row.role,
    ministryId: row.ministry_id,
  };
}

export function findUserByPin(db: Database.Database, pin: string): User | null {
  const row = db
    .prepare("SELECT id, name, pin, role, ministry_id FROM users WHERE pin = ?")
    .get(pin) as UserRow | undefined;
  return row ? mapRow(row) : null;
}

export function getUserById(db: Database.Database, id: string): User | null {
  const row = db
    .prepare("SELECT id, name, pin, role, ministry_id FROM users WHERE id = ?")
    .get(id) as UserRow | undefined;
  return row ? mapRow(row) : null;
}
