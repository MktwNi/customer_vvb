/** Runs jobs one at a time, in the order they came: each starts when the one before it has ended, also when that one failed.
 *  Of two that show their result in one place, the one asked for last is what stays. */
export function inTurn() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const r = last.then(job);
    last = r.catch(() => {});
    return r;
  };
}
