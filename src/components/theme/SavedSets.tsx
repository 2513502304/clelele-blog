import { useEffect, useRef, useState } from 'react';
import { RiBookmarkFill, RiBookmarkLine, RiDeleteBinLine } from 'react-icons/ri';
import { APPEARANCES } from './appearance';
import { type AppearanceSet, matchesSet } from './appearance-sets';
import { PresetUndo } from './PresetUndo';
import { cardLayoutLabel } from './ReadingControls';
import { SettingHelp } from './SettingHelp';
import { MAX_SAVED_SETS, MAX_SET_NAME, readSavedSets, SAVED_SETS_KEY, type SavedSet, writeSavedSets } from './saved-sets';
import { savedCopy } from './saved-sets-copy';
import type { HelpLanguage } from './setting-help-copy';
import './saved-sets.css';

interface Props {
  title: string;
  onUndo?: () => void;
  current: AppearanceSet;
  lang: HelpLanguage;
  onApply: (set: AppearanceSet) => void;
}

type Edit = { action: 'save' | 'remove'; item: SavedSet };

/** Local, named copies of just the set fields. Resetting live settings never deletes them. */
export function SavedSets({ title, current, lang, onApply, onUndo }: Props) {
  const copy = savedCopy[lang];
  const [items, update] = useState(readSavedSets);
  const [edit, open] = useState<Edit>();
  const [error, report] = useState<'failed' | 'changed'>();
  const [saving, setSaving] = useState(false);
  const add = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const removalTrigger = useRef<HTMLButtonElement>(null);
  const shelf = useRef<HTMLDetailsElement>(null);
  const saved = items?.some(({ set }) => matchesSet(current, set));
  const full = items?.length === MAX_SAVED_SETS;
  const locked = !items || saved || full;
  const paletteName = (set: AppearanceSet) => APPEARANCES.find(({ id }) => set.palette === id)?.[lang];
  const description = (set: AppearanceSet) =>
    `${paletteName(set)} · ${set.reading.fontSize}% · ${cardLayoutLabel(lang, set.reading.cards)}`;

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== null && event.key !== SAVED_SETS_KEY) return;
      update(readSavedSets());
      if (edit) {
        open(undefined);
        report('changed');
        add.current?.focus({ preventScroll: true });
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [edit]);

  useEffect(() => {
    if (!edit) return;
    if (edit.action === 'save') {
      input.current?.focus();
      input.current?.select();
    } else cancel.current?.focus();
  }, [edit]);

  function close(confirmed = false) {
    open(undefined);
    report(undefined);
    const target = !confirmed && edit?.action === 'remove' ? removalTrigger.current : add.current;
    target?.focus();
  }

  async function confirm() {
    if (!items || !edit || saving) return;
    if (edit.action === 'save' && !matchesSet(edit.item.set, current)) {
      close();
      report('changed');
      return;
    }
    const name = input.current?.value.trim() || edit.item.name;
    const next = edit.action === 'save' ? [...items, { name, set: edit.item.set }] : items.filter((item) => item !== edit.item);
    setSaving(true);
    const result = await writeSavedSets(items, next);
    setSaving(false);
    if (result === 'failed') {
      report(result);
      return;
    }
    close(true);
    if (result === 'saved' && edit.action === 'save' && shelf.current) shelf.current.open = true;
    update(result === 'saved' ? next : readSavedSets());
    if (result === 'changed') report(result);
  }

  return (
    <div className="saved-sets">
      <div className="appearance-section-label set-header">
        <span className="setting-label">
          {title}
          <SettingHelp label={title} setting="sets" lang={lang} />
        </span>
        <span className="set-management">
          <button
            type="button"
            ref={add}
            data-save-set=""
            aria-label={saved ? copy.already : copy.saveCurrent}
            aria-disabled={locked}
            aria-expanded={edit?.action === 'save'}
            onClick={() => {
              if (locked) return;
              if (edit?.action === 'save') return close();
              report(undefined);
              open({ action: 'save', item: { name: paletteName(current) ?? copy.mine, set: current } });
            }}
          >
            <RiBookmarkLine aria-hidden="true" /> {saved ? copy.already : copy.add}
          </button>
          <PresetUndo lang={lang} undo={onUndo} />
        </span>
      </div>
      {edit && (
        <form
          data-panel-no-drag
          className="set-confirm"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              if (!event.nativeEvent.isComposing) close();
            }
          }}
        >
          {edit.action === 'save' ? (
            <input
              ref={input}
              type="text"
              required
              aria-label={copy.name}
              maxLength={MAX_SET_NAME}
              defaultValue={edit.item.name}
              autoComplete="off"
            />
          ) : (
            <strong>
              {copy.remove} · {edit.item.name}
            </strong>
          )}
          <span>{description(edit.item.set)}</span>
          <div>
            <button ref={cancel} type="button" onClick={() => close()}>
              {copy.cancel}
            </button>
            <button type="submit" disabled={saving}>
              {edit.action === 'save' ? copy.confirm : copy.remove}
            </button>
          </div>
        </form>
      )}
      <output className="saved-message">
        {!items ? copy.unavailable : error ? copy[error] : full && !saved && !edit ? copy.full : ''}
      </output>
      {items && items.length > 0 && (
        <details className="set-shelf" open ref={shelf}>
          <summary>
            {copy.mine}{' '}
            <small>
              {items.length} / {MAX_SAVED_SETS}
            </small>
          </summary>
          {items.map((item) => {
            const { name, set } = item;
            return (
              <div key={JSON.stringify(set)} className="saved-row">
                <button
                  type="button"
                  data-saved-set={name}
                  aria-pressed={matchesSet(current, set)}
                  onClick={() => {
                    open(undefined);
                    report(undefined);
                    onApply(set);
                  }}
                >
                  <span aria-hidden="true" className="appearance-swatch" data-appearance={set.palette}>
                    {matchesSet(current, set) ? <RiBookmarkFill /> : <RiBookmarkLine />}
                  </span>
                  <span>
                    <strong>{name}</strong>
                    <small>{description(set)}</small>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`${copy.remove} · ${name}`}
                  onClick={(event) => {
                    removalTrigger.current = event.currentTarget;
                    report(undefined);
                    open({ action: 'remove', item });
                  }}
                >
                  <RiDeleteBinLine aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </details>
      )}
    </div>
  );
}
