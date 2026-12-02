'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import CreationJobs from '../crea/CreationJobs';

export default function CreationJobNotice() {
  const pathname = usePathname();
  const [update, setUpdate] = useState(0);
  useEffect(() => {
    const refresh = () => setUpdate(value => value + 1);
    window.addEventListener('creation-jobs-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('creation-jobs-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  if (pathname === '/crea') return null;
  return <CreationJobs key={pathname} update={update} compact />;
}
