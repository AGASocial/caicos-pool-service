import { useTranslations } from 'next-intl';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { PageHeader } from '@/components/ui/page-header';

export default function SettingsLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const t = useTranslations();

    return (
        <div className="space-y-6 pb-16 p-4 rounded-lg glass bg-white-50 border border-muted/50">
            <PageHeader title={t('settings.title')} description={t('manageAccountSettings')} />
            <div className="border-t my-6" />
            <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
                <aside className="lg:w-1/5">
                    <SettingsNav className="mx-0" />
                </aside>
                <div className="flex-1 lg:max-w-3xl xl:max-w-4xl">{children}</div>
            </div>
        </div>
    );
}
