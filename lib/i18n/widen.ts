/**
 * Forma de um catálogo derivada do inglês: textos viram string e funções (interpolação,
 * plurais) mantêm a assinatura. Cada seção declara `ptBR: Widen<typeof en>`, então o
 * português precisa ter exatamente as mesmas chaves do inglês.
 */
export type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { [K in keyof T]: Widen<T[K]> };
