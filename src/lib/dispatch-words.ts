/**
 * The recycler chain's codes in the reader's words (walk 12-07, 客户 12-07
 * 事项 18 - the contractor ↔ recycler flow).
 *
 * Screens printed codes or the server's English because they asked the
 * catalogue under a key no message file has: the order window's 订单时间线
 * looked up `dispatches.event.*` while the words live under
 * `contractorOps.event.*`, so every order on both sides read 「Order created ·
 * Driver assigned」 (W1-04, W2-04). One place now says where each word lives.
 */
export type Translate = {
  (key: string, values?: Record<string, string | number>): string;
  has(key: string): boolean;
};

/**
 * One 订单时间线 event (`WasteDispatchEvent.event_type`) in the reader's
 * words. The server's own label is the last resort only: the backend guard
 * `waste.tests.test_jb365_walk_fixes` keeps a word for every event type in all
 * four languages, so it is never reached on a real screen.
 */
export function dispatchEventWords(
  t: Translate,
  eventType: string,
  serverLabel: string,
): string {
  const key = `contractorOps.event.${eventType}`;
  return t.has(key) ? t(key) : serverLabel;
}
