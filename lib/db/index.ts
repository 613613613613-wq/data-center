import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

const client = connectionString
  ? postgres(connectionString, { max: 10, prepare: false })
  : (null as unknown as ReturnType<typeof postgres>);

export const sql = client;
export const db = client ? drizzle(client, { schema }) : (null as unknown as ReturnType<typeof drizzle>);

export const isDbConfigured = () => Boolean(connectionString);
export { schema };
