import { NavSection, TaskPriority } from '../types/sonal';

export interface PendingTaskDraft {
  step: 'name' | 'duration' | 'priority';
  name?: string;
  estimatedMinutes?: number;
  priority?: TaskPriority;
}

export type VoiceAction =
  | { type: 'ask_followup'; message: string; draft: PendingTaskDraft }
  | { type: 'create_task'; name: string; estimatedMinutes: number; priority: TaskPriority; message: string }
  | { type: 'update_duration'; taskQuery: string; minutes: number; message: string }
  | { type: 'update_priority'; taskQuery: string; priority: TaskPriority; message: string }
  | { type: 'delete_task_confirm'; taskQuery: string; message: string }
  | { type: 'optimize_day'; message: string }
  | { type: 'start_next_task'; message: string }
  | { type: 'what_to_study_now'; message: string }
  | { type: 'remaining_time'; message: string }
  | { type: 'explain_missed'; message: string }
  | { type: 'water_reminder'; message: string }
  | { type: 'generate_roadmap'; goal: string; message: string }
  | { type: 'teach_next_chapter'; message: string }
  | { type: 'start_focus'; message: string }
  | { type: 'navigate'; section: NavSection; message: string }
  | { type: 'delegate_to_ai'; prompt: string };

export function parsePriorityFromText(text: string): TaskPriority | null {
  const lower = text.toLowerCase();
  if (/most[\s_-]*imp|most important|sabse zaroori|top priority|critical/.test(lower)) return 'MOST_IMP';
  if (/\bleast\b|optional|sabse kam/.test(lower)) return 'LEAST';
  if (/\bless\b|low priority|kam zaroori/.test(lower)) return 'LESS';
  if (/\bmid\b|medium|moderate|normal/.test(lower)) return 'MID';
  if (/\bimp\b|important|high priority|zaroori/.test(lower)) return 'IMP';
  return null;
}

export function parseDurationMinutes(text: string): number | null {
  const lower = text.toLowerCase();
  const wordMap: Record<string, number> = {
    one: 1,
    ek: 1,
    two: 2,
    do: 2,
    three: 3,
    teen: 3,
    half: 0.5,
    aadha: 0.5,
  };

  // e.g. "1.5 hours", "2 hrs", "one hour"
  const numHourMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hour|hours|hr|hrs|ghanta|ghante)/);
  if (numHourMatch) {
    return Math.max(5, Math.round(Number.parseFloat(numHourMatch[1]) * 60));
  }
  const wordHourMatch = lower.match(/\b(one|two|three|half|ek|do|teen|aadha)\s*(?:hour|hours|hr|hrs|ghanta|ghante)/);
  if (wordHourMatch) {
    return Math.max(5, Math.round(wordMap[wordHourMatch[1]] * 60));
  }

  const minMatch = lower.match(/(\d+)\s*(?:minute|minutes|min|mins|m\b)/);
  if (minMatch) {
    return Math.max(5, Number.parseInt(minMatch[1], 10));
  }

  // Pure number when answering duration prompt
  const pureNum = lower.trim().match(/^(\d+)$/);
  if (pureNum) {
    return Math.max(5, Number.parseInt(pureNum[1], 10));
  }

  return null;
}

