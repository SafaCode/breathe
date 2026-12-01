type IconName = 'tablet' | 'phone' | 'normal' | 'inhale' | 'hold' | 'back' | 'next';
const paths: Record<IconName, React.ReactNode> = {
  tablet: <><rect x="2" y="4" width="20" height="16" rx="3" /><path d="M10 17h4" /></>,
  phone: <><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M10 5h4m-3 14h2" /></>,
  normal: <><path d="M2.5 10c3-4 6-4 9 0s6 4 10 0M2.5 15c3-4 6-4 9 0s6 4 10 0" /></>,
  inhale: <path d="M12 21V3m-8 8 8-8 8 8" />,
  hold: <><rect x="5" y="3" width="5" height="18" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="3" width="5" height="18" rx="1" fill="currentColor" stroke="none" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M5 12h14m-6-6 6 6-6 6" />,
};
export function Icon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
