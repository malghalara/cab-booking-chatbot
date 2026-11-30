
import Database from "better-sqlite3";

// Create or open the local database file
const db = new Database("cab-rates.db");

// Create the table if it does not already exist
db.exec(`
    CREATE TABLE IF NOT EXISTS cab_rates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cab_type TEXT NOT NULL,
        base_fare REAL NOT NULL,
        rate_per_km REAL NOT NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
`);

// Insert initial rates only when the table is empty
const count = db.prepare(
    "SELECT COUNT(*) AS total FROM cab_rates"
).get() as { total: number };

if (count.total === 0) {
    const insertRate = db.prepare(`
        INSERT INTO cab_rates (cab_type, base_fare, rate_per_km)
        VALUES (?, ?, ?)
    `);

    insertRate.run("Economy", 100, 50);
    insertRate.run("Business", 200, 80);
    insertRate.run("SUV", 300, 100);

    console.log("Initial cab rates inserted into database.");
}

// Define the structure of a cab rate
export type CabRate = {
    cabType: string;
    baseFare: number;
    ratePerKm: number;
    updatedAt: string;
};

// Fetch the latest rate for a particular cab type
export function getLatestRates(cabType: string): CabRate | undefined {

    const rate = db.prepare(`
        SELECT
            cab_type AS cabType,
            base_fare AS baseFare,
            rate_per_km AS ratePerKm,
            updated_at AS updatedAt
        FROM cab_rates
        WHERE LOWER(cab_type) = LOWER(?)
        ORDER BY updated_at DESC, id DESC
        LIMIT 1
    `).get(cabType) as CabRate | undefined;

    return rate;
}

// Get all available cab categories from the database
export function getCabTypes(): string[] {

    const rows = db.prepare(`
        SELECT DISTINCT cab_type
        FROM cab_rates
        ORDER BY cab_type
    `).all() as { cab_type: string }[];

    return rows.map(row => row.cab_type);
}

// Add a new rate record.
// Older records are retained, so the latest one can be retrieved.
export function addCabRate(
    cabType: string,
    baseFare: number,
    ratePerKm: number
): void {

    if (
        !cabType.trim() ||
        !Number.isFinite(baseFare) ||
        !Number.isFinite(ratePerKm) ||
        baseFare < 0 ||
        ratePerKm < 0
    ) {
        throw new Error("Invalid cab rate details.");
    }

    db.prepare(`
        INSERT INTO cab_rates (cab_type, base_fare, rate_per_km)
        VALUES (?, ?, ?)
    `).run(cabType.trim(), baseFare, ratePerKm);
}
