import type { SessionWordItem } from "./SessionWords";

const isSameCard = (left: SessionWordItem, right: SessionWordItem): boolean =>
  left.wordSlug === right.wordSlug && left.drill === right.drill;

export const withCard = (
  items: readonly SessionWordItem[],
  item: SessionWordItem,
): readonly SessionWordItem[] => {
  if (items.some((existing) => isSameCard(existing, item))) return items;

  return [...items, item];
};

export const toggledHard = (
  items: readonly SessionWordItem[],
  item: SessionWordItem,
): readonly SessionWordItem[] =>
  items.map((existing) => {
    if (!isSameCard(existing, item)) return existing;

    return { ...existing, hard: !item.hard };
  });
