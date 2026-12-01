import { useState } from 'react';

/** A text field that saves on blur or Enter, so typing isn't one undo step per letter. */
export function Field({
  label,
  value,
  onCommit,
  type = 'text',
  placeholder,
  list,
  multiline,
  title,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  type?: string;
  placeholder?: string;
  list?: string;
  multiline?: boolean;
  title?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    // The stored value changed underneath us (undo, another edit): show it.
    setLastValue(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  const common = {
    value: draft,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(e.target.value),
    onBlur: commit,
  };
  return (
    <label className="field" title={title}>
      {label}
      {multiline ? (
        <textarea rows={2} {...common} />
      ) : (
        <input
          type={type}
          list={list}
          min={type === 'number' ? 0 : undefined}
          step={type === 'number' ? 'any' : undefined}
          {...common}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setDraft(value);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
      )}
    </label>
  );
}
