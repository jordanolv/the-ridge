import { useState } from 'react';
import { brandUrl } from '../lib/api';
import { useBranding } from '../lib/branding';

export function Logo({ size = 36 }: { size?: number }) {
  const { brandName } = useBranding();
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="text-gradient text-xl font-black">{brandName.charAt(0).toUpperCase()}</span>;
  return <img data-ui="logo" src={brandUrl('logo')} alt={brandName} style={{ height: size }} onError={() => setFailed(true)} className="w-auto drop-shadow-[0_0_12px_rgba(167,139,250,0.45)]" />;
}
