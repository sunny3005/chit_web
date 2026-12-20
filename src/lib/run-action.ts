/**
 * Calls a server action and never throws. If the server errors or times out the
 * caller gets a normal `{ error }` result, so forms always leave their
 * "Sending..." state instead of spinning forever.
 */
export async function runAction<T extends { error: string } | { success: true }>(
  fn: () => Promise<T>
): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch {
    return { error: "The server didn't respond. Please check your connection and try again." };
  }
}
