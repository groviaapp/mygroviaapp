'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  Bookmark,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  ChevronDown,
  CirclePlus,
  Clapperboard,
  Compass,
  Crown,
  Download,
  FilePlus2,
  Film,
  Flag,
  Gamepad2,
  Gift,
  GraduationCap,
  Hash,
  Heart,
  HeartHandshake,
  Home,
  Images,
  Keyboard,
  LifeBuoy,
  LogIn,
  LogOut,
  MessageCircle,
  MessageSquare,
  Moon,
  MoreHorizontal,
  Package,
  PlusSquare,
  Radio,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Tag,
  TrendingUp,
  Tv,
  User as UserIcon,
  Users,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppContext';
import { Avatar } from '@/components/ui/avatar';
import { ActionSheet, ActionSheetGroup, ActionSheetItem } from '@/components/mobile/ActionSheet';
import { useVirtualKeyboard } from '@/components/mobile/useVirtualKeyboard';
import { RightRail } from './RightRail';
import { clearBootstrapCache } from '@/components/providers/AppContext';
import { apiFetch, clearApiGetCache } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const Soundbar = dynamic(() => import('./Soundbar').then((m) => m.Soundbar), { ssr: false });
const AccountSwitcherModal = dynamic(
  () => import('@/components/modals/AccountSwitcherModal').then((m) => m.AccountSwitcherModal),
  { ssr: false }
);
const HotkeysModal = dynamic(
  () => import('@/components/modals/HotkeysModal').then((m) => m.HotkeysModal),
  { ssr: false }
);
const DeviceSwitcherOverlay = dynamic(
  () => import('./DeviceSwitcherOverlay').then((m) => m.DeviceSwitcherOverlay),
  { ssr: false }
);
const PushNotificationPrompt = dynamic(
  () => import('@/components/notifications/PushNotificationPrompt').then((m) => m.PushNotificationPrompt),
  { ssr: false }
);
const ContactsSidebar = dynamic(
  () => import('./ContactsSidebar').then((m) => m.ContactsSidebar),
  { ssr: false }
);

