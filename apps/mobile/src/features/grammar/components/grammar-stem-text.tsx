import { Fragment, useMemo } from 'react';
import { Text, type TextVariant } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const BLANK_PATTERN = /(_{2,}|-{3,}|…{2,}|\(\s*\))/g;

type GrammarStemTextProps = {
  text: string;
  filledText?: string | null;
  mode?: 'quiz' | 'review';
  variant?: TextVariant;
  className?: string;
};

export function GrammarStemText({
  text,
  filledText,
  mode = 'quiz',
  variant = 'h3',
  className,
}: GrammarStemTextProps) {
  const segments = useMemo(() => {
    const parts: Array<{ value: string; isBlank: boolean }> = [];
    let lastIndex = 0;
    for (const match of text.matchAll(BLANK_PATTERN)) {
      const start = match.index ?? 0;
      if (start > lastIndex) {
        parts.push({ value: text.slice(lastIndex, start), isBlank: false });
      }
      parts.push({ value: match[0], isBlank: true });
      lastIndex = start + match[0].length;
    }
    if (lastIndex < text.length) {
      parts.push({ value: text.slice(lastIndex), isBlank: false });
    }
    return parts;
  }, [text]);

  const hasBlank = segments.some((seg) => seg.isBlank);
  const cleanFill = filledText?.trim() || null;

  if (!hasBlank) {
    return (
      <Text selectable variant={variant} className={cn('font-medium leading-7 text-foreground', className)}>
        {text}
      </Text>
    );
  }

  return (
    <Text selectable variant={variant} className={cn('font-medium leading-7 text-foreground', className)}>
      {segments.map((segment, index) => {
        if (!segment.isBlank) {
          return <Fragment key={`t-${index}`}>{segment.value}</Fragment>;
        }
        const display = cleanFill ?? '______';
        const blankClass =
          mode === 'review' && cleanFill
            ? 'font-bold text-success underline'
            : cleanFill
              ? 'font-bold text-primary underline'
              : 'font-semibold text-primary';

        return (
          <Text key={`b-${index}`} variant={variant} className={blankClass}>
            {display}
          </Text>
        );
      })}
    </Text>
  );
}
