import { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { useAppColors } from '@/lib/theme';

type Severity = 'info' | 'warning' | 'critical';

type StatusRow = {
  id: string;
  severity: Severity;
  message_en: string;
  message_es: string;
  link_url: string | null;
  starts_at: string;
};

const POLL_MS = 60_000;
const DISMISS_PREFIX = 'cadenza_system_status_dismissed:';

const SEVERITY_RANK: Record<Severity, number> = {
  info: 1,
  warning: 2,
  critical: 3,
};

function pickEffective(rows: StatusRow[]): StatusRow | null {
  if (!rows.length) return null;
  return [...rows].sort((a, b) => {
    const sev = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sev !== 0) return sev;
    return new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime();
  })[0];
}

function severityColors(severity: Severity, isDark: boolean) {
  if (severity === 'critical') {
    return isDark
      ? { bg: '#450a0a', text: '#fecaca', border: '#f87171' }
      : { bg: '#fee2e2', text: '#7f1d1d', border: '#b91c1c' };
  }
  if (severity === 'warning') {
    return isDark
      ? { bg: '#451a03', text: '#fde68a', border: '#fbbf24' }
      : { bg: '#fef3c7', text: '#78350f', border: '#b45309' };
  }
  return isDark
    ? { bg: '#0c4a6e', text: '#e0f2fe', border: '#38bdf8' }
    : { bg: '#e0f2fe', text: '#0c4a6e', border: '#0284c7' };
}

export function SystemStatusBanner() {
  const { t, locale } = useI18n();
  const { isDark } = useAppColors();
  const [status, setStatus] = useState<StatusRow | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setReady(true);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('cadenza_system_status')
        .select('id, severity, message_en, message_es, link_url, starts_at')
        .eq('active', true);

      if (error || !data) {
        setStatus(null);
        setReady(true);
        return;
      }

      const next = pickEffective(data as StatusRow[]);
      setStatus(next);
      if (next && next.severity !== 'critical') {
        const key = `${DISMISS_PREFIX}${next.id}`;
        const stored = await AsyncStorage.getItem(key);
        setDismissed(stored === '1');
      } else {
        setDismissed(false);
      }
    } catch {
      setStatus(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => {
      void refresh();
    }, POLL_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [refresh]);

  if (!ready || !status) return null;
  if (status.severity !== 'critical' && dismissed) return null;

  const palette = severityStyles(status.severity, isDark);
  const message = locale.startsWith('es') ? status.message_es : status.message_en;
  const severityLabel =
    status.severity === 'critical'
      ? t('systemStatus.severityCritical')
      : status.severity === 'warning'
        ? t('systemStatus.severityWarning')
        : t('systemStatus.severityInfo');

  return (
    <View
      accessibilityRole={status.severity === 'critical' ? 'alert' : 'summary'}
      style={[
        styles.banner,
        {
          backgroundColor: palette.bg,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View style={styles.content}>
        <Text style={[styles.title, { color: palette.text }]}>{severityLabel}</Text>
        <Text style={[styles.message, { color: palette.text }]}>{message}</Text>
        {status.link_url ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              void Linking.openURL(status.link_url!);
            }}
            style={styles.linkHit}
          >
            <Text style={[styles.link, { color: palette.text }]}>
              {t('systemStatus.learnMore')}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {status.severity !== 'critical' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('systemStatus.dismiss')}
          onPress={() => {
            void AsyncStorage.setItem(`${DISMISS_PREFIX}${status.id}`, '1');
            setDismissed(true);
          }}
          style={styles.dismiss}
        >
          <Text style={{ color: palette.text, fontSize: 18 }}>×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function severityStyles(severity: Severity, isDark: boolean) {
  return severityColors(severity, isDark);
}

const styles = StyleSheet.create({
  banner: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
    fontWeight: '600',
    fontSize: 14,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
  },
  link: {
    textDecorationLine: 'underline',
    fontSize: 14,
  },
  linkHit: {
    minHeight: 44,
    justifyContent: 'center',
  },
  dismiss: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
