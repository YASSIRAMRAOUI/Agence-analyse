/**
 * Reference data loaded into the application database: the user's agencies
 * and the forfaits list (./seed-data.ts). Each part is applied once (table
 * `seeds`): what the user changes or deletes afterwards never comes back.
 *
 * Users are personal data and are not part of the code. When the file
 * data/seed/utilisateurs.json exists (git-ignored), it is loaded the same way:
 * `[{ "agence": "…", "nom": "…", "login": "…" }]`.
 */
import fs from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { addForfaits } from "@/features/forfaits/service";
import { saveUser } from "@/features/sellers/service";
import { UserError } from "@/lib/form-state";
import { normalizeLabel } from "@/lib/text";
import type { Db } from "./client";
import { agencies, seeds } from "./schema";
import { SEED_AGENCIES, SEED_FORFAITS } from "./seed-data";

export const SEED_USERS_FILE = path.join(process.cwd(), "data", "seed", "utilisateurs.json");

const usersSchema = z.array(z.object({ agence: z.string(), nom: z.string().min(1), login: z.string().nullish() }));

/** Applies the parts that were not applied yet; returns their names. */
export async function applySeeds(db: Db, { usersFile = SEED_USERS_FILE }: { usersFile?: string } = {}): Promise<string[]> {
  const parts: [string, (tx: Db) => Promise<void>][] = [
    ["agences", seedAgencies],
    ["forfaits", async (tx) => void (await addForfaits(tx, SEED_FORFAITS))],
  ];
  // A file outside the code: the bundler must not try to follow the path.
  if (fs.existsSync(/* turbopackIgnore: true */ usersFile)) {
    const users = usersSchema.parse(JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ usersFile, "utf8")));
    parts.push(["utilisateurs", (tx) => seedUsers(tx, users)]);
  }
  const applied: string[] = [];
  for (const [name, apply] of parts) {
    await db.transaction(async (tx) => {
      // The marker is taken first: two processes starting together apply a part once.
      const claimed = await tx.insert(seeds).values({ name }).onConflictDoNothing().returning({ name: seeds.name });
      if (claimed.length === 0) return;
      await apply(tx);
      applied.push(name);
    });
  }
  return applied;
}

/** Follows the user's agencies, creating those no report brought yet. */
async function seedAgencies(db: Db): Promise<void> {
  for (const { code, name } of SEED_AGENCIES) {
    const [known] = await db.select({ id: agencies.id }).from(agencies).where(sql`upper(${agencies.code}) = ${code}`);
    if (known) {
      await db.update(agencies).set({ name, isActive: true, updatedAt: new Date() }).where(eq(agencies.id, known.id));
    } else {
      await db.insert(agencies).values({ code, name, label: name, isActive: true });
    }
  }
}

async function seedUsers(db: Db, users: z.infer<typeof usersSchema>): Promise<void> {
  const followed = await db.select({ id: agencies.id, name: agencies.name }).from(agencies).where(eq(agencies.isActive, true));
  for (const user of users) {
    const agency = followed.find((a) => normalizeLabel(a.name) === normalizeLabel(user.agence));
    try {
      await saveUser(db, null, { name: user.nom, login: user.login ?? null, agencyId: agency?.id ?? null });
    } catch (error) {
      // Already a user (listed twice, or created before the file was read).
      if (!(error instanceof UserError)) throw error;
    }
  }
}
