import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('Dirty Dozen & Eight Pillars static contract checks on firestore.rules', () => {
  assert.ok(fs.existsSync(RULES_PATH), 'firestore.rules must exist');
  assert.ok(fs.existsSync(BLUEPRINT_PATH), 'firebase-blueprint.json must exist');

  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    firestore: Record<string, { schema: { $ref: string } }>;
  };

  // Pillar 0: rules_version = '2' & Global default-deny first
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);

  // Pillar 1: Master Gate using exists() on parent /users/{userId}
  assert.match(rules, /function hasUserProfile\(userId\)/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);

  // Pillar 2 & 3: Path ID hardening & verified email
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);

  // Pillar 5: Bounded array guard on goals milestones & weakTopics
  assert.match(rules, /milestones\.size\(\)\s*<=\s*20/);
  assert.match(rules, /weakTopics\.size\(\)\s*<=\s*20/);

  // Pillar 6: PII isolation path exists and restricted to owner
  assert.match(rules, /match \/private\/\{docId\}/);

  // Pillar 8: Secure list checks resource.data.ownerId without get()/exists()
  assert.match(rules, /allow list:\s*if isOwner\(userId\) && existing\(\)\.ownerId == request\.auth\.uid;/);

  // Dirty Dozen #6: Audit logs & append-only histories block updates
  assert.match(rules, /match \/audit_logs\/\{auditId\}[\s\S]*?allow update:\s*if false;/);
  assert.match(rules, /match \/task_history\/\{historyId\}[\s\S]*?allow update:\s*if false;/);

  // Dirty Dozen #7: Temporal integrity via request.time
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // Dirty Dozen #9: Terminal state locking on evaluated predictions
  assert.match(rules, /existing\(\)\.outcome == 'pending'/);

  // Phase 1 completeness: every subcollection in firebase-blueprint.json is matched
  const collections = Object.keys(blueprint.firestore);
  assert.equal(collections.length, 17, 'All 17 Firestore paths should be modeled in blueprint');
  const requiredSubpaths = [
    'private',
    'preferences',
    'tasks',
    'task_history',
    'routine_history',
    'daily_activity_logs',
    'study_sessions',
    'learning_progress',
    'health_logs',
    'screen_time_records',
    'goals',
    'ai_conversations',
    'memories',
    'predictions',
    'feedback',
    'audit_logs',
  ];
  for (const sub of requiredSubpaths) {
    assert.ok(rules.includes(`match /${sub}/{`), `Missing match block for subcollection /${sub}`);
  }
});
