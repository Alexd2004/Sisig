import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useThemedStyles, type AppColors } from '@sisig/ui';

interface PlaceholderScreenProps {
  title: string;
  note: string;
  /** Optional brand art shown above the title (the welcome screen shows the wordmark). */
  hero?: ReactNode;
  children?: ReactNode;
}

const createStyles = (c: AppColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.background,
      padding: 24,
    },
    hero: {
      marginBottom: 24,
    },
    title: {
      fontSize: 24,
      fontWeight: 'bold',
      marginBottom: 12,
    },
    note: {
      fontSize: 14,
      color: c.foregroundMuted,
      textAlign: 'center',
      marginBottom: 24,
    },
  });

/** Stand-in body for a route whose real screen is built in a later ticket. */
export function PlaceholderScreen({
  title,
  note,
  hero,
  children,
}: PlaceholderScreenProps): JSX.Element {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.container}>
      {hero ? <View style={styles.hero}>{hero}</View> : null}
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.note}>{note}</Text>
      {children}
    </View>
  );
}
