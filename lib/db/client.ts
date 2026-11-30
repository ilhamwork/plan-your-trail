import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import * as schema from "./schema"
import { env } from "../env"

export { schema }

const globalForDb = globalThis as unknown as {
  __pytPgClient?: ReturnType<typeof postgres>
  __pytDbInstance?: PostgresJsDatabase<typeof schema>
}

let testDb: PostgresJsDatabase<typeof schema> | null = null

export function getDb(): PostgresJsDatabase<typeof schema> {
  if (testDb) {
    return testDb
  }

  if (!globalForDb.__pytDbInstance) {
    const databaseUrl = env().DATABASE_URL
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is not configured")
    }

    // Reuse a single pool across Next.js HMR / route reloads and keep pool bounds
    // conservative so session-mode poolers (e.g. Supabase pool_size=15) never exhaust.
    // In transaction pooler mode (e.g. PgBouncer / port 6543), prepared statements must be disabled.
    const client =
      globalForDb.__pytPgClient ??
      postgres(databaseUrl, {
        prepare: false,
        max: 5,
        idle_timeout: 20,
        max_lifetime: 60 * 30,
        connect_timeout: 10,
      })

    globalForDb.__pytPgClient = client
    globalForDb.__pytDbInstance = drizzle(client, { schema })
  }

  return globalForDb.__pytDbInstance
}

export function setDbForTesting(
  mock: PostgresJsDatabase<typeof schema> | null
): void {
  testDb = mock
}

/**
 * Proxy object delegating to getDb() lazily so importing db does not immediately
 * connect or require DATABASE_URL during build/preview when unused.
 */
export const db = new Proxy({} as PostgresJsDatabase<typeof schema>, {
  get(_target, prop, receiver) {
    const instance = getDb()
    return Reflect.get(instance, prop, receiver)
  },
})
