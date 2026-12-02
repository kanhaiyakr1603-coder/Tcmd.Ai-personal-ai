import { AppUsageLimit, LocationRule } from '../types/sonal';
import { parseTimeToMinutes } from './adaptiveScheduler';

const EARTH_RADIUS_M = 6371000;

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isTimeWithinWindow(currentHHMM: string, startHHMM: string, endHHMM: string): boolean {
  const cur = parseTimeToMinutes(currentHHMM);
  const start = parseTimeToMinutes(startHHMM);
  const end = parseTimeToMinutes(endHHMM);
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  // Overnight window (e.g., 22:00 - 06:00)
  return cur >= start || cur <= end;
}

export function isInsideLocation(
  userLat: number,
  userLon: number,
  rule: LocationRule,
  currentHHMM: string
): boolean {
  if (!rule.enabled) return false;
  const dist = haversineDistanceMeters(userLat, userLon, rule.latitude, rule.longitude);
  if (dist > rule.radiusMeters) return false;
  return isTimeWithinWindow(currentHHMM, rule.allowedHoursStart, rule.allowedHoursEnd);
}

export interface EffectiveAppPolicy {
  appName: string;
  baseLimitMinutes: number;
  effectiveLimitMinutes: number | null; // null means unlimited
  activeLocationName: string | null;
  status: 'normal' | 'warning' | 'exceeded' | 'unlimited';
}

export function computeEffectiveAppPolicies(
  appLimits: AppUsageLimit[],
  activeLocation: LocationRule | null
): EffectiveAppPolicy[] {
  return appLimits.map((app) => {
    const locRule = activeLocation?.appLimits.find(
      (l) => l.appName.toLowerCase() === app.appName.toLowerCase()
    );

    // If inside an active study location, apply the stricter location-based limit when configured
    const effectiveLimit = locRule
      ? Math.min(app.dailyLimitMinutes, locRule.limitMinutes)
      : app.dailyLimitMinutes;

    let status: EffectiveAppPolicy['status'] = 'normal';
    if (effectiveLimit === null) {
      status = 'unlimited';
    } else if (app.usedTodayMinutes >= effectiveLimit) {
      status = 'exceeded';
    } else if (app.usedTodayMinutes >= effectiveLimit * 0.8) {
      status = 'warning';
    }

    return {
      appName: app.appName,
      baseLimitMinutes: app.dailyLimitMinutes,
      effectiveLimitMinutes: effectiveLimit,
      activeLocationName: locRule && activeLocation ? activeLocation.name : null,
      status,
    };
  });
}
