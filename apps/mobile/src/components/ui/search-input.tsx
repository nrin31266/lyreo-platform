import { Search, X } from 'lucide-react-native';
import { ActivityIndicator } from 'react-native';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { Input, type InputProps } from './input';
import { useSafeThemeColors } from './use-safe-theme';

type SearchInputProps = Omit<InputProps, 'leftIcon' | 'rightAction'> & {
  loading?: boolean;
  clearLabel: string;
};

export function SearchInput({ loading, clearLabel, value, onChangeText, placeholder, ...props }: SearchInputProps) {
  const colors = useSafeThemeColors();
  return (
    <Input
      accessibilityRole="search"
      accessibilityLabel={props.label ?? placeholder}
      autoCapitalize="none"
      returnKeyType="search"
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      leftIcon={<Icon icon={Search} size={17} tone="muted" />}
      rightAction={loading ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : value ? (
        <IconButton
          icon={<Icon icon={X} size={16} tone="muted" />}
          accessibilityLabel={clearLabel}
          size="xs"
          onPress={() => onChangeText?.('')}
        />
      ) : null}
      {...props}
    />
  );
}
