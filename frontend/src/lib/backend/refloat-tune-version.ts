/** Preserve the existing public/stored identity normalization for audited betas. */
export function tunePackageVersion(version: string): string {
  return version === '1.3.1-beta2' || version === '1.3.1-beta3' ? '1.3.1' : version;
}

/** Version label only. The backend checks schema and wire compatibility for each Tune. */
export function tuneCompatibilityVersion(version: string): string {
  const canonical = tunePackageVersion(version);
  const match = /^(1\.[0-3])\.(0|[1-9]\d{0,2})$/.exec(canonical);
  return match && Number(match[2]) <= 255 ? `${match[1]}.x` : canonical;
}