export function parseVoiceCommand(
  rawInput: string,
  pendingDraft: PendingTaskDraft | null = null
): VoiceAction {
  const input = rawInput.trim();
  const lower = input.toLowerCase();

  // Handle multi-turn slot filling for incomplete task creation
  if (pendingDraft) {
    if (/^(cancel|stop|never mind|ruko|chhodo)$/i.test(lower)) {
      return {
        type: 'delegate_to_ai',
        prompt: 'Acknowledge briefly that the task creation was cancelled.',
      };
    }

    if (pendingDraft.step === 'name') {
      const cleanedName = input.replace(/^(call it|name it|it is|named)\s+/i, '').trim();
      return {
        type: 'ask_followup',
        message: `Got it — "${cleanedName}". How much time should I allocate?`,
        draft: { ...pendingDraft, name: cleanedName, step: 'duration' },
      };
    }

    if (pendingDraft.step === 'duration') {
      const mins = parseDurationMinutes(input);
      if (!mins) {
        return {
          type: 'ask_followup',
          message: 'Please tell me the duration in minutes or hours (for example, "45 minutes" or "1 hour").',
          draft: pendingDraft,
        };
      }
      return {
        type: 'ask_followup',
        message: `Allocated ${mins} minutes. What priority should I assign — MOST_IMP, IMP, MID, LESS, or LEAST?`,
        draft: { ...pendingDraft, estimatedMinutes: mins, step: 'priority' },
      };
    }

    if (pendingDraft.step === 'priority') {
      const prio = parsePriorityFromText(input);
      if (!prio) {
        return {
          type: 'ask_followup',
          message: 'Which priority level fits best: MOST_IMP, IMP, MID, LESS, or LEAST?',
          draft: pendingDraft,
        };
      }
      const name = pendingDraft.name || 'New Study Task';
      const minutes = pendingDraft.estimatedMinutes || 45;
      return {
        type: 'create_task',
        name,
        estimatedMinutes: minutes,
        priority: prio,
        message: `Your "${name}" task has been created for ${minutes} minutes with ${prio} priority and added to today's schedule.`,
      };
    }
  }

  // Create task commands (English & Hindi)
  if (/(create|add|new|banao|jodo).*(task|kaam)/i.test(lower)) {
    const namedMatch = input.match(/(?:named|called|titled|name)\s+["']?([^,"'.]+?)["']?(?:\s+for|\s+with|$)/i);
    const extractedName = namedMatch ? namedMatch[1].trim() : undefined;
    const extractedMins = parseDurationMinutes(input);
    const extractedPrio = parsePriorityFromText(input);

    if (!extractedName) {
      return {
        type: 'ask_followup',
        message: 'Sure! What should I name this task?',
        draft: { step: 'name', estimatedMinutes: extractedMins ?? undefined, priority: extractedPrio ?? undefined },
      };
    }
    if (!extractedMins) {
      return {
        type: 'ask_followup',
        message: `How much time should I allocate for "${extractedName}"?`,
        draft: { step: 'duration', name: extractedName, priority: extractedPrio ?? undefined },
      };
    }
    if (!extractedPrio) {
      return {
        type: 'ask_followup',
        message: `What priority should I assign to "${extractedName}" (${extractedMins} min) — MOST_IMP, IMP, MID, LESS, or LEAST?`,
        draft: { step: 'priority', name: extractedName, estimatedMinutes: extractedMins },
      };
    }
    return {
      type: 'create_task',
      name: extractedName,
      estimatedMinutes: extractedMins,
      priority: extractedPrio,
      message: `Your "${extractedName}" task has been created for ${extractedMins} minutes with ${extractedPrio} priority.`,
    };
  }

  // Optimize day (English & Hindi)
  if (/(optimize|reorganize|reschedule|rebuild).*(day|routine|schedule|timetable)|din optimize|woke up late|late utha/i.test(lower)) {
    return {
      type: 'optimize_day',
      message: 'Running your priority-aware adaptive optimizer now.',
    };
  }

  // Update duration
  if (/(change|update|set).*(duration|time)\s+to/i.test(lower)) {
    const mins = parseDurationMinutes(input);
    const queryMatch = input.match(/(?:change|update|set)\s+(?:my\s+)?(.+?)\s+(?:duration|time)/i);
    if (mins && queryMatch) {
      return {
        type: 'update_duration',
        taskQuery: queryMatch[1].trim(),
        minutes: mins,
        message: `Updating "${queryMatch[1].trim()}" duration to ${mins} minutes.`,
      };
    }
  }

  // Update priority
  if (/(give|set|change|make).*(priority)/i.test(lower)) {
    const prio = parsePriorityFromText(input);
    if (prio) {
      const targetMatch = input.match(/(?:give|set|change|make)\s+(?:my\s+)?(.+?)\s+(?:to\s+)?(?:most|imp|mid|less|least|high|low|top)/i);
      return {
        type: 'update_priority',
        taskQuery: targetMatch ? targetMatch[1].trim() : 'latest',
        priority: prio,
        message: `Assigning ${prio} priority.`,
      };
    }
  }

  // Destructive remove task -> requires confirmation
  if (/(remove|delete|hatao)\s+(?:my\s+)?(.+)/i.test(lower)) {
    const match = input.match(/(?:remove|delete|hatao)\s+(?:my\s+)?(.+)/i);
    const target = match ? match[1].replace(/\.$/, '').trim() : '';
    if (target) {
      return {
        type: 'delete_task_confirm',
        taskQuery: target,
        message: `Please confirm if you want me to delete "${target}" from your tasks.`,
      };
    }
  }

  // Start next task
  if (/(start|begin).*(next task|active task)|agla task/i.test(lower)) {
    return {
      type: 'start_next_task',
      message: 'Starting your next scheduled priority task and activating its countdown timer.',
    };
  }

  // Start focus mode
  if (/(start|open|begin).*(focus|pomodoro|deep work)/i.test(lower)) {
    return {
      type: 'start_focus',
      message: 'Opening Focus Mode to launch a distraction-controlled study session.',
    };
  }

  // What should I study now?
  if (/what should i (study|do) now|abhi kya padhu/i.test(lower)) {
    return {
      type: 'what_to_study_now',
      message: 'Checking your active timetable and priority hierarchy.',
    };
  }

  // Remaining productive time
  if (/how much.*(time|hours).*remaining|kitna time bacha/i.test(lower)) {
    return {
      type: 'remaining_time',
      message: 'Calculating remaining productive hours before your sleep target.',
    };
  }

  // Explain missed tasks
  if (/missed task|skipped task|kya chhoota/i.test(lower)) {
    return {
      type: 'explain_missed',
      message: 'Reviewing today’s missed and deferred tasks.',
    };
  }

  // Water reminder
  if (/(remind|log|drink).*(water|pani)/i.test(lower)) {
    return {
      type: 'water_reminder',
      message: 'Logged a hydration check and verified your water reminder is active.',
    };
  }

  // Roadmap generation
  if (/roadmap\s+(?:for|to)\s+(?:becoming\s+(?:a|an)\s+)?(.+)/i.test(lower)) {
    const match = input.match(/roadmap\s+(?:for|to)\s+(?:becoming\s+(?:a|an)\s+)?(.+)/i);
    const goal = match ? match[1].replace(/[?.!]$/, '').trim() : 'Data Science';
    return {
      type: 'generate_roadmap',
      goal,
      message: `Opening AI Learning Centre to prepare a structured ${goal} roadmap.`,
    };
  }

  // Teach next chapter
  if (/teach me.*chapter|next chapter|padhao/i.test(lower)) {
    return {
      type: 'teach_next_chapter',
      message: 'Opening your current chapter in AI Teacher mode.',
    };
  }

  return {
    type: 'delegate_to_ai',
    prompt: input,
  };
}
