/** What a plan is for: one of four, and for an event the day it's on. */
import { useState } from 'react';
import { localDate, shortDate } from '../../dates';
import { GOALS, type GoalId } from '../../game/coach';
import { Choices } from '../../look/Choices';
import { Fit } from '../../look/Fit';
import { daysWords } from './planWords';
import './plan.css';

const GOAL_IDS = Object.keys(GOALS) as GoalId[];

export const Goals = ({ goal, onPick }: { goal: GoalId | null; onPick(goal: GoalId): void }) => (
  <Choices className="plan-goals" label="What you train for" value={goal} options={GOAL_IDS.map((g) => ({ value: g, label: <Fit>{GOALS[g].name}</Fit> }))} onPick={onPick} />
);

/** The day of the event. The date's own field lies unseen over its words: every device has its own way to pick one. */
export function EventDay({ date, days, onPick }: { date?: string; /** how long until then */ days: number | null; onPick(date: string): void }) {
  const [early, setEarly] = useState(false);
  const [y, m, d] = (date ?? '').split('-').map(Number);
  const say = early ? 'Pick a day after today' : days == null ? 'and the plan leads up to it' : days < 0 ? "It's over: pick the next" : daysWords(days);
  return (
    <label className="plan-event black">
      <b>{date ? shortDate(new Date(y, m - 1, d, 12).getTime()) : 'Pick the day'}</b>
      <span role="status">{say}</span>
      <input
        type="date"
        aria-label="The day of your event"
        value={date ?? ''}
        min={localDate()}
        onClick={(e) => e.currentTarget.showPicker?.()}
        onChange={(e) => {
          const picked = e.target.value;
          setEarly(!!picked && picked <= localDate());
          if (picked > localDate()) onPick(picked);
        }}
      />
    </label>
  );
}
