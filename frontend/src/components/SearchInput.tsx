import { SearchIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';

/** Search box: the magnifier, the text, then what `end` adds (a shortcut, a button). */
export function SearchInput({
  end,
  className,
  ...input
}: { end?: ReactNode } & ComponentProps<typeof InputGroupInput>) {
  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput type="search" dir="auto" autoComplete="off" {...input} />
      {end && <InputGroupAddon align="inline-end">{end}</InputGroupAddon>}
    </InputGroup>
  );
}
