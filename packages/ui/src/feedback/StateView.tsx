import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Button } from '../Button';
import { Text } from '../Text';
import { Heading } from '../components/Heading';
import { PressHandler } from '../usePressGuard';

export interface StateAction {
  /** Verb-first label, for example 'Browse the menu'. */
  label: string;
  onPress: PressHandler;
  accessibilityHint?: string;
}

interface StateViewProps {
  illustration?: React.ReactNode;
  title: string;
  body?: string;
  actionLabel: string;
  onAction: PressHandler;
  actionHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Shared layout for EmptyState and ErrorState: a centred illustration, title,
 * body and one primary action. The illustration is decorative, so it is hidden
 * from screen readers.
 */
export function StateView({
  illustration,
  title,
  body,
  actionLabel,
  onAction,
  actionHint,
  style,
  testID,
}: StateViewProps): JSX.Element {
  return (
    <View testID={testID} style={[styles.root, style]}>
      {illustration != null && (
        <View
          testID={testID ? `${testID}-illustration` : undefined}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.illustration}
        >
          {illustration}
        </View>
      )}
      <Heading level={2} style={styles.center}>
        {title}
      </Heading>
      {body !== undefined && body !== '' && (
        <Text tone="muted" style={[styles.center, styles.body]}>
          {body}
        </Text>
      )}
      <Button
        title={actionLabel}
        onPress={onAction}
        accessibilityHint={actionHint}
        style={styles.action}
        testID={testID ? `${testID}-action` : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  illustration: {
    marginBottom: 24,
  },
  center: {
    textAlign: 'center',
  },
  body: {
    marginTop: 8,
    maxWidth: 360,
  },
  action: {
    marginTop: 24,
  },
});
