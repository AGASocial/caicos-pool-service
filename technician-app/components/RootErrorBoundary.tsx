import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sentry, isSentryEnabled } from '@/lib/observability/sentry';
import { useI18n } from '@/lib/i18n';
import { useAppColors } from '@/lib/theme';

type Props = {
  children: ReactNode;
};

type State = {
  error: Error | null;
  eventId: string | null;
};

class RootErrorBoundaryInner extends Component<
  Props & {
    title: string;
    body: string;
    retry: string;
    errorIdLabel: string;
    textColor: string;
    bg: string;
    border: string;
    tint: string;
  },
  State
> {
  state: State = { error: null, eventId: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    let eventId: string | null = null;
    if (isSentryEnabled()) {
      try {
        eventId = Sentry.captureException(error, {
          extra: { componentStack: info.componentStack },
        });
      } catch {
        // no-op
      }
    }
    this.setState({ eventId });
  }

  render() {
    const { error, eventId } = this.state;
    if (!error) return this.props.children;

    return (
      <View
        style={[styles.container, { backgroundColor: this.props.bg }]}
        accessibilityRole="alert"
      >
        <Text style={[styles.title, { color: this.props.textColor }]}>
          {this.props.title}
        </Text>
        <Text style={[styles.body, { color: this.props.textColor }]}>
          {this.props.body}
        </Text>
        {eventId ? (
          <Text style={[styles.meta, { color: this.props.textColor }]}>
            {this.props.errorIdLabel}: {eventId}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => this.setState({ error: null, eventId: null })}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: this.props.tint,
              opacity: pressed ? 0.85 : 1,
              minHeight: 44,
            },
          ]}
        >
          <Text style={styles.buttonText}>{this.props.retry}</Text>
        </Pressable>
      </View>
    );
  }
}

export function RootErrorBoundary({ children }: Props) {
  const { t } = useI18n();
  const { colors } = useAppColors();

  return (
    <RootErrorBoundaryInner
      title={t('errorBoundary.title')}
      body={t('errorBoundary.body')}
      retry={t('errorBoundary.retry')}
      errorIdLabel={t('errorBoundary.errorId')}
      textColor={colors.text}
      bg={colors.background}
      border={colors.border}
      tint={colors.tint}
    >
      {children}
    </RootErrorBoundaryInner>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  meta: {
    fontSize: 13,
    textAlign: 'center',
    opacity: 0.75,
  },
  button: {
    marginTop: 8,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    minWidth: 140,
    alignItems: 'center',
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 15,
  },
});
