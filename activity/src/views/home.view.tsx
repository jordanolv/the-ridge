import { House } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import meta, { HOME_DISCOVER_SECTION } from '../../../src/features/activity/views/home.view';
import { SubPage } from '../components/home/SubPage';
import { Discover } from '../pages/Discover';
import { Home } from '../pages/Home';
import { MemberProfile } from '../pages/MemberProfile';
import { defineView, type ViewContext } from './view';

function otherMember({ home, params }: ViewContext): string | null {
  return params.user && params.user !== home.user.id ? params.user : null;
}

function HomeRoute(context: ViewContext) {
  const { session, home, params, navigate } = context;
  const member = otherMember(context);
  const page = params.section === HOME_DISCOVER_SECTION ? 'discover' : member ? `member:${member}` : 'home';
  const pageRef = useRef<HTMLDivElement>(null);
  const backHome = () => navigate(meta.id);

  useLayoutEffect(() => {
    pageRef.current?.closest('main')?.scrollTo({ top: 0 });
  }, [page]);

  return (
    <div ref={pageRef} key={page} className="animate-fade-in">
      {page === 'discover' ? (
        <SubPage onBack={backHome}>
          <Discover session={session} onNavigate={navigate} />
        </SubPage>
      ) : member ? (
        <SubPage onBack={backHome}>
          <MemberProfile session={session} userId={member} onNavigate={navigate} />
        </SubPage>
      ) : (
        <Home session={session} home={home} onNavigate={navigate} />
      )}
    </div>
  );
}

export default defineView(meta, House, context => <HomeRoute {...context} />);
