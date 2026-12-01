'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { UserPlus, Users, Copy, Check, Link2, AlertTriangle, Wallet } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useTeam, useSetTeamMemberActive, useSeats, type TeamMember } from '@/lib/team';
import { usePendingInvites, buildInviteRegisterUrl, type InviteCode } from '@/lib/invite-codes';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { LoadingState } from '@/components/ui/loading-state';
import { EntitlementGate } from '@/components/EntitlementGate';
import { hasEntitlement } from '@/lib/entitlements';
import { useIsReadOnly } from '@/lib/company-access-queries';
import { PageHeader } from '@/components/ui/page-header';

/** Roles that can appear as team cards. Matches invite/API roles. */
type RoleKey = 'technician' | 'admin' | 'operations';

/** Order of role cards on the page. Change this array to reorder cards. */
const ROLE_CARD_ORDER: RoleKey[] = ['admin', 'operations', 'technician'];

const ROLE_TRANSLATION_KEYS: Record<RoleKey, string> = {
  admin: 'roleAdmin',
  operations: 'roleOperations',
  technician: 'roleTechnician',
};

function normalizeRole(role: string | undefined): RoleKey {
  if (!role) return 'technician';
  const r = role.toLowerCase();
  if (r === 'admin' || r === 'operations') return r;
  return 'technician';
}

function groupByRole(teamMembers: TeamMember[]): Record<RoleKey, TeamMember[]> {
  const groups: Record<RoleKey, TeamMember[]> = {
    admin: [],
    operations: [],
    technician: [],
  };
  for (const member of teamMembers) {
    const key = normalizeRole(member.role);
    groups[key].push(member);
  }
  return groups;
}

