import type { SessionWordItem } from "./SessionWords";

const NOT_IMPLEMENTED = "not implemented: SF";

export const withCard = (
  items: readonly SessionWordItem[],
  item: SessionWordItem,
): readonly SessionWordItem[] => [...items, { ...item, meaning: NOT_IMPLEMENTED }];

export const toggledHard = (
  items: readonly SessionWordItem[],
  item: SessionWordItem,
): readonly SessionWordItem[] => items.map((existing) => ({ ...existing, meaning: NOT_IMPLEMENTED, hard: !item.hard }));
