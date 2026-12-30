'use client';

import { XIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { toast } from 'sonner';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';

/** Time to read a success; warnings and errors stay until they are closed. */
const SUCCESS_MS = 4_000;

type Tone = 'success' | 'warning' | 'destructive';

/**
 * Result of an action, in a toast above the page (IMP-006). Rendered where the message would be: it shows
 * the toast when it appears, again when `trigger` changes (the same failure of a second attempt), and takes
 * an error or a warning away when it is not rendered any more. The page itself keeps what the user must
 * read or do next: messages of the fields, questions, states.
 */
export function ResultToast({
  tone,
  text,
  trigger,
  action,
  duration = SUCCESS_MS,
  testId,
}: {
  tone: Tone;
  text: string;
  /** The result this message is about, e.g. the failure object. */
  trigger?: unknown;
  /** One link or button after the text. */
  action?: ReactNode;
  /** Of a success, when there is something to do in it. */
  duration?: number;
  testId?: string;
}) {
  const own = useId();
  const count = useRef(0);
  const latest = useRef(action);
  useEffect(() => {
    latest.current = action;
  });
  useEffect(() => {
    // One success of a kind at a time. For the others a new id each time: a toast that is leaving would
    // take the next one with it.
    const id = tone === 'success' ? (testId ?? own) : `${own}-${count.current++}`;
    toast.custom(
      () => (
        <ToastCard tone={tone} text={text} testId={testId} onClose={() => toast.dismiss(id)}>
          {latest.current}
        </ToastCard>
      ),
      { id, duration: tone === 'success' ? duration : Infinity },
    );
    return () => {
      if (tone !== 'success') toast.dismiss(id);
    };
  }, [own, tone, text, trigger, duration, testId]);
  return null;
}

function ToastCard({
  tone,
  text,
  testId,
  onClose,
  children,
}: {
  tone: Tone;
  text: string;
  testId?: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const t = useTranslations('common');
  return (
    <div className="relative w-full rounded-lg bg-popover font-sans shadow-lg">
      <Notice
        tone={tone}
        role={tone === 'destructive' ? 'alert' : 'status'}
        testId={testId}
        className="pe-12 max-md:py-3.5"
        action={children}
      >
        {text}
      </Notice>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute end-1 top-0.5 max-md:size-11"
        aria-label={t('closeMessage')}
        onClick={onClose}
        data-testid="toast-close"
      >
        <XIcon />
      </Button>
    </div>
  );
}
