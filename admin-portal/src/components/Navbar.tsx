'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Menu } from "lucide-react";
import OpsAgentLauncher from "@/components/ops-agent/OpsAgentLauncher";

export default function Navbar({ onMenuClick }: { onMenuClick?: () => void }) {

  return (
    <div data-app-header="" className="sticky top-0 z-40 w-full border-b border-border bg-background/70 backdrop-blur-xl supports-[backdrop-filter]:bg-background/60 transition-all">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          {onMenuClick && (
            <button
              className="group flex items-center justify-center rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground md:hidden transition-colors"
              onClick={onMenuClick}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5 transition-transform group-active:scale-95" />
            </button>
          )}

          {/* Logo Section */}
          <Link href="/dashboard" className="flex md:hidden items-center gap-2 transition-opacity hover:opacity-90">
            <div className="relative h-16 w-32 overflow-hidden rounded-lg">
              <Image
                src="/brand-assets/cadenza-wordmark-serif.png"
                alt="Cadenza"
                fill
                className="object-contain dark:invert"
                priority
                unoptimized
              />
            </div>
          </Link>
        </div>

        {/* KAN-202: Ask Cadenza (renders nothing unless the assistant is enabled for this user) */}
        <div className="ml-auto flex items-center">
          <OpsAgentLauncher />
        </div>
      </div>
    </div>
  );
} 