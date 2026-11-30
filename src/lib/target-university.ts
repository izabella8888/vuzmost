export function withTargetUniversity(path: "/compare" | "/login" | "/register", targetUniversity?: string) {
  return targetUniversity ? `${path}?${new URLSearchParams({ targetUniversity })}` : path;
}
