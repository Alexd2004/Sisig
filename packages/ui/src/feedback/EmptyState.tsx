import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { StateAction, StateView } from './StateView';

export interface EmptyStateProps {
  /** Decorative artwork (hidden from screen readers). */
  illustration?: React.ReactNode;
  /** What is empty, for example 'No favourites yet'. */
  title: string;
  /** How to fill it, for example 'Tap the heart on any dish to save it here.' */
  body?: string;
  /** Required: an empty state always offers a way forward. */
  action: StateAction;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A screen or section with nothing to show yet, with one action that fixes that. */
export function EmptyState({
  illustration,
  title,
  body,
  action,
  style,
  testID,
}: EmptyStateProps): JSX.Element {
  return (
    <StateView
      illustration={illustration}
      title={title}
      body={body}
      actionLabel={action.label}
      onAction={action.onPress}
      actionHint={action.accessibilityHint}
      style={style}
      testID={testID}
    />
  );
}
