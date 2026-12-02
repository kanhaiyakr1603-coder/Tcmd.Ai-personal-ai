import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  Check,
  Flame,
  HeartPulse,
  Mic,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { BrandMark, TcmdStarIcon } from './BrandMark';

interface LandingHomepageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

type SonalPreviewId = 'priority' | 'recovery' | 'teacher';

interface SonalPreviewScenario {
  id: SonalPreviewId;
  tabLabel: string;
  contextLabel: string;
  userMessage: string;
  sonalReply: string;
  actionPreview: string;
}

const SONAL_SCENARIOS: SonalPreviewScenario[] = [
  {
    id: 'priority',
    tabLabel: 'What to do now',
    contextLabel: 'Sonal Priority Guidance · Live Schedule',
    userMessage: 'Sonal, what should I do now?',
    sonalReply:
      "Let's review your priorities. You have an important study session pending, and your next available time slot is 45 minutes. Shall we begin?",
    actionPreview: 'Recommended action: Start 45-min focused study block · Next commitment at 11:30',
  },
  {
    id: 'recovery',
    tabLabel: 'Day recovery',
    contextLabel: 'Adaptive Routine · Delayed Task Recovery',
    userMessage: 'Sonal, I woke up 90 minutes late today. Can you rebuild my schedule?',
    sonalReply:
      "I've protected your highest-priority study blocks and meals, trimmed lower-priority items, and preserved your evening family call. Review the updated timetable before I apply it.",
    actionPreview: 'Protected: Core priority blocks · Rescheduled: Flexible task · Sleep target unchanged',
  },
  {
    id: 'teacher',
    tabLabel: 'Master Teacher',
    contextLabel: 'AI Master Teacher · Guided Revision',
    userMessage: 'Sonal, teach me Dynamic Programming from the ground up.',
    sonalReply:
      "Hi! I'm Sonal. Let's start with why Dynamic Programming matters, build intuition through a real-life example, walk through overlapping subproblems step by step, and check your understanding with practice exercises.",
    actionPreview: 'Saved to your learning progress · Personalized revision scheduled in 3 days',
  },
];

const SPECIAL_FEATURES = [
  {
    index: '01.',
    title: 'Personal Life Manager',
    spanClass: 'lg:col-span-7',
    icon: CalendarClock,
    description:
      'Organize your entire day with intelligent timetables, personalized routines, task priorities, deadlines and smart scheduling. Keep track of completed, pending, delayed and missed tasks without losing sight of what matters.',
    highlights: [
      'Intelligent daily timetables & personalized routines',
      'Task priorities, deadlines & smart scheduling',
      'Track completed, pending, delayed & missed tasks',
    ],
  },
  {
    index: '02.',
    title: 'Sonal – Your Personal AI Assistant',
    spanClass: 'lg:col-span-5',
    icon: Sparkles,
    description:
      'Meet Sonal, your intelligent companion who helps you make better decisions, organize your day, manage responsibilities, stay focused and decide what to do next. Get personalized guidance whenever you need it.',
    highlights: [
      'Decide what to do next with live context',
      'Conversational chat & natural voice companion',
      'Personalized guidance for daily responsibilities',
    ],
  },
  {
    index: '03.',
    title: 'AI Master Teacher',
    spanClass: 'lg:col-span-5',
    icon: BookOpen,
    description:
      'Transform the way you learn. Study subjects from basic concepts to advanced topics through step-by-step explanations, real-life examples, interactive questions, practice exercises, personalized revision and progress tracking.',
    highlights: [
      'Step-by-step explanations from basic to advanced',
      'Real-life examples, interactive questions & practice',
      'Personalized revision & mastery tracking',
    ],
  },
  {
    index: '04.',
    title: 'Smart Health & Nutrition',
    spanClass: 'lg:col-span-7',
    icon: HeartPulse,
    description:
      'Build healthier daily habits with reminders for water, meals, exercise, breaks and sleep. Maintain a more balanced routine while keeping your personal well-being in mind.',
    highlights: [
      'Hydration, meal & nutrition reminders',
      'Exercise, recovery breaks & sleep consistency',
      'Balanced routine built around personal well-being',
    ],
  },
  {
    index: '05.',
    title: 'Intelligent Productivity & Focus',
    spanClass: 'lg:col-span-4',
    icon: SlidersHorizontal,
    description:
      'Manage your priorities, reduce distractions, track your screen time, create focused study sessions and make better use of every day.',
    highlights: [
      'Distraction-aware focus sessions',
      'Screen time awareness & priority control',
    ],
  },
  {
    index: '06.',
    title: 'Motivation Mode',
    spanClass: 'lg:col-span-4',
    icon: Flame,
    description:
      'Stay inspired, overcome procrastination and keep moving towards your goals with motivational content, positive encouragement and personalized progress insights.',
    highlights: [
      'Overcome procrastination with momentum cues',
      'Positive encouragement & progress insights',
    ],
  },
  {
    index: '07.',
    title: 'Analytics & Progress Reports',
    spanClass: 'lg:col-span-4',
    icon: BarChart3,
    description:
      'Understand how you spend your time, monitor your productivity, track learning progress, identify areas for improvement and celebrate your achievements.',
    highlights: [
      'Time, productivity & learning analytics',
      'Clear improvement areas & milestone tracking',
    ],
  },
] as const;

