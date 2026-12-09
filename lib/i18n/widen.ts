/**
 * Shape of a catalog derived from English: texts become string and functions (interpolation,
 * plurals) keep their signature. Each section declares `ptBR: Widen<typeof en>`, so the
 * Portuguese catalog must have exactly the same keys as the English one.
 */
export type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { [K in keyof T]: Widen<T[K]> };
