import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router';
import { STATUSES_BY_TYPE, LIMITS, validateLogInput, validateReview } from '@shared/validation.js';
import { api } from '../lib/api.js';
import { STATUS_LABELS, today } from '../lib/format.js';
import { useFormValidation } from '../lib/useFormValidation.js';
import { sfx } from '../utils/soundEngine.js';
import { Modal } from './Modal.jsx';
import { Field, Stars } from './ui.jsx';

/** Half-star input: a native range (keyboard, touch, screen readers) laid over the stars it fills. */
function StarInput({ value, onChange, disabled, fieldProps }) {
  return (
    <div className={`flex items-center gap-3 ${disabled ? 'opacity-40' : ''}`}>
      <div className="relative inline-flex h-11 items-center rounded-[8px] px-1 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
        <Stars rating={value || null} size="text-[28px]" />
        <input
          type="range"
          min={0}
          max={10}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-valuetext={value ? `${value / 2} out of 5 stars` : 'Not rated'}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          {...fieldProps}
        />
      </div>
      <span className="font-mono text-sm text-ink-2" aria-hidden="true">
        {value ? `${value / 2} / 5` : '—'}
      </span>
      {value > 0 && !disabled && (
        <button type="button" className="min-h-11 px-2 text-sm text-muted hover:text-ink" onClick={() => onChange(0)}>
          Clear
        </button>
      )}
    </div>
  );
}

function initialState(media, log, review, addHours) {
  const p = log?.progress ?? {};
  // An arcade session adds its time to the hours already logged (to 0.1 h, at least 0.1 h once played).
  const hours = (p.hoursPlayed ?? 0) + (addHours > 0 ? Math.max(0.1, addHours) : 0);
  return {
    status: log?.status ?? (media.type === 'MOVIE' ? 'COMPLETED' : 'IN_PROGRESS'),
    rating: log?.rating ?? 0,
    startedOn: log?.startedOn ?? '',
    finishedOn: log?.finishedOn ?? '',
    platform: p.platform ?? '',
    hours: hours ? String(Math.round(hours * 10) / 10) : '',
    watchedOn: p.lastWatchedOn ?? '',
    rewatch: p.rewatchCount ? String(p.rewatchCount) : '',
    season: String(p.currentSeason ?? media.details.seasons?.[0]?.number ?? 1),
    episode: p.currentEpisode ? String(p.currentEpisode) : '',
    reviewBody: review?.body ?? '',
    spoilers: review?.containsSpoilers ?? false,
  };
}

/** The exact PUT /api/logs body (SPEC §7.6). */
function buildBody(s, type) {
  const num = (v, fallback) => (v === '' ? fallback : Number(v));
  const progress =
    type === 'GAME'
      ? { platform: s.platform || null, hoursPlayed: num(s.hours, 0) }
      : type === 'MOVIE'
        ? { rewatchCount: num(s.rewatch, 0), lastWatchedOn: s.watchedOn || null }
        : s.status === 'COMPLETED'
          ? {}
          : { currentSeason: Number(s.season), currentEpisode: num(s.episode, 0) };
  const body = { status: s.status, rating: s.status === 'PLANNED' || !s.rating ? null : s.rating, progress };
  if (type !== 'MOVIE') Object.assign(body, { startedOn: s.startedOn || null, finishedOn: s.finishedOn || null });
  return body;
}

