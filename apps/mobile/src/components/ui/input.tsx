import type { ComponentProps, ReactNode, Ref } from 'react';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from './text';
import { useSafeThemeColors } from './use-safe-theme';

export type InputProps = ComponentProps<typeof TextInput> & {
  ref?: Ref<TextInput>;
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightAction?: ReactNode;
  leftSlot?: ReactNode;
  rightSlot?: ReactNode;
  containerClassName?: string;
};

export function Input({
  label,
  helperText,
  error,
  leftIcon,
  rightAction,
  leftSlot,
  rightSlot,
  containerClassName,
  className,
  onFocus,
  onBlur,
  style,
  ...props
}: InputProps) {
  const colors = useSafeThemeColors();
  const [focused, setFocused] = useState(false);
  const trailing = rightAction ?? rightSlot;

  return (
    <View className={cn('gap-1', containerClassName)}>
      {label ? <Text className="font-semibold">{label}</Text> : null}
      <View
        className={cn(
          'min-h-12 flex-row items-center gap-2 rounded-xl border bg-muted/40 pl-3 pr-2',
          error ? 'border-destructive' : focused ? 'border-ring' : 'border-input',
        )}
      >
        {leftIcon ?? leftSlot}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? helperText}
          placeholderTextColor={colors.mutedForeground}
          selectionColor={colors.primary}
          className={cn('min-h-12 min-w-0 flex-1 py-2 font-sans text-base text-foreground', className)}
          style={[{ includeFontPadding: false }, style]}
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
        {trailing ? <View className="min-h-12 justify-center">{trailing}</View> : null}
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
