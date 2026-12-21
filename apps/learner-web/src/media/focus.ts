let active: { stop: () => void } | undefined;

/** A late release from the previous player must never stop the new one. */
export function claimAudio(stop: () => void) {
  const previous = active;
  const lease = { stop };
  active = lease;
  if (previous?.stop !== stop) previous?.stop();
  return () => { if (active === lease) active = undefined; };
}