export function AppShell({
  children,
  hideRightRail = false,
  fullWidth = false,
  hideMobileChrome = false,
  hideDesktopSidebar = false,
  collapsedDesktopSidebar = false,
  hideMobileHeader = false,
  viewportLocked: propsViewportLocked,
}: {
  children: React.ReactNode;
  hideRightRail?: boolean;
  fullWidth?: boolean;
  hideMobileChrome?: boolean;
  hideDesktopSidebar?: boolean;
  collapsedDesktopSidebar?: boolean;
  hideMobileHeader?: boolean;
  viewportLocked?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    loading,
    bootstrap,
    theme,
    toggleTheme,
    counters,
    logout,
    refreshBootstrap,
    dict,
    isPwaInstalled,
    promptPwaInstall,
  } = useApp();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switchingBack, setSwitchingBack] = useState(false);

  async function handleQuickSwitchBack() {
    if (!bootstrap?.previousAccount || switchingBack) return;
    setSwitchingBack(true);
    try {
      await apiFetch('/api/v1/auth/accounts', {
        method: 'POST',
        json: { action: 'switch_back' },
      });
      clearBootstrapCache();
      clearApiGetCache();
      await refreshBootstrap();
      window.location.reload();
    } catch {
      setSwitchingBack(false);
      setSwitcherOpen(true);
    }
  }
  const moreRoutePrefixes = [
    '/admin',
    '/pages',
    '/groups',
    '/events',
    '/people',
    '/dating',
    '/reels',
    '/live-stream',
    '/albums',
    '/movies',
    '/games',
    '/blogs',
    '/forums',
    '/courses',
    '/pro',
    '/funding',
    '/offers',
    '/gifts',
    '/affiliates',
    '/marketplace/orders',
    '/business',
    '/new/story',
    '/support',
  ];
  const isMoreRouteActive = moreRoutePrefixes.some((prefix) => pathname.startsWith(prefix));
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [moreExpanded, setMoreExpanded] = useState(() => isMoreRouteActive);
  const [mobileCreateOpen, setMobileCreateOpen] = useState(false);
  const [mobileHeaderMenuOpen, setMobileHeaderMenuOpen] = useState(false);
  const keyboardOpen = useVirtualKeyboard();

  const features = bootstrap?.config?.features;
  const isAdmin = user?.role === 'root' || user?.role === 'admin' || user?.role === 'moderator';
  const appName = bootstrap?.config?.appName || 'Grovia';

  // Guard onboarding status: enforce completing onboarding before accessing main app
  useEffect(() => {
    if (loading || !user) return;
    if (
      user.status === 'onboarding' &&
      !pathname.startsWith('/onboarding') &&
      !pathname.startsWith('/auth')
    ) {
      router.replace(`/onboarding/step/${user.onboardingStep || 'profile'}`);
    }
  }, [user, loading, pathname, router]);

  // Auto-expand sidebar More section when visiting any route inside More (matches Social-Node _sidebar.ejs)
  useEffect(() => {
    if (isMoreRouteActive) {
      setMoreExpanded(true);
    }
  }, [isMoreRouteActive]);
  const isMoreOpen = moreExpanded;

  // Global keyboard shortcuts matching ColibriPlus hotkeys
  useEffect(() => {
    let waitingForG = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setHotkeysOpen(true);
        return;
      }

      if (e.key.toLowerCase() === 'g') {
        waitingForG = true;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          waitingForG = false;
        }, 900);
        return;
      }

      if (waitingForG) {
        waitingForG = false;
        const k = e.key.toLowerCase();
        if (k === 'h') router.push('/');
        else if (k === 'e') router.push('/explore');
        else if (k === 'm') router.push('/messenger');
        else if (k === 'n') router.push('/notifications');
        else if (k === 'b') router.push('/bookmarks');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (timer) clearTimeout(timer);
    };
  }, [router]);

  // Exact ApplicationNavbar.vue order & items (+ direct Videos link matching mobile bottom nav)
  const navItems = [
    { id: 'nav-home', href: '/', label: dict.nav.home, icon: Home, show: true },
    { id: 'nav-explore', href: '/explore', label: dict.nav.explore, icon: Hash, show: true },
    {
      id: 'nav-videos',
      href: '/watch',
      label: 'Videos',
      icon: Tv,
      show: features?.watch !== false,
    },
    {
      id: 'nav-notifications',
      href: '/notifications',
      label: dict.nav.notifications,
      icon: Bell,
      badge: counters.unreadNotifications,
      show: Boolean(user),
    },
    {
      id: 'nav-messenger',
      href: '/messenger',
      label: dict.nav.messenger,
      icon: MessageCircle,
      badge: counters.unreadMessages,
      show: Boolean(user),
    },
    {
      id: 'nav-bookmarks',
      href: '/bookmarks',
      label: dict.nav.bookmarks,
      icon: Bookmark,
      show: Boolean(user),
    },
    {
      id: 'nav-wallet',
      href: '/wallet',
      label: dict.nav.wallet,
      icon: Wallet,
      show: features?.wallet !== false && Boolean(user),
    },
    {
      id: 'nav-marketplace',
      href: '/marketplace',
      label: dict.nav.marketplace,
      icon: ShoppingBag,
      show: features?.marketplace !== false,
    },
    {
      id: 'nav-jobs',
      href: '/jobs',
      label: dict.nav.jobs,
      icon: Briefcase,
      show: features?.jobs !== false,
    },
    {
      id: 'nav-settings',
      href: '/settings',
      label: dict.nav.settings,
      icon: Settings,
      show: Boolean(user),
    },
    {
      id: 'nav-profile',
      href: user ? `/@${user.username}` : '/auth/login',
      label: user ? dict.nav.profile : 'Sign in',
      icon: user || loading ? UserIcon : LogIn,
      matchPrefix: user ? `/u/${user.username}` : loading ? '/__loading__' : '/auth/login',
      isLoadingAuth: !user && loading,
      show: true,
    },
  ].filter((item) => item.show);

  const logoSrc =
    theme === 'dark'
      ? bootstrap?.config?.logos?.dark || '/assets/logos/dark.png'
      : bootstrap?.config?.logos?.light || '/assets/logos/light.png';

  const mobileTitle =
    pathname === '/'
      ? dict.nav.home
      : pathname.startsWith('/explore')
        ? dict.nav.explore
        : pathname.startsWith('/messenger')
          ? dict.nav.messenger
          : pathname.startsWith('/notifications')
            ? dict.nav.notifications
            : pathname.startsWith('/marketplace')
              ? dict.nav.marketplace
              : pathname.startsWith('/jobs')
                ? dict.nav.jobs
                : pathname.startsWith('/watch')
                  ? 'Videos'
                  : pathname.startsWith('/games')
                  ? 'Games'
                  : pathname.startsWith('/wallet')
                    ? dict.nav.wallet
                    : pathname.startsWith('/settings')
                      ? dict.nav.settings
                      : appName;

  const viewportLocked =
    propsViewportLocked ??
    (Boolean(fullWidth) && Boolean(hideDesktopSidebar) && Boolean(hideMobileChrome));

  const showContactsSidebar =
    Boolean(user) &&
    !hideDesktopSidebar &&
    !viewportLocked &&
    !pathname.startsWith('/messenger') &&
    !pathname.startsWith('/reels') &&
    !pathname.startsWith('/admin') &&
    !pathname.startsWith('/auth') &&
    !pathname.startsWith('/onboarding');

  // Strictly lock viewport to prevent document-level scrolling on desktop & mobile in locked mode
  useEffect(() => {
    if (!viewportLocked || typeof document === 'undefined') return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [viewportLocked]);

  return (
    <div
      className={cn(
        'bg-bg-pr text-lab-pr',
        viewportLocked
          ? 'fixed inset-0 h-[100dvh] max-h-[100dvh] w-screen overflow-hidden overscroll-none flex flex-col z-0'
          : 'min-h-screen'
      )}
    >
      {/* Mobile Sticky Top Header with centered logo and clean left/right controls */}
      {!hideMobileChrome && !hideMobileHeader && (
        <header className="md:hidden sticky top-0 z-40 pt-safe px-safe bg-bg-pr/95 backdrop-blur-xs border-b border-bord-tr">
          <div className="relative min-h-14 px-4 sm:px-5 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileHeaderMenuOpen(true)}
              className="flex items-center gap-1.5 min-w-0 max-w-[36vw] cursor-pointer z-10"
              aria-label="Open navigation menu"
            >
              <h4 className="text-title-3 font-semibold text-lab-pr truncate">{mobileTitle}</h4>
              <ChevronDown className="size-4 text-lab-pr3 shrink-0" />
            </button>

            <Link
              href="/"
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 inline-flex items-center justify-center py-1 px-2"
              aria-label={appName}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoSrc}
                alt={appName}
                className="h-6 w-auto max-w-[96px] sm:max-w-[120px] object-contain"
                suppressHydrationWarning
              />
            </Link>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 z-10">
              <button
                type="button"
                onClick={toggleTheme}
                className="size-8 sm:size-9 rounded-full hover:bg-fill-qt flex items-center justify-center text-lab-pr2 cursor-pointer"
                aria-label="Toggle color theme"
                suppressHydrationWarning
              >
                {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
              </button>
              <Link
                href="/explore"
                className={cn(
                  'size-8 sm:size-9 rounded-full hover:bg-fill-qt flex items-center justify-center transition-colors',
                  pathname.startsWith('/explore') ? 'text-lab-pr' : 'text-lab-pr2'
                )}
                aria-label="Search"
              >
                <Search className={cn('size-5', pathname.startsWith('/explore') && 'stroke-[2.4]')} />
              </Link>
              {user ? (
                <Link
                  href="/notifications"
                  className="relative size-8 sm:size-9 rounded-full hover:bg-fill-qt flex items-center justify-center text-lab-pr2"
                  aria-label="Notifications"
                >
                  <Bell className="size-5" />
                  {counters.unreadNotifications > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 rounded-full bg-brand-900 text-white text-[10px] font-bold flex items-center justify-center px-1">
                      {counters.unreadNotifications > 99 ? '99+' : counters.unreadNotifications}
                    </span>
                  )}
                </Link>
              ) : loading ? (
                <span className="size-8 sm:size-9 rounded-full bg-fill-qt animate-pulse" aria-hidden="true" />
              ) : (
                <Link
                  href="/auth/login"
                  className="text-par-s font-semibold leading-none bg-lab-pr2 text-bg-pr px-3.5 py-2 rounded-full smoothing hover:opacity-90"
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

      {viewportLocked && hideDesktopSidebar ? (
        <main className="flex-1 min-h-0 h-full w-full overflow-hidden flex flex-col">
          {children}
        </main>
      ) : (
        /* Centered Desktop Application Layout (Balanced Left & Right Margins) */
        <div
          className={cn(
            'w-full flex justify-center',
            viewportLocked ? 'h-full flex-1 min-h-0' : 'min-h-screen',
            showContactsSidebar && 'min-[1200px]:pr-[4.7rem]'
          )}
        >
          <div className={cn('w-full flex', fullWidth ? 'max-w-full h-full' : 'max-w-[1260px] xl:max-w-[1300px] justify-center')}>
            {/* Desktop Sticky Left Sidebar (Full X.com-proportioned 275px OR collapsed icon-only 72px on Messages) */}
            {!hideDesktopSidebar && (
              <aside
                className={cn(
                  'hidden md:flex sticky top-0 h-screen z-40 shrink-0 flex-col justify-between border-r border-bord-pr bg-bg-pr',
                  collapsedDesktopSidebar ? 'w-[72px] items-center border-l border-bord-pr' : 'w-[255px] xl:w-[275px]'
                )}
              >
                {/* Logo Header */}
                <div className={cn('shrink-0 pt-3 mb-1', collapsedDesktopSidebar ? 'px-2 flex justify-center' : 'px-2.5 xl:px-3')}>
                  <Link
                    href="/"
                    title={appName}
                    aria-label={appName}
                    className={cn(
                      'inline-flex items-center justify-center rounded-full hover:bg-fill-qt/60 transition-colors',
                      collapsedDesktopSidebar ? 'size-11' : 'px-3 py-2.5'
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={collapsedDesktopSidebar ? '/assets/logos/favicon.png' : logoSrc}
                      alt={appName}
                      className={cn('object-contain', collapsedDesktopSidebar ? 'size-7' : 'h-7 w-auto')}
                      suppressHydrationWarning
                    />
                  </Link>
                </div>

                {/* Main Nav Column (Full X.com proportions OR collapsed icon-only rail) */}
                <div className={cn('flex-1 min-h-0 overflow-y-auto hidden-scroll py-1', collapsedDesktopSidebar ? 'w-full px-2' : 'px-2.5 xl:px-3')}>
                  <nav className={cn('flex flex-col gap-0.5', collapsedDesktopSidebar ? 'items-center' : 'items-start')}>
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = item.matchPrefix
                        ? pathname.startsWith(item.matchPrefix)
                        : item.href === '/'
                          ? pathname === '/'
                          : pathname.startsWith(item.href);

                      return (
                        <Link
                          key={item.id}
                          href={item.href}
                          title={collapsedDesktopSidebar ? item.label : undefined}
                          aria-label={item.label}
                          className={cn('block group', collapsedDesktopSidebar ? 'w-auto' : 'w-full')}
                        >
                          <div
                            className={cn(
                              'inline-flex max-w-full items-center rounded-full transition-colors duration-150',
                              collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5',
                              isActive
                                ? cn(
                                    'text-lab-pr font-bold',
                                    collapsedDesktopSidebar ? 'bg-fill-qt/80' : 'group-hover:bg-fill-qt/70'
                                  )
                                : 'text-lab-pr2 font-normal group-hover:bg-fill-qt/60 group-hover:text-lab-pr'
                            )}
                          >
                            <span className="relative size-[26px] shrink-0 flex items-center justify-center">
                              <Icon
                                className={cn(
                                  'transition-transform duration-150 group-hover:scale-105',
                                  collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]',
                                  isActive ? 'text-lab-pr stroke-[2.35]' : 'text-lab-pr2 stroke-[1.85]'
                                )}
                              />
                              {item.badge !== undefined && item.badge > 0 && (
                                <span className="absolute -top-1.5 -right-2 inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-brand-900 text-white text-[10.5px] font-bold px-1 leading-none ring-2 ring-bg-pr">
                                  {item.badge > 99 ? '99+' : item.badge}
                                </span>
                              )}
                            </span>
                            {!collapsedDesktopSidebar && (
                              <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                {item.isLoadingAuth ? (
                                  <span className="inline-block h-4 w-24 rounded-md fb-shimmer" aria-hidden="true" />
                                ) : (
                                  item.label
                                )}
                              </span>
                            )}
                          </div>
                        </Link>
                      );
                    })}

                    {/* Inline Expandable More Section matching Social-Node Nova (_sidebar.ejs) */}
                    {(() => {
                      const moreLinks = [
                        isAdmin && { href: '/admin', label: dict.nav.admin, icon: ShieldCheck },
                        features?.pages !== false && { href: '/pages', label: 'Pages', icon: Flag },
                        features?.groups !== false && { href: '/groups', label: 'Groups', icon: UsersRound },
                        features?.events !== false && { href: '/events', label: 'Events', icon: Calendar },
                        { href: '/people', label: 'People', icon: Users },
                        features?.dating !== false && { href: '/dating', label: 'Dating', icon: Heart },
                        features?.reels !== false && { href: '/reels', label: 'Reels', icon: Film },
                        features?.liveStreaming !== false && { href: '/live-stream', label: 'Live Streams', icon: Radio },
                        features?.albums !== false && { href: '/albums', label: 'Photo Albums', icon: Images },
                        features?.movies !== false && { href: '/movies', label: 'Movies', icon: Clapperboard },
                        features?.games !== false && { href: '/games/directory', label: 'Games Arcade', icon: Gamepad2 },
                        features?.blogs !== false && { href: '/blogs', label: 'Blogs', icon: BookOpen },
                        features?.forums !== false && { href: '/forums', label: 'Forums', icon: MessageSquare },
                        features?.courses !== false && { href: '/courses', label: 'Courses', icon: GraduationCap },
                        features?.pro !== false && { href: '/pro', label: 'Grovia Pro', icon: Crown },
                        features?.funding !== false && { href: '/funding', label: 'Crowdfunding', icon: HeartHandshake },
                        features?.offers !== false && { href: '/offers', label: 'Deals & Offers', icon: Tag },
                        features?.gifts !== false && { href: '/gifts', label: 'Gifts & Merits', icon: Gift },
                        features?.affiliates !== false && { href: '/affiliates', label: 'Affiliates', icon: Share2 },
                        features?.marketplace !== false && user && { href: '/marketplace/orders', label: 'Orders & Reviews', icon: Package },
                        user && features?.businessAccounts !== false && { href: '/business', label: dict.nav.business, icon: Building2 },
                        user && { href: '/new/story', label: 'Create story', icon: PlusSquare },
                        features?.support !== false && { href: '/support', label: 'Help & Support', icon: LifeBuoy },
                      ].filter(Boolean) as Array<{
                        href: string;
                        label: string;
                        icon: React.ComponentType<{ className?: string }>;
                      }>;

                      return (
                        <div className="w-full">
                          <div
                            id="site-nav-more"
                            aria-hidden={!isMoreOpen}
                            className={cn(
                              'grid transition-[grid-template-rows,opacity] duration-300 ease-out',
                              isMoreOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                            )}
                          >
                            <div className={cn('overflow-hidden flex flex-col gap-0.5', collapsedDesktopSidebar ? 'items-center' : 'items-start')}>
                              {moreLinks.map((mItem) => {
                                const MIcon = mItem.icon;
                                const isActive = pathname.startsWith(mItem.href);
                                return (
                                  <Link
                                    key={mItem.href}
                                    href={mItem.href}
                                    tabIndex={isMoreOpen ? 0 : -1}
                                    title={collapsedDesktopSidebar ? mItem.label : undefined}
                                    aria-label={mItem.label}
                                    className={cn('block group', collapsedDesktopSidebar ? 'w-auto' : 'w-full')}
                                  >
                                    <div
                                      className={cn(
                                        'inline-flex max-w-full items-center rounded-full transition-colors duration-150',
                                        collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5',
                                        isActive
                                          ? cn(
                                              'text-lab-pr font-bold',
                                              collapsedDesktopSidebar ? 'bg-fill-qt/80' : 'group-hover:bg-fill-qt/70'
                                            )
                                          : 'text-lab-pr2 font-normal group-hover:bg-fill-qt/60 group-hover:text-lab-pr'
                                      )}
                                    >
                                      <span className="size-[26px] shrink-0 flex items-center justify-center">
                                        <MIcon
                                          className={cn(
                                            'transition-transform duration-150 group-hover:scale-105',
                                            collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]',
                                            isActive
                                              ? 'text-lab-pr stroke-[2.35]'
                                              : 'text-lab-pr2 stroke-[1.85]'
                                          )}
                                        />
                                      </span>
                                      {!collapsedDesktopSidebar && (
                                        <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                          {mItem.label}
                                        </span>
                                      )}
                                    </div>
                                  </Link>
                                );
                              })}

                              <div className="my-1.5 w-full border-t border-bord-tr/70" role="separator" />

                              <button
                                type="button"
                                tabIndex={isMoreOpen ? 0 : -1}
                                onClick={toggleTheme}
                                title={collapsedDesktopSidebar ? (theme === 'dark' ? 'Light theme' : 'Dark theme') : undefined}
                                aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'}
                                className={cn('block text-left cursor-pointer group', collapsedDesktopSidebar ? 'w-auto' : 'w-full')}
                              >
                                <div className={cn('inline-flex max-w-full items-center rounded-full text-lab-pr2 font-normal group-hover:bg-fill-qt/60 group-hover:text-lab-pr transition-colors duration-150', collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5')}>
                                  <span className="size-[26px] shrink-0 flex items-center justify-center">
                                    {theme === 'dark' ? (
                                      <Sun className={cn('transition-transform duration-150 group-hover:scale-105 text-lab-pr2 stroke-[1.85]', collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]')} />
                                    ) : (
                                      <Moon className={cn('transition-transform duration-150 group-hover:scale-105 text-lab-pr2 stroke-[1.85]', collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]')} />
                                    )}
                                  </span>
                                  {!collapsedDesktopSidebar && (
                                    <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                      {theme === 'dark' ? 'Light theme' : 'Dark theme'}
                                    </span>
                                  )}
                                </div>
                              </button>

                              {!collapsedDesktopSidebar && (
                                <button
                                  type="button"
                                  tabIndex={isMoreOpen ? 0 : -1}
                                  onClick={() => setHotkeysOpen(true)}
                                  className="block w-full text-left cursor-pointer group"
                                >
                                  <div className="inline-flex max-w-full items-center gap-5 pl-3 pr-5 py-2.5 rounded-full text-lab-pr2 font-normal group-hover:bg-fill-qt/60 group-hover:text-lab-pr transition-colors duration-150">
                                    <span className="size-[26px] shrink-0 flex items-center justify-center">
                                      <Keyboard className="size-[26px] transition-transform duration-150 group-hover:scale-105 text-lab-pr2 stroke-[1.85]" />
                                    </span>
                                    <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                      Shortcuts
                                    </span>
                                  </div>
                                </button>
                              )}

                              {bootstrap?.config?.pwaEnabled !== false && !isPwaInstalled && (
                                <button
                                  type="button"
                                  tabIndex={isMoreOpen ? 0 : -1}
                                  onClick={() => void promptPwaInstall()}
                                  title={collapsedDesktopSidebar ? 'Install app' : undefined}
                                  aria-label="Install app"
                                  className={cn('block text-left cursor-pointer group', collapsedDesktopSidebar ? 'w-auto' : 'w-full')}
                                >
                                  <div className={cn('inline-flex max-w-full items-center rounded-full text-brand-900 font-semibold group-hover:bg-fill-qt/60 transition-colors duration-150', collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5')}>
                                    <span className="size-[26px] shrink-0 flex items-center justify-center">
                                      <Download className={cn('transition-transform duration-150 group-hover:scale-105 stroke-[1.95]', collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]')} />
                                    </span>
                                    {!collapsedDesktopSidebar && (
                                      <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                        Install app
                                      </span>
                                    )}
                                  </div>
                                </button>
                              )}

                              {user && bootstrap?.previousAccount && (
                                <button
                                  type="button"
                                  tabIndex={isMoreOpen ? 0 : -1}
                                  disabled={switchingBack}
                                  onClick={handleQuickSwitchBack}
                                  title={collapsedDesktopSidebar ? `Switch back to @${bootstrap.previousAccount.username}` : undefined}
                                  className={cn('block text-left cursor-pointer disabled:opacity-60 group', collapsedDesktopSidebar ? 'w-auto' : 'w-full')}
                                >
                                  <div className={cn('inline-flex max-w-full items-center rounded-full text-brand-900 font-semibold group-hover:bg-fill-qt/60 transition-colors duration-150', collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5')}>
                                    <span className="size-[26px] shrink-0 flex items-center justify-center">
                                      <RotateCcw className={cn('transition-transform duration-150 group-hover:scale-105 stroke-[1.95]', collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]')} />
                                    </span>
                                    {!collapsedDesktopSidebar && (
                                      <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                        @{bootstrap.previousAccount.username}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              )}

                              {user && (
                                <button
                                  type="button"
                                  tabIndex={isMoreOpen ? 0 : -1}
                                  onClick={() => setSwitcherOpen(true)}
                                  title={collapsedDesktopSidebar ? 'Switch account' : undefined}
                                  aria-label="Switch account"
                                  className={cn('block text-left cursor-pointer group', collapsedDesktopSidebar ? 'w-auto' : 'w-full')}
                                >
                                  <div className={cn('inline-flex max-w-full items-center rounded-full text-lab-pr2 font-normal group-hover:bg-fill-qt/60 group-hover:text-lab-pr transition-colors duration-150', collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5')}>
                                    <span className="size-[26px] shrink-0 flex items-center justify-center">
                                      <Users className={cn('transition-transform duration-150 group-hover:scale-105 text-lab-pr2 stroke-[1.85]', collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]')} />
                                    </span>
                                    {!collapsedDesktopSidebar && (
                                      <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                        Switch account
                                      </span>
                                    )}
                                  </div>
                                </button>
                              )}

                              {user && (
                                <button
                                  type="button"
                                  tabIndex={isMoreOpen ? 0 : -1}
                                  onClick={logout}
                                  title={collapsedDesktopSidebar ? 'Log out' : undefined}
                                  aria-label="Log out"
                                  className={cn('block text-left cursor-pointer group', collapsedDesktopSidebar ? 'w-auto' : 'w-full')}
                                >
                                  <div className={cn('inline-flex max-w-full items-center rounded-full text-red-900 font-normal group-hover:bg-fill-qt/60 transition-colors duration-150', collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5')}>
                                    <span className="size-[26px] shrink-0 flex items-center justify-center">
                                      <LogOut className={cn('transition-transform duration-150 group-hover:scale-105 stroke-[1.85]', collapsedDesktopSidebar ? 'size-[24px]' : 'size-[26px]')} />
                                    </span>
                                    {!collapsedDesktopSidebar && (
                                      <span className="text-[20px] leading-6 tracking-[-0.01em] truncate">
                                        Log out
                                      </span>
                                    )}
                                  </div>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Social-Node Style See More / See Less Toggle Button */}
                          <button
                            type="button"
                            aria-controls="site-nav-more"
                            aria-expanded={isMoreOpen}
                            title={collapsedDesktopSidebar ? (isMoreOpen ? 'See Less' : 'See More') : undefined}
                            aria-label={isMoreOpen ? 'See Less' : 'See More'}
                            onClick={() => setMoreExpanded((o) => !o)}
                            className={cn('block cursor-pointer group', collapsedDesktopSidebar ? 'mx-auto w-auto' : 'w-full text-left')}
                          >
                            <div
                              className={cn(
                                'inline-flex max-w-full items-center rounded-full text-lab-pr2 font-normal group-hover:bg-fill-qt/60 group-hover:text-lab-pr transition-colors duration-150',
                                collapsedDesktopSidebar ? 'size-11 justify-center p-0' : 'gap-5 pl-3 pr-5 py-2.5'
                              )}
                            >
                              <span className="size-[26px] shrink-0 rounded-full bg-fill-qt flex items-center justify-center">
                                <ChevronDown
                                  className={cn(
                                    'size-4 text-lab-pr2 transition-transform duration-300',
                                    isMoreOpen && 'rotate-180'
                                  )}
                                />
                              </span>
                              {!collapsedDesktopSidebar && (
                                <span className="text-[20px] leading-6 tracking-[-0.01em]">
                                  {isMoreOpen ? 'See Less' : 'See More'}
                                </span>
                              )}
                            </div>
                          </button>
                        </div>
                      );
                    })()}
                  </nav>
                </div>

                {/* Fixed Bottom-Left User Profile Pill (Compact avatar when collapsed, X.com pill when expanded) */}
                <div
                  className={cn(
                    'shrink-0 mt-auto pb-3 pt-2 border-t border-bord-tr/60 bg-bg-pr',
                    collapsedDesktopSidebar ? 'w-full px-2 flex justify-center' : 'px-2.5 xl:px-3'
                  )}
                >
                  {user && (
                    <div className={collapsedDesktopSidebar ? '' : 'mb-2'}>
                      <button
                        type="button"
                        onClick={() => setSwitcherOpen(true)}
                        className={cn(
                          'flex items-center rounded-full hover:bg-fill-qt transition-colors cursor-pointer group',
                          collapsedDesktopSidebar ? 'p-1 justify-center' : 'w-full gap-3 p-2.5 text-left'
                        )}
                        title={`Signed in as @${user.username} · Click to switch account`}
                        aria-label="Account options"
                      >
                        <Avatar src={user.avatar} alt={user.username} size="md" className="!size-10 shrink-0 ring-1 ring-bord-pr" />
                        {!collapsedDesktopSidebar && (
                          <>
                            <div className="flex-1 min-w-0">
                              <p className="text-[15px] font-bold text-lab-pr truncate leading-5">
                                {[user.firstName, user.lastName].filter(Boolean).join(' ') || user.username}
                              </p>
                              <p className="text-[14px] text-lab-sc truncate leading-4">@{user.username}</p>
                            </div>
                            <MoreHorizontal className="size-4.5 text-lab-tr group-hover:text-lab-pr shrink-0 mr-0.5" />
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {!collapsedDesktopSidebar && (
                    <>
                      <div className="flex flex-wrap mb-2 leading-5">
                        {features?.businessAccounts !== false && (
                          <Link href="/business" className="hover:underline text-cap-s text-lab-sc mr-2">
                            Business account
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={toggleTheme}
                          className="hover:underline text-cap-s text-lab-sc mr-2 cursor-pointer"
                        >
                          Theme
                        </button>
                        {features?.jobs !== false && (
                          <Link href="/jobs" className="hover:underline text-cap-s text-lab-sc mr-2">
                            Jobs
                          </Link>
                        )}
                        <Link href="/document/help-center" className="hover:underline text-cap-s text-lab-sc mr-2">
                          Help center
                        </Link>
                        <Link href="/api/v1/docs" target="_blank" className="hover:underline text-cap-s text-lab-sc mr-2">
                          API
                        </Link>
                        <Link href="/document/privacy-policy" className="hover:underline text-cap-s text-lab-sc mr-2">
                          Privacy policy
                        </Link>
                        <Link href="/document/cookies-policy" className="hover:underline text-cap-s text-lab-sc mr-2">
                          Cookies policy
                        </Link>
                        <Link href="/document/terms-of-use" className="hover:underline text-cap-s text-lab-sc mr-2">
                          Terms
                        </Link>
                        {user && (
                          <Link href="/settings" className="hover:underline text-cap-s text-lab-sc mr-2">
                            Language
                          </Link>
                        )}
                      </div>
                      <div className="leading-5">
                        <span className="text-cap-s text-lab-sc">
                          {appName} &copy; {new Date().getFullYear()}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </aside>
            )}

            {/* Main Content Wrapper */}
            <div
              className={cn(
                'flex-1 min-w-0',
                viewportLocked
                  ? 'h-full flex flex-col min-h-0 overflow-hidden'
                  : (hideDesktopSidebar ? 'md:pb-0' : 'md:pb-6'),
                hideMobileChrome
                  ? 'pb-0'
                  : 'pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-0'
              )}
            >
              {fullWidth || hideRightRail ? (
                <main
                  className={cn(
                    viewportLocked ? 'h-full flex-1 min-h-0 overflow-hidden' : 'min-h-screen',
                    fullWidth ? 'w-full' : 'max-w-[1280px]'
                  )}
                >
                  {children}
                </main>
              ) : (
                /* Balanced SidedContentLayout centered with equal left & right margins */
                <div className="w-full flex gap-4 xl:gap-6 justify-center lg:justify-start">
                  <main className="w-full max-w-[600px] min-w-0 border-x border-bord-tr min-h-screen shrink-0">
                    {children}
                  </main>
                  <RightRail />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation — stays underneath/hidden when virtual keypad appears */}
      {!hideMobileChrome && (
        <nav
          aria-hidden={keyboardOpen}
          className={cn(
            'md:hidden fixed bottom-0 left-0 right-0 z-50 bg-bg-pr border-t border-bord-tr pb-safe px-safe transition-all duration-150',
            keyboardOpen && 'translate-y-full opacity-0 pointer-events-none invisible'
          )}
        >
          <div className="grid grid-cols-5 h-14 px-2 items-center">
            <Link href="/" className="flex items-center justify-center h-full text-lab-pr">
              <Home className={cn('size-[26px]', pathname === '/' ? 'stroke-[2.5]' : 'stroke-[1.75] text-lab-sc')} />
            </Link>
            <Link href="/watch" className="flex items-center justify-center h-full text-lab-pr" aria-label="Videos">
              <Tv className={cn('size-[26px]', pathname.startsWith('/watch') ? 'stroke-[2.5]' : 'stroke-[1.75] text-lab-sc')} />
            </Link>
            <button
              type="button"
              onClick={() => setMobileCreateOpen((v) => !v)}
              className="flex items-center justify-center h-full text-lab-pr cursor-pointer"
              aria-label="Create"
            >
              <PlusSquare className="size-[26px] stroke-[1.75]" />
            </button>
            <Link
              href={user ? '/messenger' : '/auth/login'}
              className="relative flex items-center justify-center h-full text-lab-pr"
            >
              <MessageCircle className={cn('size-[26px]', pathname.startsWith('/messenger') ? 'stroke-[2.5]' : 'stroke-[1.75] text-lab-sc')} />
              {counters.unreadMessages > 0 && (
                <span className="absolute top-2 right-[calc(50%-20px)] min-w-[16px] h-4 rounded-full bg-brand-900 text-white text-[10px] font-bold flex items-center justify-center px-1">
                  {counters.unreadMessages > 99 ? '99+' : counters.unreadMessages}
                </span>
              )}
            </Link>
            <Link
              href={user ? `/@${user.username}` : loading ? '/' : '/auth/login'}
              className="flex items-center justify-center h-full"
            >
              {user ? (
                <div className="inline-flex border border-bord-card items-center justify-center size-7 rounded-full overflow-hidden">
                  <Avatar src={user.avatar} alt={user.username} size="xs" className="size-full" />
                </div>
              ) : loading ? (
                <span className="size-7 rounded-full bg-fill-qt animate-pulse" aria-hidden="true" />
              ) : (
                <Compass className="size-[26px] text-lab-sc" />
              )}
            </Link>
          </div>
        </nav>
      )}

      {/* Mobile Create ActionSheet (ApplicationNavbar.vue) */}
      <ActionSheet open={mobileCreateOpen} onClose={() => setMobileCreateOpen(false)}>
        <ActionSheetGroup>
          <ActionSheetItem
            label="New Publication"
            icon={FilePlus2}
            onClick={() => {
              setMobileCreateOpen(false);
              router.push('/new/post');
            }}
          />
          <ActionSheetItem
            label="New Story"
            icon={CirclePlus}
            onClick={() => {
              setMobileCreateOpen(false);
              router.push('/new/story');
            }}
          />
          <ActionSheetItem
            label="Play Tic-Tac-Toe"
            icon={Gamepad2}
            onClick={() => {
              setMobileCreateOpen(false);
              router.push('/games');
            }}
          />
        </ActionSheetGroup>
      </ActionSheet>

      {/* Mobile Home Dropdown Menu — Clean Categorized Tiles + Account Actions (zero duplication) */}
      <ActionSheet open={mobileHeaderMenuOpen} onClose={() => setMobileHeaderMenuOpen(false)}>
        <div className="space-y-4">
          {[
            {
              title: 'Community',
              items: [
                features?.pages !== false && { label: 'Pages', href: '/pages', icon: Flag },
                features?.groups !== false && { label: 'Groups', href: '/groups', icon: UsersRound },
                features?.events !== false && { label: 'Events', href: '/events', icon: Calendar },
                { label: 'People', href: '/people', icon: Users },
                features?.dating !== false && { label: 'Dating', href: '/dating', icon: Heart },
              ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ComponentType<{ className?: string }> }>,
            },
            {
              title: 'Media & Play',
              items: [
                features?.reels !== false && { label: 'Reels', href: '/reels', icon: Film },
                features?.watch !== false && { label: 'Videos', href: '/watch', icon: Tv },
                features?.liveStreaming !== false && { label: 'Live', href: '/live-stream', icon: Radio },
                features?.albums !== false && { label: 'Albums', href: '/albums', icon: Images },
                features?.movies !== false && { label: 'Movies', href: '/movies', icon: Clapperboard },
                features?.games !== false && { label: 'Games Arcade', href: '/games/directory', icon: Gamepad2 },
              ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ComponentType<{ className?: string }> }>,
            },
            {
              title: 'Knowledge',
              items: [
                features?.blogs !== false && { label: 'Blogs', href: '/blogs', icon: BookOpen },
                features?.forums !== false && { label: 'Forums', href: '/forums', icon: MessageSquare },
                features?.courses !== false && { label: 'Courses', href: '/courses', icon: GraduationCap },
              ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ComponentType<{ className?: string }> }>,
            },
            {
              title: 'Commerce & Wallet',
              items: [
                features?.marketplace !== false && { label: dict.nav.marketplace, href: '/marketplace', icon: ShoppingBag },
                features?.marketplace !== false && user && { label: 'Orders', href: '/marketplace/orders', icon: Package },
                features?.jobs !== false && { label: dict.nav.jobs, href: '/jobs', icon: Briefcase },
                features?.offers !== false && { label: 'Deals & Offers', href: '/offers', icon: Tag },
                features?.funding !== false && { label: 'Crowdfunding', href: '/funding', icon: HeartHandshake },
                user && features?.wallet !== false && { label: dict.nav.wallet, href: '/wallet', icon: Wallet },
                features?.pro !== false && { label: 'Grovia Pro', href: '/pro', icon: Crown },
                features?.gifts !== false && { label: 'Gifts & Merits', href: '/gifts', icon: Gift },
                features?.affiliates !== false && { label: 'Affiliates', href: '/affiliates', icon: Share2 },
              ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ComponentType<{ className?: string }> }>,
            },
          ]
            .filter((section) => section.items.length > 0)
            .map((section) => (
              <div key={section.title} className="space-y-2">
                <p className="px-1 text-cap-s font-semibold uppercase tracking-wider text-lab-sc">
                  {section.title}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileHeaderMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl bg-bg-pr px-3.5 py-3 text-left text-par-s font-semibold text-lab-pr2 hover:bg-fill-qt active:scale-[0.98] transition-all cursor-pointer"
                      >
                        <Icon className="size-4.5 text-lab-sc shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}

          <div className="space-y-2">
            <p className="px-1 text-cap-s font-semibold uppercase tracking-wider text-lab-sc">
              Account &amp; App
            </p>
            <ActionSheetGroup>
              <ActionSheetItem
                label={dict.nav.bookmarks}
                icon={Bookmark}
                onClick={() => {
                  setMobileHeaderMenuOpen(false);
                  router.push('/bookmarks');
                }}
              />
              {features?.support !== false && (
                <ActionSheetItem
                  label="Help & Support"
                  icon={LifeBuoy}
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    router.push('/support');
                  }}
                />
              )}
              {user && features?.businessAccounts !== false && (
                <ActionSheetItem
                  label="Business account"
                  icon={Building2}
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    router.push('/business');
                  }}
                />
              )}
              {user && isAdmin && (
                <ActionSheetItem
                  label="Admin control panel"
                  icon={ShieldCheck}
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    router.push('/admin');
                  }}
                />
              )}
              {user && (
                <ActionSheetItem
                  label={dict.nav.settings}
                  icon={Settings}
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    router.push('/settings');
                  }}
                />
              )}
              <ActionSheetItem
                label={theme === 'dark' ? 'Light theme' : 'Dark theme'}
                icon={theme === 'dark' ? Sun : Moon}
                onClick={() => {
                  toggleTheme();
                  setMobileHeaderMenuOpen(false);
                }}
              />
              {user && bootstrap?.previousAccount && (
                <ActionSheetItem
                  label={`Switch back to @${bootstrap.previousAccount.username}`}
                  icon={RotateCcw}
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    void handleQuickSwitchBack();
                  }}
                />
              )}
              {user && (
                <ActionSheetItem
                  label="Switch account"
                  icon={Users}
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    setSwitcherOpen(true);
                  }}
                />
              )}
              {bootstrap?.config?.pwaEnabled !== false && !isPwaInstalled && (
                <ActionSheetItem
                  label="Install app"
                  icon={Download}
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    void promptPwaInstall();
                  }}
                />
              )}
              {user && (
                <ActionSheetItem
                  label={dict.nav.logout}
                  icon={LogOut}
                  danger
                  onClick={() => {
                    setMobileHeaderMenuOpen(false);
                    logout();
                  }}
                />
              )}
            </ActionSheetGroup>
          </div>
        </div>
      </ActionSheet>

      {showContactsSidebar && <ContactsSidebar />}
      <Soundbar />
      <PushNotificationPrompt />
      <DeviceSwitcherOverlay />
      {switcherOpen && (
        <AccountSwitcherModal open={switcherOpen} onClose={() => setSwitcherOpen(false)} />
      )}
      {hotkeysOpen && (
        <HotkeysModal open={hotkeysOpen} onClose={() => setHotkeysOpen(false)} />
      )}
    </div>
  );
}
