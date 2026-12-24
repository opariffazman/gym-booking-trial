// Booking rules. Plain D1 SQL so they can be called from plugin routes and site pages.

export interface ClassRow {
	id: string;
	title: string;
	coach: string;
	starts_at: string;
	capacity: number;
	booked: number;
	mine: number;
}

// Trial shortcut: tables are created on first use. Use D1 migrations in a real build.
let ready: Promise<unknown> | undefined;
export function ensureSchema(db: D1Database) {
	ready ??= db
		.batch([
			db.prepare(`CREATE TABLE IF NOT EXISTS gym_classes (
				id TEXT PRIMARY KEY, title TEXT NOT NULL, coach TEXT NOT NULL,
				starts_at TEXT NOT NULL, capacity INTEGER NOT NULL CHECK (capacity > 0))`),
			db.prepare(`CREATE TABLE IF NOT EXISTS gym_bookings (
				class_id TEXT NOT NULL REFERENCES gym_classes(id), user_id TEXT NOT NULL,
				created_at TEXT NOT NULL, PRIMARY KEY (class_id, user_id))`),
			db.prepare(`CREATE INDEX IF NOT EXISTS gym_classes_starts ON gym_classes (starts_at)`),
		])
		.catch((error) => {
			ready = undefined;
			throw error;
		});
	return ready;
}

export async function listClasses(db: D1Database, userId?: string): Promise<ClassRow[]> {
	await ensureSchema(db);
	const { results } = await db
		.prepare(
			`SELECT c.*, COUNT(b.user_id) AS booked,
				COALESCE(SUM(b.user_id = ?1), 0) AS mine
			 FROM gym_classes c LEFT JOIN gym_bookings b ON b.class_id = c.id
			 WHERE c.starts_at > ?2
			 GROUP BY c.id ORDER BY c.starts_at LIMIT 50`,
		)
		.bind(userId ?? "", new Date().toISOString())
		.all<ClassRow>();
	return results;
}

export async function createClass(
	db: D1Database,
	input: { title: string; coach: string; startsAt: string; capacity: number },
) {
	await ensureSchema(db);
	const id = crypto.randomUUID();
	await db
		.prepare(`INSERT INTO gym_classes (id, title, coach, starts_at, capacity) VALUES (?, ?, ?, ?, ?)`)
		.bind(id, input.title, input.coach, new Date(input.startsAt).toISOString(), input.capacity)
		.run();
	return { id };
}

export type BookResult = "booked" | "already-booked" | "full" | "unavailable";

export async function book(db: D1Database, classId: string, userId: string): Promise<BookResult> {
	await ensureSchema(db);
	const now = new Date().toISOString();
	// One statement, so the capacity check and the insert cannot be split by another request.
	const inserted = await db
		.prepare(
			`INSERT OR IGNORE INTO gym_bookings (class_id, user_id, created_at)
			 SELECT c.id, ?2, ?3 FROM gym_classes c
			 WHERE c.id = ?1 AND c.starts_at > ?3
			   AND (SELECT COUNT(*) FROM gym_bookings WHERE class_id = c.id) < c.capacity`,
		)
		.bind(classId, userId, now)
		.run();
	if (inserted.meta.changes > 0) return "booked";

	const state = await db
		.prepare(
			`SELECT (SELECT COUNT(*) FROM gym_bookings WHERE class_id = c.id AND user_id = ?2) AS mine
			 FROM gym_classes c WHERE c.id = ?1 AND c.starts_at > ?3`,
		)
		.bind(classId, userId, now)
		.first<{ mine: number }>();
	if (!state) return "unavailable";
	return state.mine ? "already-booked" : "full";
}

export async function cancel(db: D1Database, classId: string, userId: string): Promise<boolean> {
	await ensureSchema(db);
	const result = await db
		.prepare(
			`DELETE FROM gym_bookings WHERE class_id = ?1 AND user_id = ?2
			 AND EXISTS (SELECT 1 FROM gym_classes WHERE id = ?1 AND starts_at > ?3)`,
		)
		.bind(classId, userId, new Date().toISOString())
		.run();
	return result.meta.changes > 0;
}
