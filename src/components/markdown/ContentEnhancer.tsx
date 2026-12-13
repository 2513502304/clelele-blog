/**
 * ContentEnhancer - Portal-based React orchestrator for markdown content toolbars.
 *
 * Replaces vanilla DOM enhancers with a single React component that scans the DOM
 * and renders toolbars via createPortal. Scanning logic lives in content-scanner.ts.
 *
 * Strategy: One React root → many portals (avoids creating separate React roots per block).
 */

import { rememberReadingPosition } from '@components/theme/reading-position';
import { setupCollapseAnimations } from '@lib/collapse-animation';
import {
  scanAudioPlayers,
  scanEncryptedBlocks,
  scanEncryptedPosts,
  scanFriendLinks,
  scanNoteBlocks,
  scanPreElements,
  scanQuizElements,
  scanVideoPlayers,
  type ToolbarEntry,
} from '@lib/content-scanner';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioPlayer } from './AudioPlayer';
import { CodeBlockToolbar } from './CodeBlockToolbar';
import { EncryptedBlock } from './EncryptedBlock';
import { EncryptedPost } from './EncryptedPost';
import { FriendLinksGrid } from './FriendLinksGrid';
import { InfographicToolbar } from './InfographicToolbar';
import { MermaidToolbar } from './MermaidToolbar';
import { extractNoteType, NoteBlockIcon } from './NoteBlockIcon';
import { QuizBlock } from './QuizBlock';
import { VideoPlayer } from './VideoPlayer';

interface ContentEnhancerProps {
  enableCopy?: boolean;
  enableFullscreen?: boolean;
  enableQuiz?: boolean;
  enableEncryptedBlock?: boolean;
}

export default function ContentEnhancer({
  enableCopy = true,
  enableFullscreen = true,
  enableQuiz = true,
  enableEncryptedBlock = false,
}: ContentEnhancerProps) {
  // DOM indices can repeat when a new block appears before an existing one.
  // Key the portal itself for the lifetime of its mount, even if siblings go away.
  const nextId = useRef(0);
  const [entries, setEntries] = useState<(ToolbarEntry & { id: number })[]>([]);
  const position = useRef<ReturnType<typeof rememberReadingPosition>>(undefined);

  // A fragment link can land before this idle island loads. Restore once, after
  // all toolbar portals and infographic placeholders have taken their space.
  useLayoutEffect(() => {
    if (entries.length) position.current?.();
    position.current = undefined;
  }, [entries]);

  const scan = useCallback(() => {
    const container = document.querySelector('.custom-content');
    if (!container) return;
    const restore = rememberReadingPosition();

    const newEntries = [
      ...(enableEncryptedBlock ? scanEncryptedPosts(container) : []),
      ...scanPreElements(container),
      ...(enableQuiz ? scanQuizElements(container) : []),
      ...scanFriendLinks(container),
      ...scanAudioPlayers(container),
      ...scanVideoPlayers(container),
      ...scanNoteBlocks(container),
      ...(enableEncryptedBlock ? scanEncryptedBlocks(container) : []),
    ].map((entry) => ({ ...entry, id: nextId.current++ }));

    setupCollapseAnimations(container);

    if (newEntries.length) position.current = restore;
    // A text-only unlock can remove a portal without creating another one.
    setEntries((prev) => {
      const kept = prev.filter((entry) => container.contains(entry.mountPoint));
      if (!newEntries.length && kept.length === prev.length) return prev;
      return kept.concat(newEntries);
    });
  }, [enableQuiz, enableEncryptedBlock]);

  useLayoutEffect(() => {
    // Astro mounts a fresh island on navigation. Only in-place decryption
    // introduces new blocks without mounting this component again.
    scan();

    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    };
    document.addEventListener('content:decrypted', refresh);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('content:decrypted', refresh);
    };
  }, [scan]);

  function toolbar({ type, preElement }: ToolbarEntry) {
    switch (type) {
      case 'code':
        return <CodeBlockToolbar preElement={preElement} enableCopy={enableCopy} enableFullscreen={enableFullscreen} />;
      case 'mermaid':
        return <MermaidToolbar preElement={preElement} />;
      case 'infographic':
        return <InfographicToolbar preElement={preElement} />;
      case 'quiz':
        return <QuizBlock element={preElement} />;
      case 'friend-links':
        return <FriendLinksGrid gridElement={preElement} />;
      case 'audio':
        return <AudioPlayer element={preElement} />;
      case 'video':
        return <VideoPlayer element={preElement} />;
      case 'note':
        return <NoteBlockIcon noteType={extractNoteType(preElement)} />;
      case 'encrypted':
        return <EncryptedBlock element={preElement} />;
      case 'encrypted-post':
        return <EncryptedPost element={preElement} />;
    }
  }

  return entries.map((entry) => createPortal(toolbar(entry), entry.mountPoint, entry.id));
}
