import type { Role } from '@gp/core';
import type { AudioControl } from '../../live/audio.ts';
import type { OutputWindowsOpen } from '../../live/playback.ts';
import type { VideoControl } from '../../live/video.ts';
import type { LiveControl, LiveLink } from '../../live/remote.ts';
import { useLivePointer } from '../../live/useLive.ts';
import { PresentationEditor } from '../presentation-editor/PresentationEditor.tsx';
import { RemoteLive } from './RemoteLive.tsx';

/**
 * A presentation's page (`/presentations/{id}`), as Presentation.razor: its editor, presenting while
 * this window's session shows it; or with `remote` a phone or another computer driving a session
 * elsewhere (spec 04 §2).
 */
export function Live({
  id,
  role,
  live,
  link,
  audio,
  video,
  outputWindows,
  sessionId,
  remote,
  session,
}: {
  id: string;
  role: Role;
  live: LiveControl;
  link: LiveLink;
  audio: AudioControl;
  video: VideoControl;
  outputWindows: OutputWindowsOpen;
  sessionId: string;
  remote?: boolean;
  session?: string | null;
}) {
  const pointer = useLivePointer(live);
  if (remote) return <RemoteLive id={id} role={role} link={link} ownSessionId={sessionId} wanted={session ?? null} />;
  const presenting = pointer.presentationId === id ? { audio, video, owner: { sessionId, outputWindows }, link } : undefined;
  return <PresentationEditor id={id} role={role} live={live} presenting={presenting} />;
}
