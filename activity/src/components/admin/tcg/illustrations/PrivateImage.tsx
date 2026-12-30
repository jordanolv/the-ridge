import { ImageOff } from 'lucide-react';
import type { Session } from '../../../../lib/session';
import { usePrivateImage } from '../../../../lib/tcg-illustration-api';

export function PrivateImage({ session, url, alt, className = '' }: { session: Session; url: string | null; alt: string; className?: string }) {
  const source = usePrivateImage(session, url);
  if (!source)
    return (
      <div className={`flex items-center justify-center bg-white/[0.04] text-white/30 ${className}`}>
        <ImageOff size={18} />
      </div>
    );
  return <img src={source} alt={alt} className={`object-cover ${className}`} />;
}
