/**
 * Mode télé : quand la dernière partie en cours se termine, Relais revient au premier plan,
 * comme une console. Rien ne se passe hors du mode télé, ni si Relais est déjà devant.
 */
export function shouldReturnToTv(before: ReadonlySet<string>, now: readonly string[], tvMode: boolean, focused: boolean): boolean {
  const ended = [...before].some((id) => !now.includes(id))
  return ended && now.length === 0 && tvMode && !focused
}
