// A file of this device sent to the server before the change that names it (worker.ts). By XMLHttpRequest, the one thing
// in every browser that tells how far what is sent has come: a large file on a slow network may go on for as long as it
// moves, and one that stopped is given up within five minutes whatever its size (spec 06 SYNC-R54).
import type { Patience } from '@gp/sync/client';

/**
 * What the browser says is sent may still wait in the computer's own buffers, and on a slow network this much of it may
 * take minutes more to leave them. With 256 kB a file of 3 MB at 20 kB/s was given up on its way (tried, issue 152).
 */
const BUFFERED_BYTES = 1024 * 1024;

/** PUTs `body` and gives the answer's status; a network failure rejects, as `fetch` does, and so does a server gone quiet. */
export function upload(patience: Patience, url: string, headers: Record<string, string>, body: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const unseen = Math.min(body.size, BUFFERED_BYTES);
    const wait = patience.wait(unseen);
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.addEventListener('progress', () => wait.heard(unseen));
    xhr.addEventListener('load', () => {
      wait.done();
      resolve(xhr.status);
    });
    xhr.addEventListener('error', () => {
      wait.done();
      reject(new TypeError('network error: the upload failed'));
    });
    wait.signal.addEventListener('abort', () => {
      xhr.abort();
      reject(wait.signal.reason as Error);
    });
    xhr.send(body);
  });
}
