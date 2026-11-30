export function withTargetUniversity(path: "/compare" | "/login" | "/register" | "/forgot-password", targetUniversity?: string) {
  return targetUniversity ? `${path}?${new URLSearchParams({ targetUniversity })}` : path;
}
