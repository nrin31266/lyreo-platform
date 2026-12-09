import { Search, X } from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';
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
      leftIcon={<Icon icon={Search} size="inline" tone="muted" />}
      rightAction={loading || value ? (
        <View className="flex-row items-center gap-1">
          {loading ? <ActivityIndicator accessible accessibilityRole="progressbar" size="small" color={colors.primary} /> : null}
          {value ? <IconButton
            icon={<Icon icon={X} size="inline" tone="muted" />}
            accessibilityLabel={clearLabel}
            onPress={() => onChangeText?.('')}
          /> : null}
        </View>
      ) : null}
      {...props}
    />
  );
}
