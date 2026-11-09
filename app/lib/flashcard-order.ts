export function reorderVisibleCards<T extends { id: number }>(
  cards: T[],
  visibleIds: number[],
  movedId: number,
  targetId: number,
): T[] {
  const visibleSet = new Set(visibleIds);
  const visibleCards = cards.filter((card) => visibleSet.has(card.id));
  const from = visibleCards.findIndex((card) => card.id === movedId);
  const to = visibleCards.findIndex((card) => card.id === targetId);
  if (from < 0 || to < 0 || from === to) return cards;

  const [moved] = visibleCards.splice(from, 1);
  visibleCards.splice(to, 0, moved);
  let index = 0;
  return cards.map((card) => visibleSet.has(card.id) ? visibleCards[index++] : card);
}
