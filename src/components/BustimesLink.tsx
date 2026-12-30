import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { TransitLeg } from '../types';
import { bustimesSearchUrl, resolveBustimesTripUrl } from '../lib/links';

/** Link to the bustimes.org trip, or a search if the exact trip is not found. */
export function BustimesLink({
  leg,
  className = 'timeline-bustimes',
}: {
  leg: TransitLeg;
  className?: string;
}) {
  const searchUrl = bustimesSearchUrl(leg);
  const [url, setUrl] = useState<string | null>(searchUrl);

  useEffect(() => {
    let active = true;
    if (!searchUrl) return;
    setUrl(searchUrl);
    void resolveBustimesTripUrl(leg).then((resolved) => {
      if (active && resolved) setUrl(resolved);
    });
    return () => {
      active = false;
    };
  }, [leg, searchUrl]);

  if (!searchUrl) return null;

  return (
    <a
      className={className}
      href={url ?? searchUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      Open bus trip on bustimes.org
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}