export const LandingHomepage: React.FC<LandingHomepageProps> = ({ onGetStarted, onSignIn }) => {
  const [activeScenarioId, setActiveScenarioId] = useState<SonalPreviewId>('priority');
  const activeScenario =
    SONAL_SCENARIOS.find((item) => item.id === activeScenarioId) || SONAL_SCENARIOS[0];

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      id="top"
      className="min-h-screen bg-transparent text-[var(--theme-text-primary)] overflow-x-clip"
    >
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[var(--theme-border)] bg-[var(--theme-header-bg)] backdrop-blur-xl">
        <div className="max-w-[1220px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Mark + Wordmark (single line, no clutter) */}
          <a
            href="#top"
            aria-label="Tcmd.A Home"
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-focus-ring)] rounded-lg shrink-0"
          >
            <BrandMark variant="primary" size="md" />
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Homepage navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--theme-text-secondary)]"
          >
            <a
              href="#features"
              className="hover:text-[var(--theme-text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#meet-sonal"
              className="hover:text-[var(--theme-text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Meet Sonal
            </a>
            <a
              href="#why-tcmd"
              className="hover:text-[var(--theme-text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Why Tcmd.A
            </a>
            <button
              type="button"
              onClick={onSignIn}
              className="hover:text-[var(--theme-text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </nav>

          {/* Zone 3: Single Primary Action (+ compact mobile Sign In) */}
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="md:hidden text-sm font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="inline-flex items-center justify-center rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* HERO SECTION */}
        <section className="max-w-[1220px] mx-auto px-5 sm:px-8 pt-12 pb-18 sm:pt-18 sm:pb-24 lg:pt-22 lg:pb-26">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Hero Editorial Copy */}
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-xs sm:text-sm font-medium text-[var(--theme-text-muted)] tracking-tight">
                  <span className="font-display font-bold text-[var(--theme-text-primary)]">
                    Tcmd.A – Your Personal AI Assistant
                  </span>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span>Timetable Control Manage Drawbacks . Ai</span>
                </p>

                <h1 className="font-display font-bold text-[clamp(2.2rem,4.3vw,3.75rem)] leading-[1.08] tracking-[-0.03em] text-[var(--theme-text-primary)]">
                  One intelligent companion. Every part of your life. One smarter you.
                </h1>

                <p className="text-base sm:text-lg text-[var(--theme-text-secondary)] leading-relaxed max-w-2xl">
                  <strong className="font-semibold text-[var(--theme-text-primary)]">
                    Tcmd.A (Timetable Control Manage Drawbacks . Ai)
                  </strong>{' '}
                  is your intelligent personal AI assistant, designed to help you take control of your time, studies, goals, health, productivity and everyday life.
                </p>

                <p className="text-sm sm:text-base text-[var(--theme-text-muted)] leading-relaxed max-w-2xl">
                  Powered by{' '}
                  <strong className="font-semibold text-[var(--theme-text-primary)]">Sonal</strong>, your personal AI companion, Tcmd.A brings intelligent planning, personalized learning, task management, smart reminders and lifestyle management together in one place. Whether you want to organize your daily routine, complete pending tasks, prepare for exams, understand difficult subjects, improve your habits, manage your health or stay motivated, Tcmd.A helps you move forward with clarity and confidence.
                </p>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-6 py-3.5 text-sm sm:text-base font-semibold transition-colors whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
                >
                  <span>Create Free Account</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('meet-sonal')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-surface)] hover:bg-[var(--theme-surface-hover)] text-[var(--theme-text-primary)] border border-[var(--theme-border-strong)] px-6 py-3.5 text-sm sm:text-base font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mic className="w-4 h-4 shrink-0 text-[var(--theme-accent-text)]" />
                  <span>Meet Sonal</span>
                </button>
              </div>

              <div className="pt-4 border-t border-[var(--theme-border)] flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-5 gap-y-1.5 text-xs text-[var(--theme-text-muted)]">
                <span>Powered by Sonal AI</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span>Timetables, Master Teacher &amp; Health</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span>Private per-account workspace</span>
              </div>
            </div>

            {/* Hero Workspace Preview Card */}
            <div className="lg:col-span-5 flex">
              <div
                className="w-full rounded-2xl bg-[var(--theme-surface)] border border-[var(--theme-border)] p-6 sm:p-7 flex flex-col gap-5"
                style={{ boxShadow: 'var(--theme-shadow-elevated)' }}
              >
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--theme-border)]">
                  <div>
                    <p className="font-display font-semibold text-sm text-[var(--theme-text-primary)]">
                      Tcmd.A Workspace
                    </p>
                    <p className="text-xs text-[var(--theme-text-muted)] mt-0.5">
                      Daily rhythm guided by Sonal
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums font-semibold text-[var(--theme-accent-text)]">
                    09:15 AM
                  </span>
                </div>

                {/* Sonal live contextual guidance */}
                <div className="rounded-xl bg-[var(--theme-accent-soft)] border border-[var(--theme-accent-border)] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-display font-semibold text-[var(--theme-accent-text)]">
                      <TcmdStarIcon variant="adaptive" round className="w-5 h-5" />
                      <span>Sonal</span>
                    </span>
                    <span className="text-[var(--theme-text-muted)]">Personal AI Companion</span>
                  </div>
                  <p className="text-sm text-[var(--theme-text-primary)] leading-relaxed">
                    “Good morning! You have an important study session pending and a 45-minute window before your next break. Shall we start with Dynamic Programming?”
                  </p>
                </div>

                {/* Structured Daily Schedule Preview */}
                <div className="space-y-3">
                  <p className="text-xs font-medium text-[var(--theme-text-muted)]">
                    Today&apos;s intelligent timetable
                  </p>
                  <div className="divide-y divide-[var(--theme-border)] border-t border-b border-[var(--theme-border)]">
                    {[
                      {
                        time: '09:15',
                        title: 'Algorithms — Dynamic Programming',
                        meta: '45 min · AI Master Teacher',
                      },
                      {
                        time: '12:30',
                        title: 'Hydration, Lunch & Screen Break',
                        meta: '30 min · Smart Health & Nutrition',
                      },
                      {
                        time: '18:30',
                        title: 'Revision Sprint & Daily Reflection',
                        meta: '35 min · Focus & Progress Report',
                      },
                    ].map((slot) => (
                      <div key={slot.time} className="py-3 flex items-baseline justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--theme-text-primary)] truncate">
                            {slot.title}
                          </p>
                          <p className="text-xs text-[var(--theme-text-muted)] mt-0.5">{slot.meta}</p>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[var(--theme-text-secondary)] shrink-0">
                          {slot.time}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-auto flex items-center justify-between gap-4 text-xs text-[var(--theme-text-muted)] pt-2">
                  <span className="tabular-nums">7 integrated life &amp; study modules</span>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="font-semibold text-[var(--theme-accent-text)] hover:underline transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <span>Sign in</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* WHAT MAKES TCMD.A SPECIAL? — All 7 Pillars in an Asymmetric Bento Grid */}
        <section
          id="features"
          className="border-t border-[var(--theme-border)] py-20 sm:py-24"
        >
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 space-y-12">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs sm:text-sm font-semibold text-[var(--theme-accent-text)]">
                What makes Tcmd.A special?
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--theme-text-primary)]">
                Seven intelligent pillars in one ecosystem
              </h2>
              <p className="text-sm sm:text-base text-[var(--theme-text-secondary)] leading-relaxed">
                Every task, routine, study session, health habit, and progress insight works together in one calm, connected workspace.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {SPECIAL_FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article
                    key={feature.title}
                    className={`${feature.spanClass} rounded-2xl bg-[var(--theme-surface)] border border-[var(--theme-border)] hover:border-[var(--theme-border-strong)] p-6 sm:p-7 flex flex-col justify-between gap-6 transition-colors`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-mono text-xs tabular-nums font-semibold text-[var(--theme-accent-text)]">
                          {feature.index}
                        </span>
                        <Icon
                          className="w-5 h-5 text-[var(--theme-text-secondary)] shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="space-y-2">
                        <h3 className="font-display text-xl font-bold text-[var(--theme-text-primary)] tracking-tight">
                          {feature.title}
                        </h3>
                        <p className="text-sm text-[var(--theme-text-secondary)] leading-relaxed">
                          {feature.description}
                        </p>
                      </div>
                    </div>

                    <ul className="space-y-2 pt-4 border-t border-[var(--theme-border)]">
                      {feature.highlights.map((point) => (
                        <li
                          key={point}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--theme-text-muted)] leading-relaxed"
                        >
                          <Check
                            className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* MEET SONAL — Interactive Conversational Companion Showcase */}
        <section id="meet-sonal" className="border-t border-[var(--theme-border)] py-20 sm:py-24">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-xs sm:text-sm font-semibold text-[var(--theme-accent-text)]">
                  Powered by Sonal
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--theme-text-primary)]">
                  Meet Sonal, your personal AI companion
                </h2>
                <p className="text-sm sm:text-base text-[var(--theme-text-secondary)] leading-relaxed">
                  Inside Tcmd.A,{' '}
                  <strong className="text-[var(--theme-text-primary)] font-semibold">Sonal</strong>{' '}
                  helps you make better decisions, organize your day, manage responsibilities, stay focused, and learn complex subjects step by step.
                </p>

                <div className="pt-2 space-y-3 text-sm text-[var(--theme-text-secondary)]">
                  <p className="flex items-start gap-2.5">
                    <Check
                      className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>Conversational chat and natural real-time voice assistance</span>
                  </p>
                  <p className="flex items-start gap-2.5">
                    <Check
                      className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>Adaptive recovery when mornings or plans run behind schedule</span>
                  </p>
                  <p className="flex items-start gap-2.5">
                    <Check
                      className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>AI Master Teacher with practice exercises and personalized revision</span>
                  </p>
                </div>

                <div className="pt-3">
                  <button
                    type="button"
                    onClick={onGetStarted}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-5 py-3 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Start talking with Sonal</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Right Interactive Conversational Preview */}
              <div className="lg:col-span-7 rounded-2xl bg-[var(--theme-surface)] border border-[var(--theme-border)] p-6 sm:p-8 space-y-6">
                <div className="space-y-4 pb-5 border-b border-[var(--theme-border)]">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-display font-bold text-base text-[var(--theme-text-primary)]">
                      Sonal AI Preview
                    </p>
                    <p className="text-xs text-[var(--theme-text-muted)]">
                      {activeScenario.contextLabel}
                    </p>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Sonal conversation scenarios"
                    className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--theme-surface-subtle)] border border-[var(--theme-border)]"
                  >
                    {SONAL_SCENARIOS.map((scenario) => {
                      const selected = scenario.id === activeScenario.id;
                      return (
                        <button
                          key={scenario.id}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => setActiveScenarioId(scenario.id)}
                          className={`px-2.5 sm:px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap text-center cursor-pointer ${
                            selected
                              ? 'bg-[var(--theme-button-primary)] text-[var(--theme-button-text)] shadow-sm'
                              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                          }`}
                        >
                          {scenario.tabLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Conversation Thread */}
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[var(--theme-accent-soft)] border border-[var(--theme-accent-border)] px-4 py-3.5 space-y-1">
                      <p className="text-[11px] font-semibold text-[var(--theme-accent-text)]">You</p>
                      <p className="text-sm sm:text-base text-[var(--theme-text-primary)] leading-relaxed">
                        “{activeScenario.userMessage}”
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-start">
                    <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-[var(--theme-surface-secondary)] border border-[var(--theme-border)] px-5 py-4 space-y-2">
                      <span className="inline-flex items-center gap-2 text-xs font-display font-semibold text-[var(--theme-accent-text)]">
                        <TcmdStarIcon variant="adaptive" round className="w-5 h-5" />
                        <span>Sonal · AI Companion in Tcmd.A</span>
                      </span>
                      <p className="text-sm sm:text-base text-[var(--theme-text-primary)] leading-relaxed">
                        “{activeScenario.sonalReply}”
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-[var(--theme-border)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-xs text-[var(--theme-text-muted)]">{activeScenario.actionPreview}</p>
                  <button
                    type="button"
                    onClick={onGetStarted}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-accent-text)] hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Try this inside Tcmd.A</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CLOSING MANIFESTO — More than an app. A smarter way to manage life. */}
        <section id="why-tcmd" className="border-t border-[var(--theme-border)] py-20 sm:py-24">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8">
            <div
              className="rounded-3xl border p-8 sm:p-12 lg:p-14 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
              style={{
                background: 'var(--theme-hero-bg)',
                borderColor: 'var(--theme-hero-border)',
              }}
            >
              <div className="lg:col-span-8 space-y-4">
                <p className="text-xs sm:text-sm font-semibold text-[var(--theme-accent-text)]">
                  One intelligent ecosystem
                </p>
                <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-[var(--theme-text-primary)] tracking-tight leading-tight">
                  More than an app. A smarter way to manage life.
                </h2>
                <p className="text-sm sm:text-base text-[var(--theme-text-secondary)] leading-relaxed">
                  Tcmd.A is built around one simple idea:{' '}
                  <strong className="font-semibold text-[var(--theme-text-primary)]">
                    Your time, your goals and your growth deserve intelligent management.
                  </strong>{' '}
                  Instead of switching between multiple apps to manage different responsibilities, bring your daily life into one intelligent ecosystem.
                </p>
                <p className="text-sm sm:text-base text-[var(--theme-text-muted)] leading-relaxed">
                  Let Sonal help you plan smarter, learn better, build healthier habits and become more consistent every day.
                </p>
                <p className="pt-2 font-display text-base sm:text-lg font-bold text-[var(--theme-text-primary)] tracking-tight">
                  Tcmd.A – Take Control. Make Progress. Become Better.
                </p>
              </div>

              <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-6 py-3.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer shadow-sm"
                >
                  <span>Get Started with Tcmd.A</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center justify-center rounded-xl bg-[var(--theme-surface)] hover:bg-[var(--theme-surface-hover)] border border-[var(--theme-border-strong)] text-[var(--theme-text-primary)] px-6 py-3.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  Sign In to Your Account
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* QUIET FOOTER */}
      <footer className="border-t border-[var(--theme-border)] py-10">
        <div className="max-w-[1220px] mx-auto px-5 sm:px-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="space-y-1.5">
            <BrandMark variant="primary" size="sm" />
            <p className="text-xs text-[var(--theme-text-muted)]">
              Timetable Control Manage Drawbacks . Ai · Powered by Sonal
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[var(--theme-text-muted)]">
            <a href="#features" className="hover:text-[var(--theme-text-primary)] transition-colors">
              Features
            </a>
            <a href="#meet-sonal" className="hover:text-[var(--theme-text-primary)] transition-colors">
              Meet Sonal
            </a>
            <a href="#why-tcmd" className="hover:text-[var(--theme-text-primary)] transition-colors">
              Why Tcmd.A
            </a>
            <button
              type="button"
              onClick={onSignIn}
              className="hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer"
            >
              Create Account
            </button>
            <span>© {new Date().getFullYear()} Tcmd.A</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
