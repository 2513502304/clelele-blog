import { useCallback, useEffect, useRef, useState } from 'react';

// New objects restart the timer even for two identical, immediately resolved writes.
type Feedback = { state: 'copied' | 'failed' };

/** Announce a rejected write as well as a successful one. Only the latest click owns the feedback. */
export function useCopyToClipboard() {
  const [feedback, setFeedback] = useState<Feedback>();
  const attempt = useRef(0);

  useEffect(
    () => () => {
      attempt.current++;
    },
    [],
  );
  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(undefined), feedback.state === 'failed' ? 4500 : 2000);
    return () => clearTimeout(timeout);
  }, [feedback]);

  const copy = useCallback(async (text: string) => {
    const id = ++attempt.current;
    setFeedback(undefined);
    try {
      await navigator.clipboard.writeText(text);
      if (id === attempt.current) setFeedback({ state: 'copied' });
    } catch {
      if (id === attempt.current) setFeedback({ state: 'failed' });
    }
  }, []);

  return { copied: feedback?.state === 'copied', failed: feedback?.state === 'failed', copy };
}
