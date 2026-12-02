import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  HelpCircle,
  Loader2,
  Plus,
  Sparkles,
  Video,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { apiFetch } from '../lib/apiClient';
import { Chapter, LearningPath, PracticeQuestion, Subject } from '../types/sonal';

type ChapterTab = 'notes' | 'teacher' | 'practice' | 'videos' | 'checklist';

const DEFAULT_CHECKLIST = [
  'Understand the introduction',
  'Complete theoretical concepts',
  'Study mathematical derivations',
  'Complete practical examples',
  'Solve practice questions',
  'Complete the chapter assessment',
  'Watch the recommended lecture',
  'Revise the chapter',
];

export const LearningView: React.FC = () => {
  const { state, addLearningPath, updateLearningPath, showToast } = useSonal();

  const [selectedPathId, setSelectedPathId] = useState<string>(state.learningPaths[0]?.id || '');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    state.learningPaths[0]?.subjects[0]?.id || ''
  );
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    state.learningPaths[0]?.subjects[0]?.chapters[0]?.id || ''
  );
  const [chapterTab, setChapterTab] = useState<ChapterTab>('notes');

  // Create roadmap state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newGoal, setNewGoal] = useState('');
  const [newHours, setNewHours] = useState('2.5');
  const [newPace, setNewPace] = useState<'Relaxed' | 'Balanced' | 'Intensive'>('Balanced');
  const [creatingRoadmap, setCreatingRoadmap] = useState(false);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);

  // AI Teacher state
  const [teacherOutput, setTeacherOutput] = useState<string>('');
  const [teacherLoading, setTeacherLoading] = useState(false);
  const [studentQuestion, setStudentQuestion] = useState('');

  // Chapter generation / Video search state
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const [searchingVideos, setSearchingVideos] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Practice Centre state (never reveals correct answer until student submits!)
  const [answersDraft, setAnswersDraft] = useState<Record<string, string>>({});
  const [shownHints, setShownHints] = useState<Record<string, boolean>>({});
  const [evaluatingQId, setEvaluatingQId] = useState<string | null>(null);

  const activePath: LearningPath | undefined = useMemo(
    () => state.learningPaths.find((p) => p.id === selectedPathId) || state.learningPaths[0],
    [selectedPathId, state.learningPaths]
  );

  const activeSubject: Subject | undefined = useMemo(
    () => activePath?.subjects.find((s) => s.id === selectedSubjectId) || activePath?.subjects[0],
    [activePath, selectedSubjectId]
  );

  const activeChapter: Chapter | undefined = useMemo(
    () => activeSubject?.chapters.find((c) => c.id === selectedChapterId) || activeSubject?.chapters[0],
    [activeSubject, selectedChapterId]
  );

  const handleSelectPath = (path: LearningPath) => {
    setSelectedPathId(path.id);
    const firstSub = path.subjects[0];
    setSelectedSubjectId(firstSub?.id || '');
    setSelectedChapterId(firstSub?.chapters[0]?.id || '');
    setTeacherOutput('');
  };

  const handleSelectSubject = (sub: Subject) => {
    setSelectedSubjectId(sub.id);
    setSelectedChapterId(sub.chapters[0]?.id || '');
    setTeacherOutput('');
  };

  const handleCreateRoadmap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoal.trim()) {
      setRoadmapError('Please enter a career goal, course, or subject name.');
      return;
    }
    setRoadmapError(null);
    setCreatingRoadmap(true);
    try {
      const res = await apiFetch('/api/ai/roadmap', {
        method: 'POST',
        body: JSON.stringify({
          goal: newGoal.trim(),
          dailyStudyHours: Number.parseFloat(newHours) || 2.5,
          pace: newPace,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to build roadmap.');

      const pathId = `lp-${Date.now()}`;
      const subjects: Subject[] = (data.subjects || []).map(
        (
          s: {
            name: string;
            level?: string;
            whyNecessary?: string;
            prerequisites?: string[];
            estimatedHours?: number;
            chapters?: Array<{ title: string; topics?: string[] }>;
          },
          sIdx: number
        ) => ({
          id: `sub-${Date.now()}-${sIdx}`,
          name: s.name,
          level: (['Beginner', 'Intermediate', 'Advanced', 'Expert'].includes(s.level || '')
            ? s.level
            : ['Beginner', 'Intermediate', 'Advanced', 'Expert'][Math.min(3, sIdx)]) as Subject['level'],
          whyNecessary: s.whyNecessary || 'Essential foundation for mastering this field.',
          prerequisites: s.prerequisites || [],
          estimatedHours: Number(s.estimatedHours) || 15,
          chapters: (s.chapters || []).map((c, cIdx) => ({
            id: `ch-${Date.now()}-${sIdx}-${cIdx}`,
            title: c.title,
            topics: c.topics || [],
            notes: {
              introduction: `Click "Generate Full Chapter Notes" to create comprehensive notes, formulas, code examples, and practice problems for ${c.title}.`,
              detailedExplanation: '',
              definitions: [],
              formulas: [],
              realWorldExamples: [],
              practicalApplications: [],
              commonMistakes: [],
              interviewQuestions: [],
              chapterSummary: '',
              revisionNotes: [],
            },
            practiceQuestions: [],
            videos: [],
            checklist: DEFAULT_CHECKLIST.map((label, i) => ({ id: `ck-${sIdx}-${cIdx}-${i}`, label, done: false })),
          })),
        })
      );

      const newPath: LearningPath = {
        id: pathId,
        goal: data.goal || newGoal.trim(),
        summary: data.summary || `Structured roadmap for ${newGoal.trim()}.`,
        dailyStudyHours: Number.parseFloat(newHours) || 2.5,
        pace: newPace,
        languages: data.languages || [],
        tools: data.tools || [],
        projects: data.projects || [],
        milestones: data.milestones || [],
        subjects,
        createdAt: new Date().toISOString(),
      };

      addLearningPath(newPath);
      handleSelectPath(newPath);
      setShowCreateForm(false);
      setNewGoal('');
      showToast(`Generated ${newPath.goal} career roadmap!`);
    } catch (err) {
      setRoadmapError(err instanceof Error ? err.message : 'Roadmap generation failed.');
    } finally {
      setCreatingRoadmap(false);
    }
  };

  const handleGenerateChapterNotes = async () => {
    if (!activePath || !activeSubject || !activeChapter) return;
    setGeneratingNotes(true);
    setAiError(null);
    try {
      const res = await apiFetch('/api/ai/chapter-notes', {
        method: 'POST',
        body: JSON.stringify({
          goal: activePath.goal,
          subjectName: activeSubject.name,
          chapterTitle: activeChapter.title,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate chapter notes.');

      const formattedQuestions: PracticeQuestion[] = (data.practiceQuestions || []).map(
        (q: Partial<PracticeQuestion>, idx: number) => ({
          id: `pq-ai-${Date.now()}-${idx}`,
          type: (['mcq', 'numerical', 'coding', 'conceptual'].includes(q.type || '') ? q.type : 'conceptual') as PracticeQuestion['type'],
          prompt: q.prompt || '',
          options: q.options && q.options.length > 0 ? q.options : undefined,
          correctAnswer: q.correctAnswer || '',
          hint: q.hint || 'Break the concept down into first principles.',
          explanation: q.explanation || '',
          difficulty: (['Beginner', 'Intermediate', 'Advanced'].includes(q.difficulty || '')
            ? q.difficulty
            : 'Intermediate') as PracticeQuestion['difficulty'],
        })
      );

      updateLearningPath(activePath.id, (p) => ({
        ...p,
        subjects: p.subjects.map((sub) =>
          sub.id !== activeSubject.id
            ? sub
            : {
                ...sub,
                chapters: sub.chapters.map((ch) =>
                  ch.id !== activeChapter.id
                    ? ch
                    : {
                        ...ch,
                        notes: data.notes,
                        practiceQuestions: formattedQuestions.length > 0 ? formattedQuestions : ch.practiceQuestions,
                      }
                ),
              }
        ),
      }));
      showToast(`Generated detailed study notes for "${activeChapter.title}".`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to generate chapter notes.');
    } finally {
      setGeneratingNotes(false);
    }
  };

  const handleAddBlankChapter = () => {
    if (!activePath || !activeSubject) return;
    const chId = `ch-${Date.now()}`;
    const newChapter: Chapter = {
      id: chId,
      title: `${activeSubject.name} — Core Foundations`,
      topics: ['Core intuition', 'Formal definitions', 'Applied exercises'],
      notes: {
        introduction: 'Click "Generate Full Chapter Notes" to populate detailed theory, formulas, examples, and interview questions.',
        detailedExplanation: '',
        definitions: [],
        formulas: [],
        realWorldExamples: [],
        practicalApplications: [],
        commonMistakes: [],
        interviewQuestions: [],
        chapterSummary: '',
        revisionNotes: [],
      },
      practiceQuestions: [],
      videos: [],
      checklist: DEFAULT_CHECKLIST.map((label, i) => ({ id: `ck-${chId}-${i}`, label, done: false })),
    };

    updateLearningPath(activePath.id, (p) => ({
      ...p,
      subjects: p.subjects.map((sub) =>
        sub.id === activeSubject.id ? { ...sub, chapters: [...sub.chapters, newChapter] } : sub
      ),
    }));
    setSelectedChapterId(chId);
  };

  const handleTeach = async (mode: 'story' | 'simplify' | 'alternative' | 'ask') => {
    if (!activeSubject || !activeChapter) return;
    if (mode === 'ask' && !studentQuestion.trim()) return;
    setTeacherLoading(true);
    setAiError(null);
    try {
      const res = await apiFetch('/api/ai/teach', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          subjectName: activeSubject.name,
          chapterTitle: activeChapter.title,
          studentPrompt: mode === 'ask' ? studentQuestion.trim() : undefined,
          provider: state.settings.aiProvider,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI Teacher could not respond.');
      setTeacherOutput(data.text || '');
      if (mode === 'ask') setStudentQuestion('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI Teacher request failed.');
    } finally {
      setTeacherLoading(false);
    }
  };

  const handleEvaluateAnswer = async (question: PracticeQuestion) => {
    if (!activePath || !activeSubject || !activeChapter) return;
    const attempt = (answersDraft[question.id] || '').trim();
    if (!attempt) return;

    setEvaluatingQId(question.id);
    const normalizedAttempt = attempt.toLowerCase();
    const normalizedCorrect = question.correctAnswer.trim().toLowerCase();

    let isCorrect = normalizedAttempt === normalizedCorrect;
    let feedback = isCorrect
      ? `Correct! ${question.explanation}`
      : `Not quite yet. Expected: "${question.correctAnswer}". Why: ${question.explanation}`;

    // For open-ended conceptual/coding questions, also request AI evaluation feedback
    if (question.type === 'conceptual' || question.type === 'coding') {
      try {
        const res = await apiFetch('/api/ai/teach', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'evaluate',
            subjectName: activeSubject.name,
            chapterTitle: activeChapter.title,
            questionPrompt: question.prompt,
            studentAnswer: attempt,
            provider: state.settings.aiProvider,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.text) {
            feedback = data.text;
            isCorrect = /correct|spot on|great|well done|accurate/i.test(data.text) && !/incorrect|not quite/i.test(data.text);
          }
        }
      } catch {
        // Keep deterministic rubric feedback
      }
    }

    updateLearningPath(activePath.id, (p) => ({
      ...p,
      subjects: p.subjects.map((sub) =>
        sub.id !== activeSubject.id
          ? sub
          : {
              ...sub,
              chapters: sub.chapters.map((ch) =>
                ch.id !== activeChapter.id
                  ? ch
                  : {
                      ...ch,
                      practiceQuestions: ch.practiceQuestions.map((q) =>
                        q.id === question.id ? { ...q, userAttempt: attempt, isCorrect, feedback } : q
                      ),
                    }
              ),
            }
      ),
    }));
    setEvaluatingQId(null);
  };

  const handleFindVerifiedLectures = async () => {
    if (!activePath || !activeSubject || !activeChapter) return;
    setSearchingVideos(true);
    setAiError(null);
    try {
      const res = await apiFetch('/api/ai/recommend-videos', {
        method: 'POST',
        body: JSON.stringify({
          subjectName: activeSubject.name,
          chapterTitle: activeChapter.title,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not search verified lectures.');
      if (data.videos && data.videos.length > 0) {
        updateLearningPath(activePath.id, (p) => ({
          ...p,
          subjects: p.subjects.map((sub) =>
            sub.id !== activeSubject.id
              ? sub
              : {
                  ...sub,
                  chapters: sub.chapters.map((ch) =>
                    ch.id !== activeChapter.id
                      ? ch
                      : { ...ch, videos: [...ch.videos, ...data.videos].slice(0, 6) }
                  ),
                }
          ),
        }));
        showToast(`Added ${data.videos.length} verified grounded lecture link(s).`);
      } else {
        showToast('No direct video URLs returned; try refining the chapter title.');
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Lecture search failed.');
    } finally {
      setSearchingVideos(false);
    }
  };

  const toggleChecklist = (itemId: string) => {
    if (!activePath || !activeSubject || !activeChapter) return;
    updateLearningPath(activePath.id, (p) => ({
      ...p,
      subjects: p.subjects.map((sub) =>
        sub.id !== activeSubject.id
          ? sub
          : {
              ...sub,
              chapters: sub.chapters.map((ch) =>
                ch.id !== activeChapter.id
                  ? ch
                  : {
                      ...ch,
                      checklist: ch.checklist.map((ck) =>
                        ck.id === itemId ? { ...ck, done: !ck.done } : ck
                      ),
                    }
              ),
            }
      ),
    }));
  };

  const toggleBookmark = () => {
    if (!activePath || !activeSubject || !activeChapter) return;
    updateLearningPath(activePath.id, (p) => ({
      ...p,
      subjects: p.subjects.map((sub) =>
        sub.id !== activeSubject.id
          ? sub
          : {
              ...sub,
              chapters: sub.chapters.map((ch) =>
                ch.id !== activeChapter.id ? ch : { ...ch, bookmarked: !ch.bookmarked }
              ),
            }
      ),
    }));
  };

  const chapterCompletionPct = activeChapter
    ? Math.round(
        (activeChapter.checklist.filter((c) => c.done).length / Math.max(1, activeChapter.checklist.length)) * 100
      )
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Learning Path Selector & New Roadmap CTA */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              My Learning Path & AI Teaching Centre
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Master any field from Beginner to Expert with structured chapter notes, story-based AI teaching, and verified lectures.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create Learning Path</span>
          </button>
        </div>

        {/* Learning Path Switcher */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {state.learningPaths.map((lp) => (
            <button
              key={lp.id}
              type="button"
              onClick={() => handleSelectPath(lp)}
              className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap shrink-0 ${
                activePath?.id === lp.id
                  ? 'bg-[var(--theme-button-primary)] text-[var(--theme-button-text)] border-[var(--theme-button-primary)]'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {lp.goal}
            </button>
          ))}
        </div>

        {/* Create New Career Roadmap Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateRoadmap}
            className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <div className="md:col-span-2 space-y-1">
              <label htmlFor="roadmap-goal" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Career Goal, Subject, or Skill
              </label>
              <input
                id="roadmap-goal"
                type="text"
                value={newGoal}
                onChange={(e) => setNewGoal(e.target.value)}
                placeholder="e.g., Machine Learning, GATE CS, Cybersecurity, Full-Stack Web"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="roadmap-hours" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Daily Hours & Pace
              </label>
              <div className="flex gap-2">
                <input
                  id="roadmap-hours"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="12"
                  value={newHours}
                  onChange={(e) => setNewHours(e.target.value)}
                  className="w-20 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                />
                <select
                  aria-label="Learning pace"
                  value={newPace}
                  onChange={(e) => setNewPace(e.target.value as typeof newPace)}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="Relaxed">Relaxed</option>
                  <option value="Balanced">Balanced</option>
                  <option value="Intensive">Intensive</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={creatingRoadmap}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold"
            >
              {creatingRoadmap ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{creatingRoadmap ? 'Building...' : 'Generate Roadmap'}</span>
            </button>
            {roadmapError && (
              <p role="alert" className="md:col-span-4 text-xs text-red-600 dark:text-red-400">
                {roadmapError}
              </p>
            )}
          </form>
        )}
      </section>

      {activePath && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 4 Cols: Career Roadmap Curriculum Tree */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  {activePath.goal} Roadmap
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{activePath.summary}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activePath.pace} pace · <span className="font-mono tabular-nums">{activePath.dailyStudyHours}h/day</span>
                {activePath.languages.length > 0 ? ` · ${activePath.languages.join(', ')}` : ''}
              </p>
              {activePath.tools.length > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <strong className="text-slate-700 dark:text-slate-300">Tools:</strong> {activePath.tools.join(' · ')}
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {activePath.subjects.map((sub, idx) => {
                const isSelected = activeSubject?.id === sub.id;
                const totalCk = sub.chapters.reduce((a, c) => a + c.checklist.length, 0);
                const doneCk = sub.chapters.reduce((a, c) => a + c.checklist.filter((i) => i.done).length, 0);
                const pct = totalCk > 0 ? Math.round((doneCk / totalCk) * 100) : 0;

                return (
                  <div key={sub.id} className="p-4 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleSelectSubject(sub)}
                      className="w-full text-left space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-blue-700 dark:text-blue-400">
                          0{idx + 1}. {sub.level}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {sub.estimatedHours}h · {pct}%
                        </span>
                      </div>
                      <p
                        className={`text-sm font-bold ${
                          isSelected ? 'text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {sub.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {sub.whyNecessary}
                      </p>
                    </button>

                    {isSelected && (
                      <div className="pt-2 space-y-1.5">
                        {sub.chapters.length === 0 ? (
                          <button
                            type="button"
                            onClick={handleAddBlankChapter}
                            className="w-full text-left px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                          >
                            + Initialize First Chapter for {sub.name}
                          </button>
                        ) : (
                          sub.chapters.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => {
                                setSelectedChapterId(ch.id);
                                setTeacherOutput('');
                              }}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
                                activeChapter?.id === ch.id
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="truncate">{ch.title}</span>
                              {ch.bookmarked && <Bookmark className="w-3.5 h-3.5 shrink-0 fill-current" />}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {activePath.projects.length > 0 && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                  Capstone Projects
                </h4>
                <div className="space-y-2.5">
                  {activePath.projects.map((pr, i) => (
                    <div key={i} className="space-y-0.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {pr.title} · <span className="text-slate-500 font-normal">{pr.level}</span>
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{pr.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Right 8 Cols: Chapter Study Workspace */}
          <section className="lg:col-span-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            {activeChapter && activeSubject ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {activeSubject.name} · {activeSubject.level} · Checklist{' '}
                      <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                        {chapterCompletionPct}%
                      </span>
                    </p>
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      {activeChapter.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleGenerateChapterNotes}
                      disabled={generatingNotes}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] disabled:opacity-60 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      {generatingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{generatingNotes ? 'Generating...' : 'Generate AI Notes'}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={activeChapter.bookmarked ? 'Remove chapter bookmark' : 'Bookmark chapter'}
                      onClick={toggleBookmark}
                      className={`p-2 rounded-xl border transition-colors ${
                        activeChapter.bookmarked
                          ? 'border-blue-600 text-blue-600 bg-blue-50 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      <Bookmark className={`w-4 h-4 ${activeChapter.bookmarked ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Chapter Workspace Tabs */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit max-w-full overflow-x-auto">
                  {(
                    [
                      ['notes', 'Chapter Notes'],
                      ['teacher', 'AI Teacher'],
                      ['practice', `Practice (${activeChapter.practiceQuestions.length})`],
                      ['videos', `Lectures (${activeChapter.videos.length})`],
                      ['checklist', `Checklist (${chapterCompletionPct}%)`],
                    ] as Array<[ChapterTab, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setChapterTab(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        chapterTab === id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {aiError && (
                  <div role="alert" className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-300">
                    {aiError}
                  </div>
                )}

                {/* TAB: CHAPTER NOTES */}
                {chapterTab === 'notes' && (
                  <div className="space-y-6 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    <div>
                      <h4 className="font-display font-bold text-base text-slate-900 dark:text-white mb-1.5">
                        Introduction
                      </h4>
                      <p>{activeChapter.notes.introduction}</p>
                    </div>

                    {activeChapter.notes.detailedExplanation && (
                      <div>
                        <h4 className="font-display font-bold text-base text-slate-900 dark:text-white mb-1.5">
                          Deep Conceptual Explanation
                        </h4>
                        <p>{activeChapter.notes.detailedExplanation}</p>
                      </div>
                    )}

                    {activeChapter.notes.definitions.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                          Key Definitions
                        </h4>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                          {activeChapter.notes.definitions.map((d, i) => (
                            <div key={i} className="p-3.5">
                              <p className="font-semibold text-slate-900 dark:text-white">{d.term}</p>
                              <p className="text-slate-600 dark:text-slate-300 mt-0.5">{d.meaning}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeChapter.notes.formulas.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                          Formulas & Mathematical Foundations
                        </h4>
                        <div className="grid grid-cols-1 gap-3">
                          {activeChapter.notes.formulas.map((f, i) => (
                            <div
                              key={i}
                              className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1"
                            >
                              <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">{f.name}</p>
                              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                                {f.expression}
                              </p>
                              <p className="text-xs text-slate-600 dark:text-slate-400">{f.explanation}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeChapter.notes.codeExample && (
                      <div className="space-y-2">
                        <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                          Code Example — {activeChapter.notes.codeExample.title}
                        </h4>
                        <pre className="rounded-xl bg-slate-950 text-slate-100 p-4 overflow-x-auto text-xs font-mono leading-relaxed">
                          <code>{activeChapter.notes.codeExample.code}</code>
                        </pre>
                      </div>
                    )}

                    {activeChapter.notes.realWorldExamples.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                            Real-World Examples
                          </h4>
                          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                            {activeChapter.notes.realWorldExamples.map((ex, i) => (
                              <li key={i}>· {ex}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-1.5">
                          <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                            Common Mistakes to Avoid
                          </h4>
                          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                            {activeChapter.notes.commonMistakes.map((m, i) => (
                              <li key={i}>· {m}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                    {activeChapter.notes.interviewQuestions.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                          Interview & Exam Questions
                        </h4>
                        <div className="space-y-2.5">
                          {activeChapter.notes.interviewQuestions.map((iq, i) => (
                            <details
                              key={i}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5"
                            >
                              <summary className="font-medium text-slate-900 dark:text-white cursor-pointer">
                                {iq.question}
                              </summary>
                              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{iq.guidance}</p>
                            </details>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeChapter.notes.revisionNotes.length > 0 && (
                      <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900 p-4 space-y-1.5">
                        <h4 className="font-display font-bold text-sm text-blue-900 dark:text-blue-200">
                          Quick Revision Sheet
                        </h4>
                        <ul className="space-y-1 text-xs text-blue-950 dark:text-blue-100">
                          {activeChapter.notes.revisionNotes.map((r, i) => (
                            <li key={i}>· {r}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: AI TEACHER */}
                {chapterTab === 'teacher' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={teacherLoading}
                        onClick={() => void handleTeach('story')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2 text-xs font-semibold"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Start Story-Based Teaching</span>
                      </button>
                      <button
                        type="button"
                        disabled={teacherLoading}
                        onClick={() => void handleTeach('simplify')}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Simplify Concept
                      </button>
                      <button
                        type="button"
                        disabled={teacherLoading}
                        onClick={() => void handleTeach('alternative')}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Alternative Explanation
                      </button>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleTeach('ask');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={studentQuestion}
                        onChange={(e) => setStudentQuestion(e.target.value)}
                        placeholder={`Ask Sonal a doubt about ${activeChapter.title}...`}
                        className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={teacherLoading || !studentQuestion.trim()}
                        className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
                      >
                        Ask Teacher
                      </button>
                    </form>

                    {teacherLoading ? (
                      <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sonal AI Teacher is crafting your lesson...</span>
                      </div>
                    ) : teacherOutput ? (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {teacherOutput}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                        Click “Start Story-Based Teaching” to learn <strong>{activeChapter.title}</strong> with everyday analogies, progressive depth, and an interactive follow-up question.
                      </p>
                    )}
                  </div>
                )}

                {/* TAB: PRACTICE CENTRE (Answer NEVER revealed before attempt) */}
                {chapterTab === 'practice' && (
                  <div className="space-y-4">
                    {activeChapter.practiceQuestions.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                        No practice questions yet. Click “Generate AI Notes” above to create MCQs, numericals, and conceptual problems.
                      </p>
                    ) : (
                      activeChapter.practiceQuestions.map((q, idx) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                            <span>
                              Question {idx + 1} · {q.type.toUpperCase()} · {q.difficulty}
                            </span>
                            {q.userAttempt && (
                              <span
                                className={
                                  q.isCorrect
                                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                    : 'text-amber-700 dark:text-amber-400 font-semibold'
                                }
                              >
                                {q.isCorrect ? 'Evaluated: Correct' : 'Evaluated: Review Needed'}
                              </span>
                            )}
                          </div>

                          <p className="text-sm font-medium text-slate-900 dark:text-white">{q.prompt}</p>

                          {q.options && q.options.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {q.options.map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => setAnswersDraft({ ...answersDraft, [q.id]: opt })}
                                  className={`text-left px-3.5 py-2.5 rounded-xl border text-sm transition-colors ${
                                    (answersDraft[q.id] ?? q.userAttempt) === opt
                                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-medium'
                                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <textarea
                              rows={2}
                              aria-label={`Your answer for question ${idx + 1}`}
                              value={answersDraft[q.id] ?? q.userAttempt ?? ''}
                              onChange={(e) => setAnswersDraft({ ...answersDraft, [q.id]: e.target.value })}
                              placeholder="Write your answer before checking..."
                              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                            />
                          )}

                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              disabled={evaluatingQId === q.id || !(answersDraft[q.id] || '').trim()}
                              onClick={() => void handleEvaluateAnswer(q)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-semibold"
                            >
                              {evaluatingQId === q.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              <span>Submit & Evaluate Answer</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setShownHints({ ...shownHints, [q.id]: !shownHints[q.id] })}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            >
                              <HelpCircle className="w-3.5 h-3.5" />
                              <span>{shownHints[q.id] ? 'Hide Hint' : 'Show Hint'}</span>
                            </button>
                          </div>

                          {shownHints[q.id] && (
                            <p className="text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 rounded-lg px-3 py-2">
                              Hint: {q.hint}
                            </p>
                          )}

                          {q.feedback && (
                            <div
                              className={`rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                                q.isCorrect
                                  ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                                  : 'bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                              }`}
                            >
                              {q.feedback}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* TAB: VERIFIED VIDEO LECTURES */}
                {chapterTab === 'videos' && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Only verified links from curated libraries or live Google Search grounding — never fabricated URLs.
                      </p>
                      <button
                        type="button"
                        disabled={searchingVideos}
                        onClick={() => void handleFindVerifiedLectures()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {searchingVideos ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
                        <span>Find Verified Lectures</span>
                      </button>
                    </div>

                    {activeChapter.videos.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                        Click “Find Verified Lectures” to search real educational videos for this chapter.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                        {activeChapter.videos.map((v, i) => (
                          <div key={i} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-1">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">{v.title}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {v.channel} · {v.platform} · {v.duration}
                              </p>
                              <p className="text-xs text-slate-600 dark:text-slate-300">{v.reason}</p>
                            </div>
                            <a
                              href={v.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap self-start sm:self-center"
                            >
                              <span>Watch Lecture</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: INTERACTIVE LEARNING CHECKLIST */}
                {chapterTab === 'checklist' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Track mastery milestones for this chapter</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {chapterCompletionPct}% complete
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${chapterCompletionPct}%` }}
                      />
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                      {activeChapter.checklist.map((item) => (
                        <label
                          key={item.id}
                          className="p-3.5 flex items-center gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        >
                          <input
                            type="checkbox"
                            checked={item.done}
                            onChange={() => toggleChecklist(item.id)}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-600"
                          />
                          <span
                            className={`text-sm ${
                              item.done
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {item.label}
                          </span>
                          {item.done && <CheckCircle2 className="w-4 h-4 text-emerald-600 ml-auto shrink-0" />}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Select a subject on the left or initialize a chapter to start studying.
                </p>
                {activeSubject && (
                  <button
                    type="button"
                    onClick={handleAddBlankChapter}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] text-white px-4 py-2 text-sm font-semibold"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Start Chapter in {activeSubject.name}</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
