import { Image, type ImageSource } from 'expo-image';

const moodSources = {
  'surprised-jump': require('../../../assets/mascot/surprised-jump.webp'),
  shocked: require('../../../assets/mascot/shocked.webp'),
  smug: require('../../../assets/mascot/smug.webp'),
  crying: require('../../../assets/mascot/crying.webp'),
  dizzy: require('../../../assets/mascot/dizzy.webp'),
  celebrate: require('../../../assets/mascot/celebrate.webp'),
  'shy-laugh': require('../../../assets/mascot/shy-laugh.webp'),
  thinking: require('../../../assets/mascot/thinking.webp'),
  listening: require('../../../assets/mascot/listening.webp'),
  speaking: require('../../../assets/mascot/speaking.webp'),
  writing: require('../../../assets/mascot/writing.webp'),
  searching: require('../../../assets/mascot/searching.webp'),
  flashcards: require('../../../assets/mascot/flashcards.webp'),
  'grammar-puzzle': require('../../../assets/mascot/grammar-puzzle.webp'),
  'timer-rush': require('../../../assets/mascot/timer-rush.webp'),
  explorer: require('../../../assets/mascot/explorer.webp'),
  'reward-peek': require('../../../assets/mascot/reward-peek.webp'),
  sleeping: require('../../../assets/mascot/sleeping.webp'),
  'network-error': require('../../../assets/mascot/network-error.webp'),
  'empty-chest': require('../../../assets/mascot/empty-chest.webp'),
  'coffee-study': require('../../../assets/mascot/coffee-study.webp'),
  'plus-king': require('../../../assets/mascot/plus-king.webp'),
  'streak-flame': require('../../../assets/mascot/streak-flame.webp'),
  trophy: require('../../../assets/mascot/trophy.webp'),
  reading: require('../../../assets/mascot/reading.webp'),
  flexing: require('../../../assets/mascot/flexing.webp'),
} satisfies Record<string, number | ImageSource>;

export const mascotBrandSources = {
  head: require('../../../assets/brand/head.png'),
  symbol: require('../../../assets/brand/symbol.png'),
  wordmark: require('../../../assets/brand/wordmark.png'),
} satisfies Record<string, number | ImageSource>;

export type MascotMood = keyof typeof moodSources;
export const mascotMoods = Object.keys(moodSources) as MascotMood[];

type MascotProps = {
  mood: MascotMood;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  accessibilityLabel?: string;
};

const sizes = { xs: 24, sm: 40, md: 64, lg: 96, xl: 128 };

export function Mascot({ mood, size = 'md', accessibilityLabel }: MascotProps) {
  const side = sizes[size];
  return (
    <Image
      source={moodSources[mood]}
      contentFit="contain"
      recyclingKey={mood}
      accessible={Boolean(accessibilityLabel)}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no'}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{ width: side, height: side }}
    />
  );
}
