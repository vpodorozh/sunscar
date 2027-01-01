// Shared-slice helper (P2-A). A phase-2 slice is read by more than one package (medals: P2-B writes, P2-C's
// MEDALS tab reads; arsenal: P2-C writes, P2-D pays daily Cores), but profile.defineSlice throws on a second
// definition. Each slice module therefore exports a memoised accessor: whichever feature calls it first defines the
// slice, every later call (any package, any init order) gets the same handle.
import type { Profile, Slice, SliceDef } from '../profile';

export function sharedSlice<T>(def: SliceDef<T>): (profile: Profile) => Slice<T> {
  const handles = new WeakMap<Profile, Slice<T>>();
  return (profile) => {
    let h = handles.get(profile);
    if (!h) {
      h = profile.defineSlice<T>(def);
      handles.set(profile, h);
    }
    return h;
  };
}

