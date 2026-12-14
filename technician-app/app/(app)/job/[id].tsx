import { useEffect, useState, useLayoutEffect, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Switch, Image, Alert, Modal, Platform, useColorScheme } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { resolveUserId } from '@/lib/auth-session';
import { getPhotoUrls, type PhotoRow } from '@/lib/signed-url-cache';
import { getPhotoOverlayInfo, type PhotoOverlayInfo } from '@/lib/photoOverlay';
import { PhotoWithOverlay } from '@/components/PhotoWithOverlay';
import { VoiceNoteRecorder } from '@/components/voice-notes/VoiceNoteRecorder';
import { getUploadBodyFromUri } from '@/lib/uploadPhoto';
import { invalidateJobsList } from '@/lib/jobs-list-invalidation';
import { useI18n } from '@/lib/i18n';
import {
  allCarryForwardAnswered,
  carryForwardKey,
  daysOpen,
  fetchOpenIssuesForProperties,
  initialAnswers,
  issuesForJob,
  reviewOpenIssue,
  unansweredCarryForward,
  type CarryForwardAnswers,
  type CarryForwardIssue,
} from '@/lib/carryForward';
import {
  fetchLastService,
  lastServiceFacts,
  shouldShowLastService,
  type LastService,
} from '@/lib/lastService';
import Colors from '@/constants/Colors';
import {
  CHEMICAL_READINGS,
  EQUIPMENT,
  ISSUE_CATEGORY_OPTIONS,
  VISIT_EXTRAS,
  serviceEventTypesFromExtras,
  type IssueCategoryKey,
} from '@/lib/visitForm';

/** Distance in meters between two WGS84 points (Haversine). */
function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const cc = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * cc;
}

/** Alert.alert is a no-op on Expo web — use window.alert there so errors are visible. */
function showAppAlert(title: string, message?: string) {
  const text = message ? `${title}\n\n${message}` : title;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(text);
    return;
  }
  Alert.alert(title, message);
}

