import React from 'react';
import { BrandMark } from './BrandMark';

interface StartupSplashProps {
  fadingOut: boolean;
}

/**
 * Startup splash overlay rendered on every fresh app launch.
 * Displays strictly the approved Tcmd.A emblem and approved branding text:
 *   - Tcmd.A
 *   - Timetable Control Manage Drawbacks . Ai
 */
export const StartupSplash: React.FC<StartupSplashProps> = ({ fadingOut }) => {
  return (
    <div
      data-testid="startup-splash"
      data-state={fadingOut ? 'fading-out' : 'visible'}
      aria-busy={!fadingOut}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 text-center tcmd-splash-overlay ${
        fadingOut ? 'opacity-0 scale-[1.015] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        backgroundColor: 'var(--theme-bg)',
        backgroundImage: 'var(--theme-bg-image)',
        color: 'var(--theme-text-primary)',
      }}
    >
      <div className="tcmd-splash-content-in">
        <BrandMark variant="splash" animated showTagline />
      </div>
    </div>
  );
};
