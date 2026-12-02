import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDurationMinutes,
  parsePriorityFromText,
  parseVoiceCommand,
} from './voiceCommandParser';

test('parses English and Hindi durations and priorities', () => {
  assert.equal(parseDurationMinutes('one hour'), 60);
  assert.equal(parseDurationMinutes('2 hours'), 120);
  assert.equal(parseDurationMinutes('45 minutes'), 45);
  assert.equal(parseDurationMinutes('ek ghanta'), 60);
  assert.equal(parsePriorityFromText('Most important'), 'MOST_IMP');
  assert.equal(parsePriorityFromText('sabse zaroori'), 'MOST_IMP');
  assert.equal(parsePriorityFromText('LESS priority'), 'LESS');
});

test('handles multi-turn incomplete task creation flow', () => {
  const step1 = parseVoiceCommand('Sonal, create a new task.');
  assert.equal(step1.type, 'ask_followup');
  assert.equal(step1.draft.step, 'name');

  const step2 = parseVoiceCommand('DSA practice', step1.draft);
  assert.equal(step2.type, 'ask_followup');
  assert.equal(step2.draft.step, 'duration');
  assert.equal(step2.draft.name, 'DSA practice');

  const step3 = parseVoiceCommand('One hour', step2.draft);
  assert.equal(step3.type, 'ask_followup');
  assert.equal(step3.draft.step, 'priority');
  assert.equal(step3.draft.estimatedMinutes, 60);

  const step4 = parseVoiceCommand('Most important', step3.draft);
  assert.equal(step4.type, 'create_task');
  assert.equal(step4.name, 'DSA practice');
  assert.equal(step4.estimatedMinutes, 60);
  assert.equal(step4.priority, 'MOST_IMP');
});

test('recognizes direct action commands and destructive confirmations', () => {
  assert.equal(parseVoiceCommand('Optimize my entire day').type, 'optimize_day');
  assert.equal(parseVoiceCommand('Sonal, mera din optimize karo').type, 'optimize_day');
  assert.equal(parseVoiceCommand('Remove my evening workout').type, 'delete_task_confirm');
  assert.equal(parseVoiceCommand('Remind me to drink water').type, 'water_reminder');
  const roadmap = parseVoiceCommand('Give me a roadmap for becoming a data scientist');
  assert.equal(roadmap.type, 'generate_roadmap');
  assert.equal(roadmap.goal.toLowerCase(), 'data scientist');
});
