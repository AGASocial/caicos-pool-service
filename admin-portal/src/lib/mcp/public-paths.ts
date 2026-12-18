/** Paths that must stay outside locale prefixes and login redirects. */
export function isWellKnownPath(pathname: string): boolean {
  return pathname === '/.well-known' || pathname.startsWith('/.well-known/');
}
