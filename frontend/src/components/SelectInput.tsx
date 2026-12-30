'use client';

import type { ComponentProps, ReactNode } from 'react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { tint } from '@/lib/tint';
import { cn } from '@/lib/utils';

export type Choice = {
  value: string;
  label: string;
  /** Colour of the level, for a class or a level. */
  hue?: number | null;
};
export type ChoiceGroup = { label: string; options: Choice[] };

const isGroup = (o: Choice | ChoiceGroup): o is ChoiceGroup => 'options' in o;

function choiceText({ label, hue }: Choice): ReactNode {
  if (hue === undefined || hue === null) return label;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-tint-line" style={tint(hue)} />
      <bdi>{label}</bdi>
    </span>
  );
}

const item = (o: Choice) => (
  <SelectItem key={o.value} value={o.value} label={o.label} data-value={o.value}>
    {choiceText(o)}
  </SelectItem>
);

/** List of choices. The empty value is a choice like another one: "Tous", or `placeholder` ("Choisir…"). */
export function SelectInput({
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  placeholder,
  disabled,
  className,
  ...trigger
}: {
  options: ReadonlyArray<Choice | ChoiceGroup>;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
} & Omit<ComponentProps<typeof SelectTrigger>, 'value' | 'defaultValue' | 'className' | 'name'>) {
  const all = placeholder === undefined ? options : [{ value: '', label: placeholder }, ...options];
  const flat = all.flatMap((o) => (isGroup(o) ? o.options : [o]));
  return (
    <Select
      items={flat.map((o) => ({ value: o.value, label: choiceText(o) }))}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => onValueChange?.(next ?? '')}
      name={name}
      disabled={disabled}
    >
      <SelectTrigger
        data-value={value}
        className={cn(placeholder !== undefined && !value && 'text-muted-foreground', className)}
        {...trigger}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {all.some(isGroup) ? (
          all.map((o) =>
            isGroup(o) ? (
              <SelectGroup key={o.label}>
                <SelectLabel>{o.label}</SelectLabel>
                {o.options.map(item)}
              </SelectGroup>
            ) : (
              <SelectGroup key={o.value}>{item(o)}</SelectGroup>
            ),
          )
        ) : (
          <SelectGroup>{(all as Choice[]).map(item)}</SelectGroup>
        )}
      </SelectContent>
    </Select>
  );
}