export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useColorScheme() ?? 'light';
  const themeColors = Colors[theme];
  const { t } = useI18n();
  type JobProperty = {
    customer_name: string;
    address: string;
    gate_code: string | null;
    lat: number | null;
    lng: number | null;
  };
  const [job, setJob] = useState<{
    id: string;
    status: string;
    property_id: string;
    company_id: string;
    technician_id: string | null;
    scheduled_date?: string;
    // Supabase nested select may return object or single-element array
    cadenza_properties?: JobProperty | JobProperty[] | null;
  } | null>(null);
  const [started, setStarted] = useState(false);
  const [jobLoaded, setJobLoaded] = useState(false);
  const [reportLoaded, setReportLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationChecking, setLocationChecking] = useState(false);
  const [chemicals, setChemicals] = useState<Record<string, string>>({});
  const [extras, setExtras] = useState<Record<string, boolean>>({});
  const [issueCategories, setIssueCategories] = useState<IssueCategoryKey[]>([]);
  const [otherChemicals, setOtherChemicals] = useState('');
  const [equipment, setEquipment] = useState<Record<string, boolean>>(Object.fromEntries(EQUIPMENT.map((e) => [e.key, true])));
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState(false);
  const [followUpNotes, setFollowUpNotes] = useState('');
  const [photos, setPhotos] = useState<{ uri: string; id?: string; storage_path?: string }[]>([]);
  const [existingReportId, setExistingReportId] = useState<string | null>(null);
  const [jobMenuVisible, setJobMenuVisible] = useState(false);
  const [chemExpanded, setChemExpanded] = useState(false);
  const [equipExpanded, setEquipExpanded] = useState(false);
  const [pendingOverlay, setPendingOverlay] = useState<{
    uri: string;
    width: number;
    height: number;
    overlay: PhotoOverlayInfo;
  } | null>(null);
  const [photoFullScreenIndex, setPhotoFullScreenIndex] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // KAN-153: open issues from earlier visits at this property, each answered Resolved? Yes/No.
  const [carryForward, setCarryForward] = useState<CarryForwardIssue[]>([]);
  const [carryAnswers, setCarryAnswers] = useState<CarryForwardAnswers>({});
  const [carrySaving, setCarrySaving] = useState<string | null>(null);
  const [carryError, setCarryError] = useState<string | null>(null);
  // KAN-155: last completed visit at a shared property (same company), read-only summary.
  const [lastService, setLastService] = useState<LastService | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, backgroundColor: themeColors.background },
        center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: themeColors.background },
        content: { padding: 16, gap: 16 },
        // Customer info card
        customerCard: {
          backgroundColor: themeColors.card,
          borderRadius: 12,
          padding: 16,
          borderWidth: 1,
          borderColor: themeColors.borderSubtle,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.04,
          shadowRadius: 3,
          elevation: 1,
        },
        customerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
        customerInfo: { flex: 1, gap: 4 },
        title: { fontSize: 20, fontWeight: '700', color: themeColors.text, letterSpacing: -0.3 },
        gateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        gateCode: {
          fontSize: 14,
          fontWeight: '500',
          color: themeColors.text,
          backgroundColor: themeColors.inputBgAlt,
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 4,
          overflow: 'hidden',
        },
        address: { fontSize: 14, color: themeColors.muted, fontWeight: '500' },
        status: { fontSize: 13, color: themeColors.mutedSecondary },
        directionsBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          height: 36,
          paddingHorizontal: 16,
          borderRadius: 8,
          backgroundColor: themeColors.inputBgAlt,
          marginTop: 8,
          alignSelf: 'flex-start',
        },
        directionsBtnText: { fontSize: 14, fontWeight: '500', color: themeColors.text },
        // Menu modal
        menuBackdrop: { flex: 1, backgroundColor: themeColors.overlay, justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 56, paddingRight: 20 },
        menuCard: {
          backgroundColor: themeColors.card,
          borderRadius: 12,
          minWidth: 220,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.15,
          shadowRadius: 12,
          elevation: 8,
        },
        menuOption: { paddingVertical: 16, paddingHorizontal: 20 },
        menuOptionText: { fontSize: 16, fontWeight: '500', color: themeColors.text },
        menuOptionCancel: { color: themeColors.muted },
        // Location warning
        locationWarning: {
          padding: 16,
          backgroundColor: themeColors.warningBg,
          borderRadius: 12,
          borderLeftWidth: 4,
          borderLeftColor: themeColors.warningBorder,
        },
        locationWarningText: { fontSize: 14, color: themeColors.warningText },
        // Start/action buttons
        startButton: {
          backgroundColor: themeColors.buttonPrimary,
          padding: 18,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 12,
          shadowColor: themeColors.buttonPrimaryShadow,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 1,
          shadowRadius: 12,
          elevation: 4,
        },
        startButtonText: { color: themeColors.buttonPrimaryText, fontWeight: '700', fontSize: 18, letterSpacing: 0.5 },
        cantServiceButton: {
          borderWidth: 1,
          borderColor: themeColors.buttonDanger,
          borderRadius: 12,
          padding: 16,
          alignItems: 'center',
        },
        cantServiceButtonText: { color: themeColors.buttonDanger, fontWeight: '600', fontSize: 16 },
        // Section cards
        sectionCard: {
          backgroundColor: themeColors.card,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: themeColors.borderSubtle,
          overflow: 'hidden',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.04,
          shadowRadius: 3,
          elevation: 1,
        },
        sectionHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: themeColors.borderSubtle,
          backgroundColor: themeColors.sectionHeaderBg,
        },
        sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        sectionIcon: {
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
        },
        sectionIconText: { fontSize: 16 },
        sectionTitle: { fontSize: 16, fontWeight: '700', color: themeColors.text },
        // Chemical readings grid
        chemGrid: {
          padding: 16,
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 16,
        },
        chemField: { width: '46%' },
        chemFieldFull: { width: '100%' },
        chemLabel: {
          fontSize: 11,
          fontWeight: '600',
          color: themeColors.muted,
          textTransform: 'uppercase',
          letterSpacing: 0.8,
          marginBottom: 6,
        },
        chemInput: {
          borderWidth: 1,
          borderColor: themeColors.border,
          borderRadius: 8,
          paddingHorizontal: 12,
          height: 48,
          backgroundColor: themeColors.inputBg,
          color: themeColors.text,
          fontSize: 18,
          fontVariant: ['tabular-nums'],
        },
        // Task toggle rows
        taskRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderBottomWidth: 1,
          borderBottomColor: themeColors.divider,
        },
        taskRowLast: { borderBottomWidth: 0 },
        taskLabel: { fontSize: 16, fontWeight: '500', color: themeColors.text },
        sectionHint: {
          fontSize: 13,
          color: themeColors.muted,
          paddingHorizontal: 16,
          paddingBottom: 12,
          lineHeight: 18,
        },
        chipRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          paddingHorizontal: 16,
          paddingBottom: 16,
        },
        chip: {
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: themeColors.border,
          backgroundColor: themeColors.chipBgAlt,
        },
        chipSelected: {
          backgroundColor: themeColors.chipBg,
          borderColor: themeColors.tint,
        },
        chipText: { fontSize: 14, fontWeight: '600', color: themeColors.chipText },
        chipTextSelected: { color: themeColors.text },
        chemicalNoteInput: {
          marginHorizontal: 16,
          marginBottom: 16,
          borderWidth: 1,
          borderColor: themeColors.border,
          borderRadius: 8,
          paddingHorizontal: 12,
          paddingVertical: 10,
          fontSize: 15,
          color: themeColors.text,
          backgroundColor: themeColors.inputBg,
        },
        photoHint: {
          fontSize: 13,
          color: themeColors.muted,
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: 8,
        },
        // Equipment section
        equipmentRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingVertical: 12,
        },
        equipmentBody: { padding: 16, gap: 12 },
        // Notes
        notesCard: {
          backgroundColor: themeColors.card,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: themeColors.borderSubtle,
          overflow: 'hidden',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.04,
          shadowRadius: 3,
          elevation: 1,
        },
        notesInput: {
          padding: 16,
          minHeight: 88,
          fontSize: 16,
          color: themeColors.text,
          textAlignVertical: 'top',
        },
        // Photos section
        photoActions: { flexDirection: 'row', gap: 12, padding: 16 },
        photoButton: {
          flex: 1,
          height: 48,
          backgroundColor: themeColors.photoButtonBg,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 2,
          borderStyle: 'dashed',
          borderColor: themeColors.border,
        },
        photoButtonText: { fontSize: 14, fontWeight: '600', color: themeColors.muted },
        photoThumbs: { paddingHorizontal: 16, paddingBottom: 16 },
        photoThumbsContent: { gap: 12, paddingRight: 20 },
        thumbWrap: { position: 'relative' },
        thumb: { width: 90, height: 90, borderRadius: 12, backgroundColor: themeColors.thumbBg },
        removeThumb: { position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
        removeThumbText: { color: '#fff', fontSize: 14, lineHeight: 16 },
        photoFullScreenBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center' },
        photoFullScreenImage: { width: '100%', height: '100%' },
        photoFullScreenClose: { position: 'absolute', top: 48, right: 24, width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
        photoFullScreenCloseText: { color: '#fff', fontSize: 28, lineHeight: 32, fontWeight: '300' },
        // Follow-up
        followUpRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: themeColors.card,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: themeColors.borderSubtle,
          paddingHorizontal: 16,
          paddingVertical: 14,
        },
        followUpInput: {
          backgroundColor: themeColors.card,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: themeColors.borderSubtle,
          padding: 16,
          minHeight: 88,
          fontSize: 16,
          color: themeColors.text,
          textAlignVertical: 'top',
        },
        // Previous open issues (carry-forward)
        priorCard: {
          backgroundColor: themeColors.card,
          borderRadius: 12,
          padding: 16,
          gap: 12,
          borderWidth: 1,
          borderColor: themeColors.warningBorder,
        },
        priorTitle: { fontSize: 16, fontWeight: '700', color: themeColors.text },
        priorHint: { fontSize: 13, color: themeColors.muted },
        priorItem: {
          gap: 8,
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: themeColors.borderSubtle,
        },
        priorMeta: { fontSize: 12, fontWeight: '600', color: themeColors.muted },
        priorSummary: { fontSize: 15, color: themeColors.text },
        priorAnswerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        priorQuestion: { fontSize: 14, fontWeight: '600', color: themeColors.text, marginRight: 4 },
        priorAnswerBtn: {
          minWidth: 64,
          minHeight: 44,
          paddingHorizontal: 16,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: themeColors.border,
          alignItems: 'center',
          justifyContent: 'center',
        },
        priorAnswerBtnActive: {
          backgroundColor: themeColors.buttonPrimary,
          borderColor: themeColors.buttonPrimary,
        },
        priorAnswerText: { fontSize: 15, fontWeight: '700', color: themeColors.text },
        priorAnswerTextActive: { color: themeColors.buttonPrimaryText },
        priorError: { fontSize: 13, color: '#dc2626' },
        // Last service (shared property)
        lastServiceCard: {
          backgroundColor: themeColors.card,
          borderRadius: 12,
          padding: 16,
          gap: 6,
          borderWidth: 1,
          borderColor: themeColors.border,
        },
        lastServiceTitle: { fontSize: 16, fontWeight: '700', color: themeColors.text },
        lastServiceMeta: { fontSize: 13, color: themeColors.muted },
        lastServiceLine: { fontSize: 15, color: themeColors.text },
        // Complete button
        completeButton: {
          backgroundColor: themeColors.buttonPrimary,
          borderRadius: 12,
          padding: 18,
          alignItems: 'center',
          marginTop: 8,
          marginBottom: 32,
          shadowColor: themeColors.buttonPrimaryShadow,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 1,
          shadowRadius: 12,
          elevation: 4,
        },
        completeButtonText: { color: themeColors.buttonPrimaryText, fontWeight: '700', fontSize: 16 },
      }),
    [theme]
  );

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setJobLoaded(false);
    setReportLoaded(false);

    (async () => {
      const [jobRes, reportRes] = await Promise.all([
        supabase
          .from('cadenza_service_jobs')
          .select('id, status, property_id, company_id, technician_id, scheduled_date, cadenza_properties(customer_name, address, gate_code, lat, lng)')
          .eq('id', id)
          .single(),
        supabase
          .from('cadenza_service_reports')
          .select('id, ph_level, chlorine_level, alkalinity, calcium_hardness, cyanuric_acid, salt_level, water_temp_f, skimmed, vacuumed, brushed, emptied_baskets, backwashed, cleaned_filter, pump_ok, filter_ok, heater_ok, cleaner_ok, notes, follow_up_needed, follow_up_notes, issue_categories, other_chemicals, service_event_types')
          .eq('job_id', id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (cancelled) return;

      const jobData = jobRes.data;
      if (jobData) {
        setJob(jobData as typeof job);
        const status = (jobData as { status?: string }).status;
        setStarted(status === 'in_progress' || status === 'completed');
      }
      setJobLoaded(true);

      const reportRow = reportRes.data;
      if (!reportRow) {
        setExistingReportId(null);
        setPhotos([]);
        setReportLoaded(true);
        return;
      }

      const r = reportRow as Record<string, unknown>;
      const reportId = r.id as string;
      setExistingReportId(reportId);
      setChemicals({
        ph_level: r.ph_level != null ? String(r.ph_level) : '',
        chlorine_level: r.chlorine_level != null ? String(r.chlorine_level) : '',
        alkalinity: r.alkalinity != null ? String(r.alkalinity) : '',
        calcium_hardness: r.calcium_hardness != null ? String(r.calcium_hardness) : '',
        cyanuric_acid: r.cyanuric_acid != null ? String(r.cyanuric_acid) : '',
        salt_level: r.salt_level != null ? String(r.salt_level) : '',
        water_temp_f: r.water_temp_f != null ? String(r.water_temp_f) : '',
      });
      {
        const eventTypes = Array.isArray(r.service_event_types)
          ? (r.service_event_types as string[])
          : [];
        const nextExtras: Record<string, boolean> = {
          cleaned_filter: Boolean(r.cleaned_filter) || eventTypes.includes('filter_cleaning'),
          vacuumed: Boolean(r.vacuumed),
          salt_chemicals: Boolean(r.other_chemicals) || eventTypes.includes('salt_addition'),
          low_water: eventTypes.includes('low_water_level'),
          filter_change: eventTypes.includes('filter_change'),
          o_ring_replacement: eventTypes.includes('o_ring_replacement'),
        };
        setExtras(nextExtras);
      }
      const loadedIssues = Array.isArray(r.issue_categories)
        ? (r.issue_categories as string[]).filter((k): k is IssueCategoryKey =>
            ISSUE_CATEGORY_OPTIONS.some((o) => o.key === k)
          )
        : [];
      setIssueCategories(loadedIssues);
      setOtherChemicals((r.other_chemicals as string) ?? '');
      setEquipment({
        pump_ok: r.pump_ok !== false,
        filter_ok: r.filter_ok !== false,
        heater_ok: r.heater_ok !== false,
        cleaner_ok: r.cleaner_ok !== false,
      });
      setNotes((r.notes as string) ?? '');
      setFollowUp(Boolean(r.follow_up_needed));
      setFollowUpNotes((r.follow_up_notes as string) ?? '');
      setReportLoaded(true);

      const { data: photoRows } = await supabase
        .from('cadenza_report_photos')
        .select('id, storage_path, storage_tier, archive_key')
        .eq('report_id', reportId);
      if (cancelled) return;
      if (!photoRows?.length) {
        setPhotos([]);
        return;
      }

      const signedUrls = await getPhotoUrls(photoRows as PhotoRow[]);
      if (cancelled) return;

      const photoList = photoRows
        .map((p: { id: string; storage_path: string }, i: number) => ({
          uri: signedUrls[i] ?? '',
          id: p.id,
          storage_path: p.storage_path,
        }))
        .filter((x) => x.uri);
      setPhotos(photoList);
    })();

    return () => { cancelled = true; };
  }, [id]);

  const propertyId = job?.property_id ?? null;
  useEffect(() => {
    if (!id || !propertyId) {
      setCarryForward([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const issues = issuesForJob(await fetchOpenIssuesForProperties([propertyId]), {
          id,
          property_id: propertyId,
        });
        if (cancelled) return;
        setCarryForward(issues);
        setCarryAnswers(initialAnswers(issues, id));
        setCarryError(null);
      } catch (e) {
        console.warn('[carry-forward] could not load previous open issues', e);
        if (!cancelled) setCarryError(t('jobDetail.priorIssuesLoadError'));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, propertyId]);

  // KAN-155: compact "Last service" card, only for shared properties with a prior completed visit.
  const jobCompanyId = job?.company_id ?? null;
  useEffect(() => {
    if (!id || !propertyId || !jobCompanyId) {
      setLastService(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const summary = await fetchLastService({ propertyId, companyId: jobCompanyId, currentJobId: id });
        if (!cancelled) setLastService(summary);
      } catch (e) {
        console.warn('[last-service] could not load last service', e);
        if (!cancelled) setLastService(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, propertyId, jobCompanyId]);

  async function answerCarryForward(issue: CarryForwardIssue, resolved: boolean) {
    if (!id) return;
    const key = carryForwardKey(issue);
    setCarrySaving(key);
    setCarryError(null);
    try {
      await reviewOpenIssue({ source: issue.source, id: issue.id, reviewJobId: id, resolved });
      setCarryAnswers((prev) => ({ ...prev, [key]: resolved }));
    } catch (e) {
      console.warn('[carry-forward] review failed', e);
      setCarryError(t('jobDetail.priorIssuesSaveError'));
    } finally {
      setCarrySaving(null);
    }
  }

  useLayoutEffect(() => {
    if (!started) {
      navigation.setOptions({ headerRight: undefined });
      return;
    }
    navigation.setOptions({
      headerRight: () => (
        <Pressable onPress={openJobMenu} style={{ padding: 8 }} hitSlop={12}>
          <Ionicons name="ellipsis-vertical" size={24} color={themeColors.text} />
        </Pressable>
      ),
    });
  }, [started, navigation, themeColors.text]);

  useEffect(() => {
    if (!job || started) return;
    const prop = Array.isArray(job.cadenza_properties) ? job.cadenza_properties[0] : job.cadenza_properties;
    const lat = prop?.lat ?? null;
    const lng = prop?.lng ?? null;
    if (lat == null || lng == null) return;

    let cancelled = false;
    setLocationError(null);
    setLocationChecking(true);
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || cancelled) {
          if (!cancelled) {
            setLocationError('locationDenied');
            setLocationChecking(false);
          }
          return;
        }
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (cancelled) return;
        const meters = haversineMeters(loc.coords.latitude, loc.coords.longitude, lat, lng);
        setDistanceMeters(meters);
      } catch (e) {
        if (!cancelled) setLocationError('locationUnavailable');
      } finally {
        if (!cancelled) setLocationChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, [job, started]);

  async function handleOnMyWay() {
    if (!id) return;
    setActionError(null);
    const userId = await resolveUserId();
    if (!userId) {
      const msg = t('jobDetail.notAssigned');
      setActionError(msg);
      showAppAlert(t('jobDetail.couldNotStart'), msg);
      return;
    }
    const { error } = await supabase
      .from('cadenza_service_jobs')
      .update({ status: 'en_route', en_route_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      const msg = error.message ?? t('jobDetail.notAssigned');
      setActionError(msg);
      showAppAlert(t('jobDetail.couldNotStart'), msg);
      return;
    }
    if (job) {
      setJob({ ...job, status: 'en_route' });
    }
  }

  async function handleStart() {
    if (!id) return;
    setActionError(null);
    const userId = await resolveUserId();
    if (!userId) {
      const msg = t('jobDetail.notAssigned');
      setActionError(msg);
      showAppAlert(t('jobDetail.couldNotStart'), msg);
      return;
    }
    const { error } = await supabase
      .from('cadenza_service_jobs')
      .update({ status: 'in_progress' })
      .eq('id', id);
    if (error) {
      const msg = error.message ?? t('jobDetail.notAssigned');
      setActionError(msg);
      showAppAlert(t('jobDetail.couldNotStart'), msg);
      return;
    }
    if (job) {
      setJob({ ...job, status: 'in_progress' });
    }
    setStarted(true);
  }

  async function takePhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      showAppAlert(t('jobDetail.permissionNeeded'), t('jobDetail.cameraPermission'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.4,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const overlay = await getPhotoOverlayInfo();
      const w = asset.width ?? 1080;
      const h = asset.height ?? 1920;
      setPendingOverlay({ uri: asset.uri, width: w, height: h, overlay });
    }
  }

  async function pickFromGallery() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      showAppAlert(t('jobDetail.permissionNeeded'), t('jobDetail.galleryPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      quality: 0.4,
      allowsMultipleSelection: true,
    });
    if (!result.canceled) {
      setPhotos((prev) => [...prev, ...result.assets.map((a) => ({ uri: a.uri }))]);
    }
  }

  async function removePhoto(index: number) {
    const photo = photos[index];
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    if (photoFullScreenIndex === index) setPhotoFullScreenIndex(null);
    else if (photoFullScreenIndex != null && photoFullScreenIndex > index) setPhotoFullScreenIndex(photoFullScreenIndex - 1);
    if (photo.id) {
      if (photo.storage_path) {
        await supabase.storage.from('report-photos').remove([photo.storage_path]);
      }
      const { error } = await supabase
        .from('cadenza_report_photos')
        .update({ is_deleted: true })
        .eq('id', photo.id)
        .eq('is_deleted', false);
      if (error) {
        showAppAlert(
          t('jobDetail.couldNotRemovePhoto'),
          error.message ?? t('jobDetail.deletePhotoFailed')
        );
      }
    }
  }

  function confirmRemovePhoto(index: number) {
    if (Platform.OS === 'web') {
      // window.confirm returns boolean; Alert.alert button callbacks don't work on web.
      const ok =
        typeof window !== 'undefined' &&
        typeof window.confirm === 'function' &&
        window.confirm(`${t('jobDetail.deletePhotoTitle')}\n\n${t('jobDetail.deletePhotoMessage')}`);
      if (ok) void removePhoto(index);
      return;
    }
    Alert.alert(t('jobDetail.deletePhotoTitle'), t('jobDetail.deletePhotoMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => removePhoto(index) },
    ]);
  }

  async function handleComplete() {
    if (!id || !job) return;
    setActionError(null);
    // AC-7: every visible previous open issue needs Yes or No; unanswered items stay open.
    if (!allCarryForwardAnswered(carryForward, carryAnswers)) {
      const msg = t('jobDetail.priorIssuesRequiredMessage', {
        count: unansweredCarryForward(carryForward, carryAnswers).length,
      });
      setActionError(msg);
      showAppAlert(t('jobDetail.priorIssuesRequiredTitle'), msg);
      return;
    }
    if (photos.length === 0) {
      const msg = t('jobDetail.photoRequiredMessage');
      setActionError(msg);
      showAppAlert(t('jobDetail.photoRequired'), msg);
      return;
    }
    const userId = await resolveUserId();
    if (!userId) {
      const msg = t('jobDetail.notAssigned');
      setActionError(msg);
      showAppAlert(t('common.error'), msg);
      return;
    }
    const needsFollowUp = followUp || issueCategories.length > 0 || Boolean(extras.low_water);
    setSaving(true);
    try {
      const reportPayload = {
        job_id: id,
        company_id: job.company_id,
        technician_id: userId,
        ph_level: chemicals.ph_level ? parseFloat(chemicals.ph_level) : null,
        chlorine_level: chemicals.chlorine_level ? parseFloat(chemicals.chlorine_level) : null,
        alkalinity: chemicals.alkalinity ? parseFloat(chemicals.alkalinity) : null,
        calcium_hardness: chemicals.calcium_hardness ? parseFloat(chemicals.calcium_hardness) : null,
        cyanuric_acid: chemicals.cyanuric_acid ? parseFloat(chemicals.cyanuric_acid) : null,
        salt_level: chemicals.salt_level ? parseFloat(chemicals.salt_level) : null,
        water_temp_f: chemicals.water_temp_f ? parseFloat(chemicals.water_temp_f) : null,
        skimmed: false,
        vacuumed: extras.vacuumed ?? false,
        brushed: false,
        emptied_baskets: false,
        backwashed: extras.cleaned_filter ?? false,
        cleaned_filter: extras.cleaned_filter ?? false,
        pump_ok: equipment.pump_ok ?? true,
        filter_ok: equipment.filter_ok ?? true,
        heater_ok: equipment.heater_ok ?? true,
        cleaner_ok: equipment.cleaner_ok ?? true,
        issue_categories: issueCategories,
        other_chemicals: extras.salt_chemicals && otherChemicals.trim() ? otherChemicals.trim() : null,
        service_event_types: serviceEventTypesFromExtras(extras),
        notes: notes || null,
        follow_up_needed: needsFollowUp,
        follow_up_notes: needsFollowUp ? followUpNotes || null : null,
      };

      let reportId: string;
      if (existingReportId) {
        const { error: updateErr } = await supabase
          .from('cadenza_service_reports')
          .update(reportPayload)
          .eq('id', existingReportId);
        if (updateErr) {
          const msg = updateErr.message ?? t('jobDetail.failedUpdateReport');
          setActionError(msg);
          showAppAlert(t('common.error'), msg);
          return;
        }
        reportId = existingReportId;
      } else {
        const { data: reportRow, error: reportErr } = await supabase
          .from('cadenza_service_reports')
          .insert(reportPayload)
          .select('id')
          .single();
        if (reportErr) {
          const msg = reportErr.message ?? t('jobDetail.failedSaveReport');
          setActionError(msg);
          showAppAlert(t('common.error'), msg);
          return;
        }
        reportId = reportRow.id;
      }

      const { error: updateJobErr } = await supabase.from('cadenza_service_jobs').update({ status: 'completed' }).eq('id', id);
      if (updateJobErr) {
        const msg = updateJobErr.message ?? t('jobDetail.failedUpdateJobStatus');
        setActionError(msg);
        showAppAlert(t('common.error'), msg);
        return;
      }

      const dateStr =
        job.scheduled_date != null
          ? String(job.scheduled_date).slice(0, 10)
          : new Date().toISOString().slice(0, 10);

      let photoErrors = 0;
      for (const photo of photos) {
        if (photo.storage_path) continue;
        try {
          const fileName = `${job.company_id}/${dateStr}/${job.property_id}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
          const body = await getUploadBodyFromUri(photo.uri);
          const { error: uploadErr } = await supabase.storage
            .from('report-photos')
            .upload(fileName, body, { contentType: 'image/jpeg' });
          if (!uploadErr) {
            await supabase.from('cadenza_report_photos').insert({
              report_id: reportId,
              company_id: job.company_id,
              storage_path: fileName,
              photo_type: 'general',
            });
          } else {
            photoErrors += 1;
          }
        } catch (_err) {
          photoErrors += 1;
        }
      }

      if (photoErrors > 0) {
        showAppAlert(
          t('jobDetail.reportSaved'),
          t('jobDetail.photosUploadFailed', { count: photoErrors })
        );
      }
      invalidateJobsList();
      router.back();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('jobDetail.failedSaveReport');
      setActionError(msg);
      showAppAlert(t('common.error'), msg);
    } finally {
      setSaving(false);
    }
  }

  function openJobMenu() {
    setJobMenuVisible(true);
  }

  function closeJobMenu() {
    setJobMenuVisible(false);
  }

  function handleCantServiceFromMenu() {
    closeJobMenu();
    if (id) router.push(`/(app)/job/${id}/cant-service`);
  }

  async function handlePutOnHold() {
    closeJobMenu();
    if (!id) return;
    const { error } = await supabase.from('cadenza_service_jobs').update({ status: 'pending' }).eq('id', id);
    if (error) {
      showAppAlert(t('common.error'), error.message ?? t('jobDetail.failedUpdateJob'));
      return;
    }
    invalidateJobsList();
    router.back();
  }

  if (!jobLoaded || !job) {
    return (
      <View style={styles.center} testID="tech-job-detail">
        <Text style={{ color: themeColors.text }}>{t('common.loadingJob')}</Text>
      </View>
    );
  }

  const prop = Array.isArray(job.cadenza_properties) ? job.cadenza_properties[0] : job.cadenza_properties;

  const distanceWarningText =
    distanceMeters != null && distanceMeters > 500
      ? (() => {
          const ft = distanceMeters * 3.28084;
          const distance =
            ft >= 5280
              ? `${(ft / 5280).toFixed(1)} ${t('jobDetail.distanceMiles')}`
              : `${Math.round(ft)} ${t('jobDetail.distanceFeet')}`;
          return t('jobDetail.tooFarAway', { distance });
        })()
      : null;

  const locationErrorText = locationError
    ? t('jobDetail.distanceCheckSkipped', {
        error:
          locationError === 'locationDenied'
            ? t('jobDetail.locationDenied')
            : t('jobDetail.locationUnavailable'),
      })
    : null;

  return (
    <View style={styles.container} testID="tech-job-detail">
    <ScrollView style={{ flex: 1 }}>
      <View style={styles.content}>
        {actionError != null && (
          <View style={styles.locationWarning} testID="job-action-error">
            <Text style={styles.locationWarningText}>{actionError}</Text>
          </View>
        )}

        {/* Customer Info Card */}
        <View style={styles.customerCard}>
          <View style={styles.customerInfo}>
            <Text style={styles.title}>{prop?.customer_name ?? '\u2014'}</Text>
            {prop?.gate_code && (
              <View style={styles.gateRow}>
                <Text style={styles.address}>{t('jobDetail.gate')}</Text>
                <Text style={styles.gateCode}>{prop.gate_code}</Text>
              </View>
            )}
            <Text style={styles.address}>{prop?.address ?? ''}</Text>
            <Text style={styles.status} testID="job-status">
              {t('jobDetail.status', { status: job.status })}
            </Text>
            <View style={styles.directionsBtn}>
              <Text style={styles.directionsBtnText}>{t('jobDetail.directions')}</Text>
            </View>
          </View>
        </View>

        <Modal visible={jobMenuVisible} transparent animationType="fade">
          <Pressable style={styles.menuBackdrop} onPress={closeJobMenu}>
            <Pressable style={styles.menuCard} onPress={() => {}}>
              <Pressable style={styles.menuOption} onPress={handleCantServiceFromMenu}>
                <Text style={styles.menuOptionText}>{t('jobDetail.cantService')}</Text>
              </Pressable>
              <Pressable style={styles.menuOption} onPress={handlePutOnHold}>
                <Text style={styles.menuOptionText}>{t('jobDetail.putOnHold')}</Text>
              </Pressable>
              <Pressable style={styles.menuOption} onPress={closeJobMenu}>
                <Text style={[styles.menuOptionText, styles.menuOptionCancel]}>{t('common.cancel')}</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>

        {shouldShowLastService(true, lastService) ? (
          <View style={styles.lastServiceCard} testID="job-last-service">
            <Text style={styles.lastServiceTitle}>{t('jobDetail.lastServiceTitle')}</Text>
            <Text style={styles.lastServiceMeta}>
              {lastService.scheduled_date}
              {' · '}
              {lastService.technician_name ?? t('jobDetail.lastServiceTechnicianFallback')}
            </Text>
            {(() => {
              const facts = lastServiceFacts(lastService);
              const yes = t('jobDetail.lastServiceYes');
              const no = t('jobDetail.lastServiceNo');
              return (
                <>
                  <Text style={styles.lastServiceLine}>
                    {t('jobDetail.lastServiceFilter', { value: facts.cleanedFilter ? yes : no })}
                  </Text>
                  <Text style={styles.lastServiceLine}>
                    {t('jobDetail.lastServiceBackwashed', { value: facts.backwashed ? yes : no })}
                  </Text>
                  <Text style={styles.lastServiceLine}>
                    {facts.saltLevel != null
                      ? t('jobDetail.lastServiceSalt', { value: facts.saltLevel })
                      : t('jobDetail.lastServiceSaltMissing')}
                  </Text>
                </>
              );
            })()}
          </View>
        ) : null}

        {carryForward.length > 0 || carryError ? (
          <View style={styles.priorCard} testID="job-prior-issues">
            <Text style={styles.priorTitle}>{t('jobDetail.priorIssuesTitle')}</Text>
            {carryForward.length > 0 ? <Text style={styles.priorHint}>{t('jobDetail.priorIssuesHint')}</Text> : null}
            {carryError ? <Text style={styles.priorError}>{carryError}</Text> : null}
            {carryForward.map((issue) => {
              const key = carryForwardKey(issue);
              const answer = carryAnswers[key];
              const busy = carrySaving === key;
              const categoryLabels = issue.issue_categories
                .map((category) => ISSUE_CATEGORY_OPTIONS.find((o) => o.key === category)?.label ?? category)
                .join(', ');
              return (
                <View key={key} style={styles.priorItem} testID={`job-prior-issue-${issue.source}`}>
                  <Text style={styles.priorMeta}>
                    {issue.source === 'voice_note'
                      ? t('jobDetail.priorIssuesSourceVoiceNote')
                      : t('jobDetail.priorIssuesSourceReport')}
                    {' · '}
                    {t('jobDetail.priorIssuesDaysOpen', { days: daysOpen(issue.created_at) })}
                  </Text>
                  <Text style={styles.priorSummary}>{issue.summary ?? categoryLabels}</Text>
                  <View style={styles.priorAnswerRow}>
                    <Text style={styles.priorQuestion}>{t('jobDetail.priorIssuesQuestion')}</Text>
                    <Pressable
                      style={[styles.priorAnswerBtn, answer === true && styles.priorAnswerBtnActive]}
                      disabled={busy}
                      onPress={() => answerCarryForward(issue, true)}
                      accessibilityRole="button"
                      testID="job-prior-issue-yes"
                    >
                      <Text style={[styles.priorAnswerText, answer === true && styles.priorAnswerTextActive]}>
                        {t('jobDetail.priorIssuesYes')}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.priorAnswerBtn, answer === false && styles.priorAnswerBtnActive]}
                      disabled={busy}
                      onPress={() => answerCarryForward(issue, false)}
                      accessibilityRole="button"
                      testID="job-prior-issue-no"
                    >
                      <Text style={[styles.priorAnswerText, answer === false && styles.priorAnswerTextActive]}>
                        {t('jobDetail.priorIssuesNo')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {!started ? (
          <>
            {locationChecking && (
              <View style={styles.locationWarning}>
                <Text style={styles.locationWarningText}>{t('jobDetail.checkingLocation')}</Text>
              </View>
            )}
            {distanceWarningText != null && (
              <View style={styles.locationWarning}>
                <Text style={styles.locationWarningText}>{distanceWarningText}</Text>
              </View>
            )}
            {locationErrorText != null && (
              <View style={styles.locationWarning}>
                <Text style={styles.locationWarningText}>{locationErrorText}</Text>
              </View>
            )}
            {job.status === 'pending' && (
              <Pressable
                style={[styles.startButton, { backgroundColor: themeColors.onMyWayButton ?? themeColors.buttonPrimary }]}
                onPress={handleOnMyWay}
                accessibilityRole="button"
                accessibilityLabel={t('jobDetail.onMyWay')}
                testID="job-on-my-way"
              >
                <Text style={styles.startButtonText}>{t('jobDetail.onMyWay')}</Text>
              </Pressable>
            )}
            <Pressable
              style={styles.startButton}
              onPress={handleStart}
              accessibilityRole="button"
              accessibilityLabel={t('jobDetail.startService')}
              testID="job-start-service"
            >
              <Text style={styles.startButtonText}>{t('jobDetail.startService')}</Text>
            </Pressable>
            <Pressable
              style={styles.cantServiceButton}
              onPress={() => id && router.push(`/(app)/job/${id}/cant-service`)}
              accessibilityRole="button"
              accessibilityLabel={t('jobDetail.cantService')}
              testID="job-cant-service"
            >
              <Text style={styles.cantServiceButtonText}>{t('jobDetail.cantService')}</Text>
            </Pressable>
          </>
        ) : !reportLoaded ? (
          <View style={styles.center}>
            <Text style={{ color: themeColors.text }}>{t('common.loadingReport')}</Text>
          </View>
        ) : (
          <>
            {/* Photos — primary proof of visit (WhatsApp workflow) */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.sectionIcon, { backgroundColor: themeColors.sectionIconPurpleBg }]}>
                    <Text style={[styles.sectionIconText, { color: themeColors.sectionIconPurpleText }]}>P</Text>
                  </View>
                  <Text style={styles.sectionTitle}>{t('jobDetail.photos')}</Text>
                </View>
              </View>
              <Text style={styles.photoHint}>{t('jobDetail.photoHint')}</Text>
              <View style={styles.photoActions}>
                <Pressable
                  style={styles.photoButton}
                  onPress={takePhoto}
                  accessibilityRole="button"
                  accessibilityLabel={t('jobDetail.takePhoto')}
                  testID="job-take-photo"
                >
                  <Text style={styles.photoButtonText}>{t('jobDetail.takePhoto')}</Text>
                </Pressable>
                <Pressable
                  style={styles.photoButton}
                  onPress={pickFromGallery}
                  accessibilityRole="button"
                  accessibilityLabel={t('jobDetail.fromGallery')}
                  testID="job-from-gallery"
                >
                  <Text style={styles.photoButtonText}>{t('jobDetail.fromGallery')}</Text>
                </Pressable>
              </View>
              {pendingOverlay != null && (
                <View
                  testID="job-photo-overlay-pending"
                  accessible
                  accessibilityLabel={`overlay:${pendingOverlay.overlay.timestamp}|lines:${pendingOverlay.overlay.addressLines.length}`}
                >
                  <PhotoWithOverlay
                    uri={pendingOverlay.uri}
                    width={pendingOverlay.width}
                    height={pendingOverlay.height}
                    overlay={pendingOverlay.overlay}
                    onCaptured={(uri) => {
                      setPhotos((prev) => [...prev, { uri }]);
                      setPendingOverlay(null);
                    }}
                    onError={() => {
                      setPhotos((prev) => [...prev, { uri: pendingOverlay.uri }]);
                      setPendingOverlay(null);
                    }}
                  />
                </View>
              )}
              {photos.length > 0 && (
                <View
                  testID="job-photos-count"
                  accessible
                  accessibilityLabel={`photos:${photos.length}`}
                >
                  <Text style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>
                    {photos.length}
                  </Text>
                  <ScrollView horizontal style={styles.photoThumbs} contentContainerStyle={styles.photoThumbsContent}>
                    {photos.map((photo, index) => (
                      <View key={photo.id ?? `new-${index}`} style={styles.thumbWrap} testID="job-photo-thumb">
                        <Pressable onPress={() => setPhotoFullScreenIndex(index)}>
                          <Image source={{ uri: photo.uri }} style={styles.thumb} />
                        </Pressable>
                        <Pressable style={styles.removeThumb} onPress={() => confirmRemovePhoto(index)}>
                          <Text style={styles.removeThumbText}>{'\u00d7'}</Text>
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}
            </View>

            <VoiceNoteRecorder
              jobId={job.id}
              companyId={job.company_id}
              propertyId={job.property_id}
              createdBy={job.technician_id ?? ''}
            />

            <Modal visible={photoFullScreenIndex !== null} transparent animationType="fade">
              <View style={styles.photoFullScreenBackdrop}>
                {photoFullScreenIndex !== null && photos[photoFullScreenIndex] && (
                  <Image
                    source={{ uri: photos[photoFullScreenIndex].uri }}
                    style={styles.photoFullScreenImage}
                    resizeMode="contain"
                  />
                )}
                <Pressable
                  style={styles.photoFullScreenClose}
                  onPress={() => setPhotoFullScreenIndex(null)}
                  hitSlop={16}
                >
                  <Text style={styles.photoFullScreenCloseText}>{'\u00d7'}</Text>
                </Pressable>
              </View>
            </Modal>

            {/* Issue category — exceptions drive office follow-up */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.sectionIcon, { backgroundColor: themeColors.sectionIconAmberBg }]}>
                    <Text style={[styles.sectionIconText, { color: themeColors.sectionIconAmberText }]}>!</Text>
                  </View>
                  <Text style={styles.sectionTitle}>{t('jobDetail.issueFound')}</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>{t('jobDetail.issueHint')}</Text>
              <View style={styles.chipRow}>
                <Pressable
                  style={[styles.chip, issueCategories.length === 0 && styles.chipSelected]}
                  onPress={() => setIssueCategories([])}
                >
                  <Text style={[styles.chipText, issueCategories.length === 0 && styles.chipTextSelected]}>
                    {t('jobDetail.noIssues')}
                  </Text>
                </Pressable>
                {ISSUE_CATEGORY_OPTIONS.map(({ key }) => {
                  const selected = issueCategories.includes(key);
                  return (
                    <Pressable
                      key={key}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => {
                        setIssueCategories((prev) =>
                          prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
                        );
                        if (!selected) setFollowUp(true);
                      }}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {t(`visit.issueCategories.${key}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Visit extras — only when beyond standard weekly service */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.sectionIcon, { backgroundColor: themeColors.sectionIconGreenBg }]}>
                    <Text style={[styles.sectionIconText, { color: themeColors.sectionIconGreenText }]}>+</Text>
                  </View>
                  <Text style={styles.sectionTitle}>{t('jobDetail.visitExtras')}</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>{t('jobDetail.visitExtrasHint')}</Text>
              {VISIT_EXTRAS.map(({ key, promptsFollowUp }, idx) => (
                <View key={key} style={[styles.taskRow, idx === VISIT_EXTRAS.length - 1 && !extras.salt_chemicals && styles.taskRowLast]}>
                  <Text style={styles.taskLabel}>{t(`visit.extras.${key}`)}</Text>
                  <Switch
                    value={extras[key] ?? false}
                    onValueChange={(v) => {
                      setExtras((prev) => ({ ...prev, [key]: v }));
                      if (v && promptsFollowUp) setFollowUp(true);
                    }}
                    trackColor={{ false: themeColors.switchTrack, true: themeColors.switchTrackActive }}
                  />
                </View>
              ))}
              {extras.salt_chemicals && (
                <TextInput
                  style={styles.chemicalNoteInput}
                  value={otherChemicals}
                  onChangeText={setOtherChemicals}
                  placeholder={t('jobDetail.saltChemicalsPlaceholder')}
                  placeholderTextColor={themeColors.placeholder}
                />
              )}
            </View>

            {/* Service Notes */}
            <View style={styles.notesCard}>
              <TextInput
                style={styles.notesInput}
                value={notes}
                onChangeText={setNotes}
                placeholder={t('jobDetail.officeNotesPlaceholder')}
                placeholderTextColor={themeColors.placeholder}
                multiline
                testID="job-notes"
              />
            </View>

            {/* Equipment Status */}
            <View style={styles.sectionCard}>
              <Pressable style={styles.sectionHeader} onPress={() => setEquipExpanded((v) => !v)}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.sectionIcon, { backgroundColor: themeColors.sectionIconAmberBg }]}>
                    <Text style={[styles.sectionIconText, { color: themeColors.sectionIconAmberText }]}>E</Text>
                  </View>
                  <Text style={styles.sectionTitle}>{t('jobDetail.equipmentStatus')}</Text>
                </View>
                <Ionicons
                  name={equipExpanded ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={themeColors.muted}
                />
              </Pressable>
              {equipExpanded && (
                <View style={styles.equipmentBody}>
                  {EQUIPMENT.map(({ key }) => (
                    <View key={key} style={styles.equipmentRow}>
                      <Text style={styles.taskLabel}>{t(`visit.equipment.${key}`)}</Text>
                      <Switch
                        value={equipment[key] ?? true}
                        onValueChange={(v) => setEquipment((e) => ({ ...e, [key]: v }))}
                        trackColor={{ false: themeColors.switchTrack, true: themeColors.switchTrackActive }}
                      />
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Chemical Readings (collapsible) */}
            <View style={styles.sectionCard}>
              <Pressable
                style={styles.sectionHeader}
                onPress={() => setChemExpanded((v) => !v)}
                testID="job-chem-toggle"
              >
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.sectionIcon, { backgroundColor: themeColors.sectionIconBlueBg }]}>
                    <Text style={[styles.sectionIconText, { color: themeColors.sectionIconBlueText }]}>S</Text>
                  </View>
                  <Text style={styles.sectionTitle}>{t('jobDetail.chemicalReadings')}</Text>
                </View>
                <Ionicons
                  name={chemExpanded ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={themeColors.muted}
                />
              </Pressable>
              {chemExpanded && (
                <View style={styles.chemGrid}>
                  {CHEMICAL_READINGS.map(({ key }, idx) => (
                    <View key={key} style={idx >= CHEMICAL_READINGS.length - 1 ? styles.chemFieldFull : styles.chemField}>
                      <Text style={styles.chemLabel}>{t(`visit.chemicals.${key}`)}</Text>
                      <TextInput
                        style={styles.chemInput}
                        value={chemicals[key] ?? ''}
                        onChangeText={(v) => setChemicals((prev) => ({ ...prev, [key]: v }))}
                        keyboardType="decimal-pad"
                        placeholder=""
                        placeholderTextColor={themeColors.placeholder}
                        testID={`job-chem-${key}`}
                      />
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Follow-up */}
            <View style={styles.followUpRow}>
              <Text style={styles.taskLabel}>{t('jobDetail.followUpNeeded')}</Text>
              <Switch
                value={followUp || issueCategories.length > 0 || Boolean(extras.low_water)}
                onValueChange={setFollowUp}
                trackColor={{ false: themeColors.switchTrack, true: themeColors.switchTrackActive }}
              />
            </View>
            {(followUp || issueCategories.length > 0 || extras.low_water) && (
              <TextInput
                style={styles.followUpInput}
                value={followUpNotes}
                onChangeText={setFollowUpNotes}
                placeholder={t('jobDetail.followUpPlaceholder')}
                placeholderTextColor={themeColors.placeholder}
                multiline
              />
            )}

            <Pressable
              style={styles.completeButton}
              onPress={handleComplete}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={t('jobDetail.completeSave')}
              testID="job-complete"
            >
              <Text style={styles.completeButtonText}>
                {saving ? t('common.saving') : t('jobDetail.completeSave')}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </ScrollView>
    </View>
  );
}
