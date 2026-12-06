import type { IconName } from '$lib/ui/icon';

const { version, revision } = __FLOAT_VIEW_BUILD_INFO__;
const developmentLabel = revision ? `Development build ${revision.slice(0, 7)}` : 'Development build';

export const bottomTabs = [
  {
    label: 'connect',
    href: '#/',
    routeId: '/',
    icon: 'bluetooth',
    title: 'Connect',
    subtitle: "Where's my board at?",
  },
  {
    label: 'sessions',
    href: '#/sessions',
    routeId: '/sessions',
    icon: 'route',
    title: 'Sessions',
    subtitle: '',
  },
  {
    label: 'settings',
    href: '#/settings',
    routeId: '/settings',
    icon: 'settings',
    title: 'Settings',
    subtitle: version ?? developmentLabel,
    subtitleClass: 'text-sm wrap-anywhere text-muted',
  },
] as const satisfies readonly {
  label: string;
  href: string;
  routeId: string;
  icon: IconName;
  title: string;
  subtitle: string;
  subtitleClass?: string;
}[];

export type BottomTab = (typeof bottomTabs)[number];

/** SvelteKit's hash router keeps route queries inside the fragment. */
export function routeSearchParams(url: URL): URLSearchParams {
  return new URL(url.hash.slice(1) || '/', url).searchParams;
}

export function bottomTabForRoute(routeId: string | null): BottomTab | undefined {
  return bottomTabs.find((tab) => tab.routeId === routeId);
}
