import type { LiveClientMessage, LiveServerMessage } from '@gp/core';
import type { LiveSocket } from './live-socket.ts';

// A controller's command, as the hub passes it on to the session's owner (LIVE-R48): never queued.

type Command = Exclude<LiveClientMessage, { type: 'own' | 'ping' }>;

/** What the owner hears for a controller's `command`; `end` reaches only a kiosk, which goes free (LIVE-R56). */
export function commandFor(sessionId: string, command: Command): string {
  return JSON.stringify(
    (command.type === 'audio'
      ? { type: 'audio-command', sessionId, command: command.command }
      : command.type === 'video'
        ? { type: 'video-command', sessionId, command: command.command }
        : command.type === 'open'
          ? { type: 'open-command', sessionId, presentationId: command.presentationId, code: command.code, ...(command.at ? { at: command.at } : {}) }
          : command.type === 'end'
            ? { type: 'free', sessionId }
            : { type: 'command', sessionId, change: command.change }) satisfies LiveServerMessage,
  );
}

/** Sends `message` to each of `sockets`; one closing drops it, never queued (LIVE-R48), and the others get it all the same. */
export function relay(sockets: Pick<LiveSocket, 'send'>[], message: string): void {
  for (const o of sockets) {
    try {
      o.send(message);
    } catch {
      // closing
    }
  }
}
