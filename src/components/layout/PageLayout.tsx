import { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { BottomNav } from './BottomNav';

interface PageLayoutProps {
  children: ReactNode;
}

export function PageLayout({ children }: PageLayoutProps) {
  const location = useLocation();
  const hideNav = location.pathname === '/workout/active';

  return (
    <div className="flex flex-col h-full overflow-hidden pt-safe-top pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <main
        key={location.pathname}
        className={
          hideNav
            ? 'flex-1 min-h-0 overflow-hidden flex flex-col'
            : 'flex-1 min-h-0 overflow-y-auto overscroll-contain'
        }
      >
        <div
          className={`page-enter w-full max-w-2xl mx-auto ${hideNav ? 'flex-1 min-h-0 flex flex-col' : ''}`}
        >
          {children}
        </div>
      </main>
      {!hideNav && <BottomNav />}
    </div>
  );
}
