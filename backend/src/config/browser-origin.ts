export function allowsBrowserOrigin(origin: string | undefined) {
  const configured = process.env.BROWSER_ORIGINS?.split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return (
    !origin ||
    (configured?.length
      ? configured.includes(origin)
      : process.env.NODE_ENV !== 'production' &&
        ['http://localhost:3003', 'http://localhost:3010'].includes(origin))
  );
}

export function corsOrigin(
  origin: string | undefined,
  callback: (error: Error | null, allowed: boolean) => void,
) {
  callback(null, allowsBrowserOrigin(origin));
}
