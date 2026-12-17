import { Outlet } from '@tanstack/react-router';

import { DisplayTimeZoneContext } from '@/hooks/useDateFormatters';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';

import { Footer } from '../Footer';
import { Navbar } from '../Navbar';
import { Sidebar } from '../Sidebar';

export const Layout = () => {
  const { data } = useSetupStateQuery();
  return (
    <div className="flex h-screen w-screen flex-col md:flex-row" data-testid="layout">
      <div className="absolute md:hidden">
        <Navbar />
      </div>
      <div className="hidden md:flex md:shrink-0">
        <Sidebar />
      </div>
      {/* `relative` establishes a containing block so absolutely-positioned
          descendants (e.g. the visually-hidden native inputs inside libui
          Checkbox/RadioGroup/Switch) are anchored to — and clipped by — this
          scroll container rather than escaping to the viewport and inflating
          the document height. */}
      <div
        className="relative flex grow scrollbar-none flex-col overflow-y-scroll pt-14 md:pt-0"
        data-testid="layout-main"
      >
        <main className="container flex grow flex-col">
          <DisplayTimeZoneContext value={data.displayTimeZone}>
            <Outlet />
          </DisplayTimeZoneContext>
        </main>
        <Footer />
      </div>
    </div>
  );
};