function PendingInvitationsCard({ invites }: { invites: InviteCode[] }) {
  const t = useTranslations();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  function copyInviteLink(code: string) {
    navigator.clipboard.writeText(buildInviteRegisterUrl(code)).then(() => {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('pendingInvitations')}</CardTitle>
        <CardDescription>{t('pendingInvitationsDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {invites.map((invite) => {
            const roleKey = normalizeRole(invite.role);
            const isCopied = copiedCode === invite.code;
            return (
              <li
                key={invite.code}
                className="flex items-center gap-3 py-3 px-3 -mx-3 transition-colors hover:bg-muted/60"
              >
                <Link2 className="h-5 w-5 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="font-medium">{t(ROLE_TRANSLATION_KEYS[roleKey])}</span>
                  <span className="text-amber-700 dark:text-amber-500 text-sm ml-2">
                    ({t('pending')})
                  </span>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {t('expiresAt')}: {new Date(invite.expires_at).toLocaleDateString()}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={() => copyInviteLink(invite.code)}
                >
                  {isCopied ? (
                    <Check className="h-4 w-4 mr-1.5" />
                  ) : (
                    <Copy className="h-4 w-4 mr-1.5" />
                  )}
                  {t('copyCode')}
                </Button>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

export default function TeamPage() {
  const t = useTranslations();
  const locale = useLocale();
  const { user } = useAuth();
  const isAdmin = user?.profile?.role === 'admin' || user?.profile?.role === 'owner';
  const isReadOnly = useIsReadOnly();
  const canInvite = hasEntitlement(user?.profile?.role, 'team', 'create') && !isReadOnly;
  const { data: teamMembers = [], isLoading: loading, error: queryError } = useTeam();
  const { data: pendingInvites = [] } = usePendingInvites();
  const { data: seats } = useSeats({ enabled: isAdmin });
  const setActive = useSetTeamMemberActive();
  const error = queryError ? (queryError as Error).message : null;
  const byRole = groupByRole(teamMembers);

  const handleToggleActive = (member: TeamMember, nextActive: boolean) => {
    setActive.mutate(
      { id: member.id, is_active: nextActive },
      {
        onSuccess: (result) => {
          if (result.notice || result.seatAdded) {
            toast.success(result.notice ?? t('seatAddedProrationNotice'));
          } else if (result.pending && result.scheduled_deactivation_at) {
            toast.info(
              t('deactivationScheduledNotice', {
                date: new Date(result.scheduled_deactivation_at).toLocaleDateString(locale),
              })
            );
          }
        },
        onError: (err) => {
          toast.error(err instanceof Error ? err.message : t('billingError'));
        },
      }
    );
  };

  const dateFmt = (iso: string) => new Date(iso).toLocaleDateString(locale);

  return (
    <EntitlementGate resource="team" action="view">
    <div className="space-y-6">
      <PageHeader
        title={t('team')}
        description={t('teamDescription')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" className="w-fit shrink-0" data-testid="team-payroll-link">
              <Link href="/payroll">
                <Wallet className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('payroll_openPayroll')}
              </Link>
            </Button>
            {canInvite ? (
              <Button asChild className="w-fit shrink-0">
                <Link href="/team/invite">
                  <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('inviteTeamMember')}
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      {seats?.isOverLimit && !seats.isFree && (
        <div
          role="status"
          className="flex gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p>
            {t('seatsOverLimitWarning', {
              active: seats.active,
              subscribed: seats.subscribed,
            })}
          </p>
        </div>
      )}

      {seats?.pendingDeactivations && seats.pendingDeactivations.length > 0 && (
        <div className="rounded-md border border-border px-4 py-3 text-sm space-y-2">
          <p className="font-medium">{t('pendingDeactivationsTitle')}</p>
          <ul className="space-y-1 text-muted-foreground">
            {seats.pendingDeactivations.map((p) => (
              <li key={p.id}>
                {t('pendingDeactivationUntil', {
                  name: p.full_name,
                  date: dateFmt(p.scheduled_deactivation_at),
                })}
              </li>
            ))}
          </ul>
        </div>
      )}

      {loading && <LoadingState size="sm" padded={false} className="py-8" />}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!loading && !error && pendingInvites.length > 0 && (
        <PendingInvitationsCard invites={pendingInvites} />
      )}
      {!loading && !error && teamMembers.length === 0 && pendingInvites.length === 0 && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">{t('noTeamYet')}</p>
          </CardContent>
        </Card>
      )}
      {!loading && !error && teamMembers.length > 0 && (
        <div className="space-y-6">
          {ROLE_CARD_ORDER.map((roleKey) => {
            const list = byRole[roleKey];
            const titleKey = ROLE_TRANSLATION_KEYS[roleKey];
            return (
              <Card key={roleKey}>
                <CardHeader>
                  <CardTitle>{t(titleKey)}</CardTitle>
                  <CardDescription>{t(`teamRoleDescription_${roleKey}`)}</CardDescription>
                </CardHeader>
                <CardContent>
                  {list.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {t('noMembersWithRole')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {list.map((member) => {
                        const isCurrentUser = user?.id === member.id;
                        const isActive = member.is_active !== false;
                        const pendingUntil = member.scheduled_deactivation_at ?? null;
                        const isPendingDeactivation = Boolean(pendingUntil);
                        // Switch off while pending (access continues until date); on cancels pending.
                        const switchChecked = isActive && !isPendingDeactivation;
                        const isToggling = setActive.isPending && setActive.variables?.id === member.id;
                        return (
                          <li
                            key={member.id}
                            className={cn(
                              'flex items-center gap-3 py-3 px-3 -mx-3 transition-colors',
                              !isActive && 'opacity-70',
                              'hover:bg-muted/60'
                            )}
                          >
                            <Users className="h-5 w-5 text-muted-foreground shrink-0" />
                            <div className="flex-1 min-w-0">
                              <span className="font-medium">{member.full_name}</span>
                              {isCurrentUser && (
                                <span className="text-muted-foreground text-sm ml-2">({t('you', { defaultValue: 'you' })})</span>
                              )}
                              {!isActive && !isCurrentUser && (
                                <span className="text-muted-foreground text-sm ml-2">({t('inactive', { defaultValue: 'inactive' })})</span>
                              )}
                              {isPendingDeactivation && pendingUntil && (
                                <span className="text-amber-700 dark:text-amber-500 text-sm ml-2">
                                  ({t('pendingDeactivationShort', { date: dateFmt(pendingUntil) })})
                                </span>
                              )}
                              {member.email_confirmed === false && (
                                <span className="text-amber-700 dark:text-amber-500 text-sm ml-2">
                                  ({t('emailNotConfirmed', { defaultValue: 'email not confirmed' })})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {isPendingDeactivation
                                  ? t('pending', { defaultValue: 'Pending' })
                                  : isActive
                                    ? t('active', { defaultValue: 'Active' })
                                    : t('inactive', { defaultValue: 'Inactive' })}
                              </span>
                              {isAdmin && (
                                <Switch
                                  checked={switchChecked}
                                  disabled={isToggling}
                                  onCheckedChange={(checked) => handleToggleActive(member, checked)}
                                  aria-label={switchChecked ? t('deactivateUser', { defaultValue: 'Deactivate user' }) : t('activateUser', { defaultValue: 'Activate user' })}
                                />
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
    </EntitlementGate>
  );
}
