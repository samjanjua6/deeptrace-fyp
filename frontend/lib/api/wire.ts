type SnakeKey<S extends string> = S extends `${infer Head}${infer Tail}`
  ? `${Head extends Lowercase<Head> ? Head : `_${Lowercase<Head>}`}${SnakeKey<Tail>}`
  : S;

/**
 * The JSON the server sends for T. Field names may be snake_case or camelCase, and any of them
 * may be missing, except the ones named in Required.
 */
export type Wire<T, Required extends keyof T = never> = {
  [K in keyof T as SnakeKey<K & string>]?: T[K];
} & Partial<T> &
  Pick<T, Required>;

/** The message of anything that was thrown, or the fallback when it has none. */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