function LogForm({ media, log, review, addHours, onSaved, onClose }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [s, setS] = useState(() => initialState(media, log, review, addHours));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(/** @type {string|null} */ (null));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch) => setS((prev) => ({ ...prev, ...patch }));
  const { type, details } = media;
  const seasons = details.seasons ?? [];
  const season = seasons.find((x) => String(x.number) === s.season);
  const shape = { type, platforms: details.platforms, seasons };

  const { errors, onBlur, onInput, validateAll, showServerErrors, fieldProps } = useFormValidation(() => {
    const out = { ...validateLogInput(buildBody(s, type), shape).errors };
    if (s.reviewBody.trim()) Object.assign(out, validateReview({ body: s.reviewBody, containsSpoilers: s.spoilers }).errors);
    return out;
  });

  const saveReview = async (text) => {
    const body = { body: text, containsSpoilers: s.spoilers };
    if (review) return api(`/reviews/${review.id}`, { method: 'PATCH', body });
    try {
      return await api(`/media/${media.mediaKey}/reviews`, { method: 'POST', body });
    } catch (err) {
      if (err.status === 409 && err.details?.reviewId) return api(`/reviews/${err.details.reviewId}`, { method: 'PATCH', body });
      throw err;
    }
  };

  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!validateAll(form)) return;
    setSaving(true);
    setFormError(null);
    try {
      const saved = await api(`/logs/${media.mediaKey}`, { method: 'PUT', body: buildBody(s, type) });
      const text = s.reviewBody.trim();
      if (text && (text !== review?.body || s.spoilers !== review?.containsSpoilers)) await saveReview(text);
      sfx('logSaved');
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err.status === 401) navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
      else if (err.status === 422) showServerErrors(err.fields, form);
      else {
        sfx('error');
        setFormError(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    setSaving(true);
    try {
      await api(`/logs/${media.mediaKey}`, { method: 'DELETE' });
      onSaved(null);
      onClose();
    } catch (err) {
      setFormError(err.message);
      setSaving(false);
    }
  }

  const labels = STATUS_LABELS[type];
  return (
    <form noValidate onSubmit={onSubmit} onBlur={onBlur} onInput={onInput} className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-2">Status</legend>
        <div className="flex flex-wrap gap-2">
          {STATUSES_BY_TYPE[type].map((status) => (
            <label key={status} className="cursor-pointer">
              <input type="radio" name="status" value={status} required checked={s.status === status} onChange={() => set({ status, ...(status === 'PLANNED' && { rating: 0 }) })} className="peer sr-only" />
              <span className="pressable inline-flex min-h-11 items-center rounded-[8px] border border-line-strong px-4 text-sm text-ink-2 peer-checked:border-ink peer-checked:bg-ink peer-checked:text-canvas peer-hover:border-ink-2 peer-hover:text-ink peer-checked:hover:text-canvas peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink">
                {labels[status]}
              </span>
            </label>
          ))}
        </div>
        {errors.status && <p className="mt-1.5 text-sm text-danger">{errors.status}</p>}
      </fieldset>

      <Field label="Your rating" name="rating" error={errors.rating} hint={s.status === 'PLANNED' ? 'Rate it once you’ve started.' : 'Half stars count. Use arrow keys or drag.'}>
        <StarInput value={s.rating} onChange={(rating) => set({ rating })} disabled={s.status === 'PLANNED'} fieldProps={fieldProps('rating')} />
      </Field>

      {type === 'GAME' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Platform" name="progress.platform" error={errors['progress.platform']}>
            <select className="input" value={s.platform} onChange={(e) => set({ platform: e.target.value })} {...fieldProps('progress.platform')}>
              <option value="">Not specified</option>
              {(details.platforms ?? []).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Hours played" name="progress.hoursPlayed" error={errors['progress.hoursPlayed']}>
            <input className="input" type="number" inputMode="decimal" min={0} max={LIMITS.hoursPlayed} step="0.1" value={s.hours} onChange={(e) => set({ hours: e.target.value })} {...fieldProps('progress.hoursPlayed')} />
          </Field>
        </div>
      )}

      {type === 'MOVIE' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Watched on" name="progress.lastWatchedOn" error={errors['progress.lastWatchedOn']}>
            <input className="input" type="date" max={today()} value={s.watchedOn} onChange={(e) => set({ watchedOn: e.target.value })} {...fieldProps('progress.lastWatchedOn')} />
          </Field>
          <Field label="Rewatches" name="progress.rewatchCount" error={errors['progress.rewatchCount']}>
            <input className="input" type="number" inputMode="numeric" min={0} max={LIMITS.rewatchCount} step="1" value={s.rewatch} onChange={(e) => set({ rewatch: e.target.value })} {...fieldProps('progress.rewatchCount')} />
          </Field>
        </div>
      )}

      {type === 'TV' && s.status !== 'COMPLETED' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Season" name="progress.currentSeason" error={errors['progress.currentSeason']}>
            {seasons.length ? (
              <select className="input" value={s.season} onChange={(e) => set({ season: e.target.value, episode: '' })} {...fieldProps('progress.currentSeason')}>
                {seasons.map((x) => (
                  <option key={x.number} value={x.number}>
                    Season {x.number} ({x.episodeCount} episodes)
                  </option>
                ))}
              </select>
            ) : (
              <input className="input" type="number" min={1} step="1" required value={s.season} onChange={(e) => set({ season: e.target.value })} {...fieldProps('progress.currentSeason')} />
            )}
          </Field>
          <Field label="Last episode watched" name="progress.currentEpisode" error={errors['progress.currentEpisode']} hint={season ? `0–${season.episodeCount}` : undefined}>
            <input className="input" type="number" inputMode="numeric" min={0} max={season?.episodeCount} step="1" value={s.episode} onChange={(e) => set({ episode: e.target.value })} {...fieldProps('progress.currentEpisode')} />
          </Field>
        </div>
      )}

      {type !== 'MOVIE' && s.status !== 'PLANNED' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Started" name="startedOn" error={errors.startedOn}>
            <input className="input" type="date" max={today()} value={s.startedOn} onChange={(e) => set({ startedOn: e.target.value })} {...fieldProps('startedOn')} />
          </Field>
          <Field label="Finished" name="finishedOn" error={errors.finishedOn}>
            <input className="input" type="date" max={today()} min={s.startedOn || undefined} value={s.finishedOn} onChange={(e) => set({ finishedOn: e.target.value })} {...fieldProps('finishedOn')} />
          </Field>
        </div>
      )}

      <Field label={review ? 'Your review' : 'Review (optional)'} name="body" error={errors.body} hint="3–5,000 characters. Shown on this page and your profile.">
        <textarea className="input min-h-28 resize-y" maxLength={5000} value={s.reviewBody} onChange={(e) => set({ reviewBody: e.target.value })} {...fieldProps('body')} />
      </Field>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink-2">
        <input type="checkbox" name="containsSpoilers" checked={s.spoilers} onChange={(e) => set({ spoilers: e.target.checked })} className="size-5 accent-[#eef0f3]" />
        My review contains spoilers
      </label>

      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
        {log ? (
          <button type="button" disabled={saving} onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))} className="btn min-h-11 text-danger hover:bg-raised">
            {confirmDelete ? 'Confirm: remove from shelf' : 'Remove from shelf'}
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : log ? 'Save changes' : 'Add to shelf'}
        </button>
      </div>
    </form>
  );
}

/**
 * Quick log: one PUT upserts the viewer's single log for this item; an optional review rides along.
 * @param {{ open: boolean, onClose: () => void, media: object, log: object|null, review?: object|null, addHours?: number, onSaved: (log: object|null) => void }} props
 */
export function LogModal({ open, onClose, media, log, review = null, addHours = 0, onSaved }) {
  return (
    <Modal open={open} onClose={onClose} title={`${log ? 'Edit' : 'Log'} ${media?.title ?? ''}`}>
      {media && <LogForm media={media} log={log} review={review} addHours={addHours} onSaved={onSaved} onClose={onClose} />}
    </Modal>
  );
}
