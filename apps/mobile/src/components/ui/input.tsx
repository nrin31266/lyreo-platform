import type { ComponentProps, ReactNode } from 'react';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from './text';
import { useSafeThemeColors } from './use-safe-theme';

export type InputProps = ComponentProps<typeof TextInput> & {
  label?: string;
  helperText?: string;
  error?: string;
  leftSlot?: ReactNode;
  rightSlot?: ReactNode;
  containerClassName?: string;
};

export function Input({
  label,
  helperText,
  error,
  leftSlot,
  rightSlot,
  containerClassName,
  className,
  onFocus,
  onBlur,
  ...props
}: InputProps) {
  const colors = useSafeThemeColors();
  const [focused, setFocused] = useState(false);

  return (
    <View className={cn('gap-1.5', containerClassName)}>
      {label ? <Text className="text-sm font-semibold text-foreground">{label}</Text> : null}
      <View
        className={cn(
          'min-h-12 flex-row items-center gap-2 rounded-md border bg-surface px-3',
          error ? 'border-destructive' : focused ? 'border-ring' : 'border-input',
        )}
      >
        {leftSlot ?? null}
        <TextInput
          placeholderTextColor={colors.mutedForeground}
          selectionColor={colors.primary}
          className={cn('min-h-11 flex-1 font-sans text-base text-foreground', className)}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...props}
        />
        {rightSlot ?? null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" className="text-xs font-medium text-destructive">
          {error}
        </Text>
      ) : helperText ? (
        <Text className="text-xs text-muted-foreground">{helperText}</Text>
      ) : null}
    </View>
  );
}
