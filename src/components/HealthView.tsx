import React from 'react';
import {
  Bell,
  CheckCircle2,
  Droplets,
  HeartPulse,
  Info,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { MEAL_CATALOG } from '../data/seedData';

const MEAL_SLOTS: Array<'Breakfast' | 'Lunch' | 'Evening Snack' | 'Dinner'> = [
  'Breakfast',
  'Lunch',
  'Evening Snack',
  'Dinner',
];

const ALLERGY_OPTIONS = ['dairy', 'peanuts', 'eggs', 'gluten', 'soy'];

export const HealthView: React.FC = () => {
  const {
    state,
    logWaterGlass,
    toggleWellnessChecklist,
    updateHealthReminder,
    setDietaryPreference,
    toggleAllergy,
    swapMeal,
    openSonalDrawer,
    showToast,
  } = useSonal();

  const waterPct = Math.min(
    100,
    Math.round((state.health.waterGlassesToday / Math.max(1, state.health.waterTargetGlasses)) * 100)
  );

  const getFilteredMealsForSlot = (slot: (typeof MEAL_SLOTS)[number]) => {
    const pref = state.health.dietaryPreference;
    const allergies = state.health.allergies;
    return MEAL_CATALOG.filter((m) => {
      if (m.slot !== slot) return false;
      if (pref === 'vegan' && m.dietType !== 'vegan') return false;
      if (pref === 'veg' && m.dietType === 'non-veg') return false;
      if (m.allergens.some((a) => allergies.includes(a))) return false;
      return true;
    });
  };

  const handleCycleMeal = (slot: (typeof MEAL_SLOTS)[number]) => {
    const candidates = getFilteredMealsForSlot(slot);
    if (candidates.length === 0) {
      showToast('No alternative matches current diet & allergy filters.');
      return;
    }
    const currentId = state.health.activeMealIds[slot];
    const currentIndex = candidates.findIndex((c) => c.id === currentId);
    const nextMeal = candidates[(currentIndex + 1) % candidates.length];
    swapMeal(slot, nextMeal.id);
    showToast(`Updated ${slot} to ${nextMeal.name}.`);
  };

  return (
    <div className="space-y-6">
      {/* Top Wellness Grid: Hydration + Daily Wellness Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
              <Droplets className="w-5 h-5" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Daily Hydration Tracker
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Consistent hydration reduces afternoon brain fog during long coding and exam sessions.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                {state.health.waterGlassesToday}
                <span className="text-base font-medium text-slate-400">
                  {' '}
                  / {state.health.waterTargetGlasses} glasses
                </span>
              </span>
              <span className="font-mono text-sm tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                {waterPct}%
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                style={{ width: `${waterPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => logWaterGlass(-1)}
              aria-label="Remove one water glass"
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-sm font-medium"
            >
              <Minus className="w-4 h-4" />
              <span>-1</span>
            </button>
            <button
              type="button"
              onClick={() => {
                logWaterGlass(1);
                showToast('Hydration logged (+250 ml).');
              }}
              className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white inline-flex items-center justify-center gap-2 text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>Log Water Glass (250 ml)</span>
            </button>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HeartPulse className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Daily Wellness Checklist
              </h2>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {state.health.checklist.filter((c) => c.done).length}/{state.health.checklist.length} done
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.health.checklist.map((item) => (
              <label
                key={item.id}
                className="py-3 flex items-center gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2"
              >
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() => toggleWellnessChecklist(item.id)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-600"
                />
                <span
                  className={`text-sm ${
                    item.done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {item.label}
                </span>
                {item.done && <CheckCircle2 className="w-4 h-4 text-emerald-600 ml-auto shrink-0" />}
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* Daily Nutrition — Affordable Indian Student Foods */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Utensils className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Daily Nutrition
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Affordable, practical Indian student meals balanced for steady energy and quick preparation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(['veg', 'non-veg', 'vegan'] as const).map((pref) => (
                <button
                  key={pref}
                  type="button"
                  onClick={() => setDietaryPreference(pref)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    state.health.dietaryPreference === pref
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {pref === 'veg' ? 'Vegetarian' : pref === 'non-veg' ? 'Non-Veg' : 'Vegan'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Allergies Filter Row */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-500 dark:text-slate-400">Exclude allergies:</span>
          {ALLERGY_OPTIONS.map((alg) => {
            const active = state.health.allergies.includes(alg);
            return (
              <button
                key={alg}
                type="button"
                onClick={() => toggleAllergy(alg)}
                className={`px-2.5 py-1 rounded-lg border capitalize transition-colors ${
                  active
                    ? 'border-red-600 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 font-medium'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {active ? `No ${alg}` : alg}
              </button>
            );
          })}
        </div>

        {/* 4 Meal Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MEAL_SLOTS.map((slot) => {
            const candidates = getFilteredMealsForSlot(slot);
            const selected =
              candidates.find((c) => c.id === state.health.activeMealIds[slot]) || candidates[0];

            return (
              <article
                key={slot}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                {selected ? (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-blue-700 dark:text-blue-400">{slot}</span>
                        <span className="font-mono tabular-nums">
                          {selected.prepMinutes} min · ~₹{selected.approxCostInr} · {selected.proteinGrams}g protein
                        </span>
                      </div>
                      <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                        {selected.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {selected.benefit}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {selected.highlights.join(' · ')} ·{' '}
                        <span className="font-mono tabular-nums">{selected.calories} kcal</span>
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleCycleMeal(slot)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Replace Meal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openSonalDrawer(
                            `Explain why "${selected.name}" is good for my ${slot.toLowerCase()} and suggest a 5-minute budget variation.`
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ask Sonal</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No {slot.toLowerCase()} matches all excluded allergies. Relax a filter or ask Sonal for a custom meal idea.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Health Reminders Configuration */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-slate-700 dark:text-slate-300" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Smart Wellness Reminders
          </h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Reminders avoid interrupting active deep study blocks when “Respect Focus Blocks” is enabled.
        </p>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {state.health.reminders.map((rem) => (
            <div
              key={rem.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rem.enabled}
                  onChange={(e) => updateHealthReminder(rem.id, { enabled: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                <span className="text-sm font-medium text-slate-900 dark:text-white">{rem.label}</span>
              </label>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                <label className="inline-flex items-center gap-1.5">
                  <span>Every</span>
                  <input
                    type="number"
                    min={15}
                    max={1440}
                    value={rem.intervalMinutes}
                    onChange={(e) =>
                      updateHealthReminder(rem.id, {
                        intervalMinutes: Math.max(15, Number(e.target.value) || 60),
                      })
                    }
                    className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                  <span>min</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rem.respectFocusBlocks}
                    onChange={(e) => updateHealthReminder(rem.id, { respectFocusBlocks: e.target.checked })}
                  />
                  <span>Respect Focus</span>
                </label>
              </div>
            </div>
          ))}
        </div>

        <p className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Wellness reminders and nutrition plans are general student lifestyle guidance and do not replace professional medical or dietary advice.
          </span>
        </p>
      </section>
    </div>
  );
};
