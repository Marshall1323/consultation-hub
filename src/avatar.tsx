import { useState } from 'react';

export function Avatar({ url, className = '' }: { url: string | null | undefined; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const source = url && url !== failedUrl ? url : null;

  return <span className={`avatar ${className}${source ? ' avatar--photo' : ''}`} aria-hidden="true">
    {source && <img src={source} alt="" onError={() => setFailedUrl(source)} />}
  </span>;
}
