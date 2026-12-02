import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEffectiveAppPolicies,
  haversineDistanceMeters,
  isInsideLocation,
} from './locationRules';
import { AppUsageLimit, LocationRule } from '../types/sonal';

const libraryRule: LocationRule = {
  id: 'loc-1',
  name: 'Campus Library',
  addressLabel: 'Block B',
  latitude: 28.5459,
  longitude: 77.1926,
  radiusMeters: 200,
  enabled: true,
  allowedHoursStart: '08:00',
  allowedHoursEnd: '21:00',
  appLimits: [{ appName: 'Instagram', limitMinutes: 45 }],
  productivityNotifications: true,
};

const apps: AppUsageLimit[] = [
  {
    id: 'a1',
    appName: 'Instagram',
    category: 'Social',
    dailyLimitMinutes: 90,
    usedTodayMinutes: 50,
    weeklyMinutes: [50, 50, 50, 50, 50, 50, 50],
    restrictedInFocus: true,
    warned: false,
  },
];

test('haversine distance and geofence window checks work accurately', () => {
  assert.ok(haversineDistanceMeters(28.5459, 77.1926, 28.5459, 77.1926) < 1);
  assert.equal(isInsideLocation(28.5459, 77.1926, libraryRule, '10:30'), true);
  assert.equal(isInsideLocation(28.5459, 77.1926, libraryRule, '22:30'), false);
  assert.equal(isInsideLocation(28.6000, 77.2500, libraryRule, '10:30'), false);
});

test('entering study location tightens app limit and flags exceeded status', () => {
  const insidePolicies = computeEffectiveAppPolicies(apps, libraryRule);
  assert.equal(insidePolicies[0].effectiveLimitMinutes, 45);
  assert.equal(insidePolicies[0].status, 'exceeded');
  assert.equal(insidePolicies[0].activeLocationName, 'Campus Library');

  const outsidePolicies = computeEffectiveAppPolicies(apps, null);
  assert.equal(outsidePolicies[0].effectiveLimitMinutes, 90);
  assert.equal(outsidePolicies[0].status, 'normal');
  assert.equal(outsidePolicies[0].activeLocationName, null);
});
