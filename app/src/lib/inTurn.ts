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

/** A card's jobs (reading a file, saving it) in turn. `busy` is told what is being done, at once and until it ends ('' then);
 *  `start` runs as each job's turn comes; `failed` gets the words of one that threw, after `why`. */
export function cardJobs(on: { busy: (label: string) => void; start: () => void; failed: (msg: string) => void }) {
  const turn = inTurn();
  return (label: string, job: () => Promise<void>, why = ''): Promise<void> => {
    on.busy(label);
    return turn(async () => {
      on.start();
      on.busy(label);
      try {
        await job();
      } catch (x) {
        on.failed(why + ((x as Error)?.message || String(x)));
      }
      on.busy('');
    });
  };
}
