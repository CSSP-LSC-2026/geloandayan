import { neon } from '@neondatabase/serverless'

export interface Env {
  DATABASE_URL: string
  SCRAPBOOK_PASSWORD: string
  SESSION_SECRET: string
}

export interface Database {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<T[]>
}

export function connectDatabase(env: Env): Database {
  // This module is imported only by Pages Functions, never by the browser bundle.
  const sql = neon(env.DATABASE_URL)
  return {
    query: async <T extends Record<string, unknown>>(text: string, params: unknown[] = []) =>
      (await sql.query(text, params)) as T[],
  }
}

export function checkConfiguration(env: Env): void {
  if (
    !env.DATABASE_URL ||
    !/^postgres(?:ql)?:\/\//.test(env.DATABASE_URL) ||
    !env.SCRAPBOOK_PASSWORD ||
    env.SCRAPBOOK_PASSWORD.length < 12 ||
    !env.SESSION_SECRET ||
    env.SESSION_SECRET.length < 32
  ) {
    throw new Error('SERVER_NOT_CONFIGURED')
  }
}
