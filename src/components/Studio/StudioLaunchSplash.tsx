import { useEffect } from 'react';
import appIconUrl from '../../assets/studio/AppIcon_1024.png';
import splashHeroUrl from '../../assets/studio/SplashHero.png';

type StudioLaunchSplashProps = {
  visible: boolean;
  onDismiss: () => void;
};

/**
 * Light-mode launch splash ported from Swift `StudioLaunchSplashOverlay`.
 * Auto-dismisses after 1.75s or on click; never renders in headless jsdom tests.
 */
export function StudioLaunchSplash({ visible, onDismiss }: StudioLaunchSplashProps) {
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(onDismiss, 1750);
    return () => window.clearTimeout(timer);
  }, [visible, onDismiss]);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="BobFWTools Studio startup"
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center overflow-hidden bg-white"
    >
      <img
        src={splashHeroUrl}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/85 via-white/55 to-white/95"
      />
      <div className="relative flex flex-col items-center gap-5 p-10 text-center">
        <img
          src={appIconUrl}
          alt="BobFWTools Studio logo"
          className="h-[118px] w-[118px] rounded-[26px] border border-[#a33d0d]/35 object-cover shadow-[0_14px_34px_rgba(163,61,13,0.28)]"
        />
        <div className="space-y-1.5">
          <div className="text-[26px] font-extrabold tracking-[0.14em] text-[#182435]">
            BOBFWTOOLS <span className="text-[#a33d0d]">STUDIO</span>
          </div>
          <div className="font-mono text-[11px] font-bold tracking-[0.15em] text-[#815000]">
            PHOENIX FORGE · WINDOWS 11 HARDWARE WORKBENCH
          </div>
        </div>
        <div className="inline-flex items-center gap-2.5 rounded-full border border-[#a33d0d]/30 bg-[#fff3ea]/90 px-4 py-2 font-mono text-[11.5px] font-medium text-[#182435]">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#a33d0d]" />
          Starting workspace…
        </div>
      </div>
    </div>
  );
}
